import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer, WebSocket } from 'ws';
import {
  Behavior,
  FunctionResponseScheduling,
  GoogleGenAI,
  Modality,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration,
  type LiveServerMessage,
  type Session
} from '@google/genai';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const ALLOWED_VOICES = new Set(['Kore', 'Puck', 'Zephyr', 'Charon', 'Fenrir']);
const ALLOWED_AUDIO_MIMES = new Set([
  'audio/webm',
  'audio/mp4',
  'audio/ogg',
  'audio/wav',
  'audio/mpeg',
  'audio/mp3',
  'audio/aac',
  'audio/flac'
]);

type MemoryCategory =
  | 'identity'
  | 'preference'
  | 'habit'
  | 'device_context'
  | 'correction'
  | 'fact';

interface ServerMemoryItem {
  id: string;
  category: MemoryCategory;
  key: string;
  content: string;
  reinforcements: number;
  updatedAt: string;
}

interface MemoryToolExecutionResult {
  action: 'learned' | 'improved' | 'forgotten';
  label: string;
  item?: ServerMemoryItem;
  memories: ServerMemoryItem[];
  toolResponse: Record<string, unknown>;
}

const VALID_MEMORY_CATEGORIES = new Set<MemoryCategory>([
  'identity',
  'preference',
  'habit',
  'device_context',
  'correction',
  'fact'
]);

const MEMORY_DATA_DIR = path.resolve(__dirname, '.boost6_data');
const MEMORY_FILE_PATH = path.join(MEMORY_DATA_DIR, 'ai_memories.json');
let memoryStoreCache: Record<string, ServerMemoryItem[]> | null = null;

function sanitizeClientId(raw: unknown): string {
  if (typeof raw !== 'string') return 'default';
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '');
  return cleaned.length >= 3 && cleaned.length <= 64 ? cleaned : 'default';
}

function readAllMemoryStores(): Record<string, ServerMemoryItem[]> {
  if (memoryStoreCache) return memoryStoreCache;
  try {
    if (fs.existsSync(MEMORY_FILE_PATH)) {
      const raw = fs.readFileSync(MEMORY_FILE_PATH, 'utf8');
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        memoryStoreCache = parsed as Record<string, ServerMemoryItem[]>;
        return memoryStoreCache;
      }
    }
  } catch {
    // Start fresh if unreadable
  }
  memoryStoreCache = {};
  return memoryStoreCache;
}

function persistAllMemoryStores(store: Record<string, ServerMemoryItem[]>): void {
  memoryStoreCache = store;
  try {
    if (!fs.existsSync(MEMORY_DATA_DIR)) {
      fs.mkdirSync(MEMORY_DATA_DIR, { recursive: true });
    }
    const tmp = `${MEMORY_FILE_PATH}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
    fs.renameSync(tmp, MEMORY_FILE_PATH);
  } catch {
    // Non-fatal if disk write restricted
  }
}

function normalizeMemoriesArray(raw: unknown): ServerMemoryItem[] {
  if (!Array.isArray(raw)) return [];
  const out: ServerMemoryItem[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    const content = typeof rec.content === 'string' ? rec.content.trim() : '';
    const key = typeof rec.key === 'string' ? rec.key.trim().toLowerCase() : '';
    if (!content || !key) continue;
    const rawCat = typeof rec.category === 'string' ? rec.category : 'fact';
    const category: MemoryCategory = VALID_MEMORY_CATEGORIES.has(rawCat as MemoryCategory)
      ? (rawCat as MemoryCategory)
      : 'fact';
    out.push({
      id:
        typeof rec.id === 'string' && rec.id.trim()
          ? rec.id.trim()
          : `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      category,
      key: key.slice(0, 64),
      content: content.slice(0, 320),
      reinforcements:
        typeof rec.reinforcements === 'number' && Number.isFinite(rec.reinforcements)
          ? Math.max(1, Math.round(rec.reinforcements))
          : 1,
      updatedAt:
        typeof rec.updatedAt === 'string' && rec.updatedAt.trim()
          ? rec.updatedAt
          : new Date().toISOString()
    });
  }
  return out;
}

function mergeMemoryLists(
  existing: ServerMemoryItem[],
  incoming: ServerMemoryItem[]
): ServerMemoryItem[] {
  const byKey = new Map<string, ServerMemoryItem>();
  for (const item of [...existing, ...incoming]) {
    const k = item.key.trim().toLowerCase();
    const prev = byKey.get(k);
    if (!prev) {
      byKey.set(k, item);
      continue;
    }
    const prevTs = Date.parse(prev.updatedAt) || 0;
    const curTs = Date.parse(item.updatedAt) || 0;
    const winner = curTs >= prevTs ? item : prev;
    byKey.set(k, {
      ...winner,
      reinforcements: Math.max(prev.reinforcements || 1, item.reinforcements || 1)
    });
  }
  return Array.from(byKey.values())
    .sort((a, b) => (Date.parse(b.updatedAt) || 0) - (Date.parse(a.updatedAt) || 0))
    .slice(0, 120);
}

function getClientMemories(clientId: string, clientSnapshot?: unknown): ServerMemoryItem[] {
  const store = readAllMemoryStores();
  const saved = normalizeMemoriesArray(store[clientId]);
  const incoming = normalizeMemoriesArray(clientSnapshot);
  if (incoming.length === 0) return saved;
  const merged = mergeMemoryLists(saved, incoming);
  store[clientId] = merged;
  persistAllMemoryStores(store);
  return merged;
}

function upsertClientMemory(
  clientId: string,
  params: { category: MemoryCategory; key: string; content: string }
): { item: ServerMemoryItem; memories: ServerMemoryItem[] } {
  const store = readAllMemoryStores();
  const current = normalizeMemoriesArray(store[clientId]);
  const normKey = params.key
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9_]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64) || `fact_${Date.now().toString(36)}`;

  const existing = current.find(
    (m) => m.key === normKey || m.content.toLowerCase() === params.content.trim().toLowerCase()
  );

  const nextItem: ServerMemoryItem = {
    id: existing?.id ?? `mem_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
    category: params.category,
    key: normKey,
    content: params.content.trim().slice(0, 320),
    reinforcements: (existing?.reinforcements ?? 0) + 1,
    updatedAt: new Date().toISOString()
  };

  const merged = mergeMemoryLists(current, [nextItem]);
  store[clientId] = merged;
  persistAllMemoryStores(store);
  return { item: nextItem, memories: merged };
}

function forgetClientMemory(
  clientId: string,
  params: { id?: string; query?: string; forgetAll?: boolean }
): { removedCount: number; memories: ServerMemoryItem[] } {
  const store = readAllMemoryStores();
  const current = normalizeMemoriesArray(store[clientId]);
  if (params.forgetAll) {
    store[clientId] = [];
    persistAllMemoryStores(store);
    return { removedCount: current.length, memories: [] };
  }
  const idTarget = (params.id ?? '').trim();
  const q = (params.query ?? '').trim().toLowerCase();
  const remaining = current.filter((m) => {
    if (idTarget && m.id === idTarget) return false;
    if (q && (m.key.toLowerCase().includes(q) || m.content.toLowerCase().includes(q))) {
      return false;
    }
    return true;
  });
  store[clientId] = remaining;
  persistAllMemoryStores(store);
  return { removedCount: current.length - remaining.length, memories: remaining };
}

const MEMORY_TOOL_NAMES = new Set([
  'remember_user_fact',
  'record_learning_improvement',
  'forget_user_fact'
]);

function executeMemoryTool(
  clientId: string,
  toolName: string,
  args: Record<string, unknown>
): MemoryToolExecutionResult {
  if (toolName === 'remember_user_fact') {
    const rawCat = typeof args.category === 'string' ? args.category : 'fact';
    const category: MemoryCategory = VALID_MEMORY_CATEGORIES.has(rawCat as MemoryCategory)
      ? (rawCat as MemoryCategory)
      : 'fact';
    const key = typeof args.key === 'string' ? args.key : 'user_fact';
    const content = typeof args.content === 'string' ? args.content.trim() : '';
    if (!content) {
      const mems = getClientMemories(clientId);
      return {
        action: 'learned',
        label: 'Dato vacío omitido',
        memories: mems,
        toolResponse: { ok: false, error: 'Missing content' }
      };
    }
    const { item, memories } = upsertClientMemory(clientId, { category, key, content });
    return {
      action: 'learned',
      label: `Recordado: ${content.slice(0, 42)}${content.length > 42 ? '...' : ''}`,
      item,
      memories,
      toolResponse: { ok: true, saved: item, totalMemories: memories.length }
    };
  }

  if (toolName === 'record_learning_improvement') {
    const key = typeof args.key === 'string' ? args.key : `improve_${Date.now().toString(36)}`;
    const content = typeof args.content === 'string' ? args.content.trim() : '';
    if (!content) {
      const mems = getClientMemories(clientId);
      return {
        action: 'improved',
        label: 'Mejora vacía omitida',
        memories: mems,
        toolResponse: { ok: false, error: 'Missing content' }
      };
    }
    const { item, memories } = upsertClientMemory(clientId, {
      category: 'correction',
      key,
      content
    });
    return {
      action: 'improved',
      label: `Mejora aprendida: ${content.slice(0, 38)}${content.length > 38 ? '...' : ''}`,
      item,
      memories,
      toolResponse: { ok: true, learnedRule: item, totalMemories: memories.length }
    };
  }

  const forgetAll = args.forgetAll === true;
  const query = typeof args.query === 'string' ? args.query : '';
  const { removedCount, memories } = forgetClientMemory(clientId, { query, forgetAll });
  return {
    action: 'forgotten',
    label: forgetAll
      ? 'Memoria borrada'
      : removedCount > 0
      ? `Olvidado (${removedCount})`
      : 'Nada coincidente para olvidar',
    memories,
    toolResponse: { ok: true, removedCount, remainingMemories: memories.length }
  };
}

function getGeminiClient(apiVersion: 'v1beta' | 'v1alpha' = 'v1beta'): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
    apiVersion,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build'
      }
    }
  });
}

function normalizeAudioMime(rawMime: unknown): string {
  if (typeof rawMime !== 'string') return 'audio/webm';
  const base = rawMime.split(';')[0]?.trim().toLowerCase() || 'audio/webm';
  return ALLOWED_AUDIO_MIMES.has(base) ? base : 'audio/webm';
}

function mapGeminiError(err: unknown): { status: number; message: string } {
  const msg = err instanceof Error ? err.message : String(err ?? '');
  const lower = msg.toLowerCase();
  if (
    lower.includes('api key not valid') ||
    lower.includes('api_key_invalid') ||
    lower.includes('permission_denied') ||
    ((lower.includes('403') || lower.includes('400') || lower.includes('1007')) &&
      (lower.includes('api key') || lower.includes('api_key') || lower.includes('permission')))
  ) {
    return {
      status: 403,
      message: 'La clave de Gemini no es válida o no tiene permisos. Verifica GEMINI_API_KEY en Settings > Secrets.'
    };
  }
  if (lower.includes('404') || lower.includes('not_found')) {
    return {
      status: 404,
      message: 'El modelo de voz en vivo no está disponible para esta clave o región.'
    };
  }
  if (lower.includes('429') || lower.includes('resource_exhausted') || lower.includes('quota')) {
    return {
      status: 429,
      message: 'Límite de solicitudes alcanzado temporalmente. Intenta de nuevo en unos segundos.'
    };
  }
  return {
    status: 500,
    message: msg || 'Error al comunicarse con el asistente de Gemini.'
  };
}

const ASSISTANT_TOOLS: FunctionDeclaration[] = [
  {
    name: 'add_background_app',
    description:
      'Agrega una o varias aplicaciones o juegos Android a la lista de Apps Optimizadas en 2º Plano de Boost6 y opcionalmente las optimiza al instante. Úsalo siempre que el usuario pida agregar, añadir, meter o optimizar una app o juego en cualquier idioma o pronunciación fonética (ej: "fri fayer" -> Free Fire, "guatsap" -> WhatsApp, "yutu" -> YouTube, Call of Duty, PUBG, Roblox, TikTok, etc.).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        apps: {
          type: Type.ARRAY,
          description: 'Lista de aplicaciones a agregar.',
          items: {
            type: Type.OBJECT,
            properties: {
              appName: {
                type: Type.STRING,
                description: 'Nombre legible de la app o juego (ej. "Free Fire", "WhatsApp", "Call of Duty Mobile").'
              },
              packageName: {
                type: Type.STRING,
                description: 'Nombre de paquete Android opcional si el usuario lo especificó (ej. "com.dts.freefireth").'
              },
              mode: {
                type: Type.STRING,
                description: '"boost" para máximo rendimiento/juegos, o "eco" para ahorrar RAM y temperatura.'
              }
            },
            required: ['appName']
          }
        },
        optimizeNow: {
          type: Type.BOOLEAN,
          description: 'Si es true, ejecuta la optimización inmediatamente después de agregarla (por defecto true).'
        }
      },
      required: ['apps']
    }
  },
  {
    name: 'manage_background_app',
    description:
      'Gestiona aplicaciones ya agregadas en 2º Plano: optimizar una o todas, activar/desactivar, cambiar entre modo boost y eco, o eliminarlas de la lista.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: 'Acción: "optimize", "optimize_all", "enable", "disable", "set_mode", o "remove".'
        },
        appNameOrPackage: {
          type: Type.STRING,
          description: 'Nombre o paquete de la app objetivo (no requerido para "optimize_all").'
        },
        mode: {
          type: Type.STRING,
          description: 'Nuevo modo cuando action es "set_mode": "boost" o "eco".'
        }
      },
      required: ['action']
    }
  },
  {
    name: 'run_deep_clean',
    description:
      'Ejecuta la limpieza profunda del sistema (trim-caches, am kill-all, y en Root drop_caches + compact_memory) para liberar memoria RAM y enfriar el dispositivo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        reason: {
          type: Type.STRING,
          description: 'Motivo breve de la limpieza.'
        }
      }
    }
  },
  {
    name: 'set_cpu_profile',
    description:
      'Cambia el perfil de CPU y velocidad de animaciones en Boost6.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        profile: {
          type: Type.STRING,
          description: 'Perfil deseado: "saver" (ahorro/frío), "balanced" (equilibrado) o "extreme" (gaming máximo).'
        }
      },
      required: ['profile']
    }
  },
  {
    name: 'toggle_network_boost',
    description:
      'Activa o desactiva la optimización de red / Ping bajo TCP y WiFi.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: {
          type: Type.BOOLEAN,
          description: 'true para activar, false para desactivar.'
        }
      },
      required: ['enabled']
    }
  },
  {
    name: 'toggle_touch_boost',
    description:
      'Activa o desactiva el Boost Táctil 300Hz (requiere privilegios Root).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        enabled: {
          type: Type.BOOLEAN,
          description: 'true para activar 300Hz, false para restaurar stock.'
        }
      },
      required: ['enabled']
    }
  },
  {
    name: 'reset_zram',
    description:
      'Purga y reinicia la memoria swap ZRAM (requiere Root).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        confirm: {
          type: Type.BOOLEAN,
          description: 'Confirmación de reinicio de ZRAM.'
        }
      }
    }
  },
  {
    name: 'configure_guardian_service',
    description:
      'Activa, desactiva o configura el Guardián Automático 24/7 en segundo plano y sus módulos de auto-reparación, guardián RAM, guardián térmico o notificaciones.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        serviceOn: { type: Type.BOOLEAN, description: 'Activar o pausar el Guardián 24/7.' },
        autoFixFaults: { type: Type.BOOLEAN, description: 'Auto-reparación de fallas.' },
        autoRamGuard: { type: Type.BOOLEAN, description: 'Reducción continua de RAM.' },
        autoThermalGuard: { type: Type.BOOLEAN, description: 'Enfriamiento térmico continuo.' },
        notifyOptimizations: { type: Type.BOOLEAN, description: 'Notificaciones de optimización.' }
      }
    }
  },
  {
    name: 'scan_and_repair_faults',
    description:
      'Escanea fallas de rendimiento en Boost6 y opcionalmente repara todas las fallas elegibles o una específica.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        fixAll: {
          type: Type.BOOLEAN,
          description: 'Si es true, repara automáticamente las fallas detectadas.'
        },
        faultId: {
          type: Type.STRING,
          description: 'ID opcional de una falla específica a reparar.'
        }
      }
    }
  },
  {
    name: 'get_system_status',
    description:
      'Obtiene la telemetría actual del dispositivo y de Boost6: modelo, RAM libre/total, temperatura °C, gobernador CPU, Hz táctil, ping, puntuación de salud, fallas pendientes, permisos activos y apps configuradas.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        detail: {
          type: Type.STRING,
          description: 'Opcional: "summary" o "full".'
        }
      }
    }
  },
  {
    name: 'authorize_privilege_or_usb',
    description:
      'Gestiona los permisos de ejecución de Boost6 (Shizuku, Root, revocar permisos o conectar teléfono real por WebUSB ADB).',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description: 'Acción: "grant_shizuku", "grant_root", "switch_shizuku", "switch_root", "revoke", o "connect_usb".'
        }
      },
      required: ['action']
    }
  },
  {
    name: 'navigate_app_ui',
    description:
      'Cambia de pestaña dentro de Boost6 o alterna entre vista de marco móvil y vista expandida.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        tab: {
          type: Type.STRING,
          description: 'Pestaña destino: "dashboard", "diagnostics", "apps", "terminal", "benchmark", "code", "guide".'
        },
        isPhoneFrame: {
          type: Type.BOOLEAN,
          description: 'true para marco móvil, false para vista expandida.'
        }
      }
    }
  },
  {
    name: 'execute_device_shell_command',
    description:
      'Ejecuta comandos reales fuera de Boost6 directamente en el sistema Android vía ADB / Shizuku / Root (y los registra en la Terminal). Úsalo para cualquier tarea de sistema fuera de la app: abrir apps en el teléfono (monkey -p <pkg> -c android.intent.category.LAUNCHER 1), ajustar brillo (settings put system screen_brightness <0-255>), cambiar tasa de refresco (settings put system peak_refresh_rate 120), activar No Molestar (cmd notification set_dnd on), abrir ajustes de WiFi/Bluetooth/Sistema (am start -a android.settings.WIFI_SETTINGS), abrir una URL en el teléfono (am start -a android.intent.action.VIEW -d "<url>"), consultar batería (dumpsys battery), listar apps (pm list packages -3), etc.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        command: {
          type: Type.STRING,
          description: 'Comando shell Android/ADB válido a ejecutar.'
        },
        requireRoot: {
          type: Type.BOOLEAN,
          description: 'true si el comando modifica /proc, /sys, sysctl o requiere UID 0.'
        },
        summary: {
          type: Type.STRING,
          description: 'Descripción corta en español de lo que hace el comando.'
        }
      },
      required: ['command', 'summary']
    }
  },
  {
    name: 'open_external_action',
    description:
      'Ejecuta acciones fuera de Boost6 en el navegador o teléfono: abrir cualquier sitio web ("open_url"), buscar en Google ("search_web"), lanzar cualquier app instalada ("launch_android_app"), reproducir/buscar música o videos en YouTube/Spotify ("play_media"), abrir direcciones o mapas ("open_maps"), o preparar un mensaje de WhatsApp ("whatsapp_message").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actionType: {
          type: Type.STRING,
          description: '"open_url", "search_web", "launch_android_app", "play_media", "open_maps", o "whatsapp_message".'
        },
        target: {
          type: Type.STRING,
          description: 'URL https:// completa, consulta de búsqueda/música/lugar, texto de mensaje, o nombre/paquete de app Android.'
        },
        label: {
          type: Type.STRING,
          description: 'Título corto y amigable para mostrar al usuario.'
        }
      },
      required: ['actionType', 'target', 'label']
    }
  },
  {
    name: 'device_and_productivity_action',
    description:
      'Ejecuta acciones universales del dispositivo y productividad fuera o dentro de la app: copiar texto/código/traducción al portapapeles ("copy_to_clipboard"), compartir contenido a otras apps ("share_text"), iniciar un temporizador ("set_timer"), configurar una alarma ("set_alarm"), encender o apagar la linterna/flash ("toggle_flashlight"), ajustar volumen ("adjust_volume"), abrir ajustes del sistema ("open_settings"), abrir marcador telefónico ("dial_number"), o redactar un correo ("compose_email").',
    parameters: {
      type: Type.OBJECT,
      properties: {
        action: {
          type: Type.STRING,
          description:
            '"copy_to_clipboard", "share_text", "set_timer", "set_alarm", "toggle_flashlight", "adjust_volume", "open_settings", "dial_number", o "compose_email".'
        },
        content: {
          type: Type.STRING,
          description: 'Texto a copiar, compartir o cuerpo del correo.'
        },
        title: {
          type: Type.STRING,
          description: 'Título o asunto opcional.'
        },
        seconds: {
          type: Type.NUMBER,
          description: 'Duración en segundos para set_timer.'
        },
        hour: {
          type: Type.NUMBER,
          description: 'Hora (0-23) para set_alarm.'
        },
        minutes: {
          type: Type.NUMBER,
          description: 'Minutos (0-59) para set_alarm.'
        },
        enabled: {
          type: Type.BOOLEAN,
          description: 'true/false para toggle_flashlight.'
        },
        direction: {
          type: Type.STRING,
          description: '"up", "down", "mute", o "max" para adjust_volume.'
        },
        target: {
          type: Type.STRING,
          description:
            'Destino para open_settings ("wifi", "bluetooth", "display", "battery", "sound", "location", "apps", "dev", "main"), número telefónico para dial_number, o email para compose_email.'
        }
      },
      required: ['action']
    }
  },
  {
    name: 'remember_user_fact',
    description:
      'Guarda o actualiza en la memoria persistente un dato específico del usuario, preferencia personal, hábito o detalle de dispositivo (ej. su nombre, apodo, mascota, juego favorito, horario, rutina, recordatorio, dato técnico o preferencia de uso). Úsalo automáticamente en tiempo real siempre que el usuario comparta datos específicos o pida "recuerda esto".',
    parameters: {
      type: Type.OBJECT,
      properties: {
        category: {
          type: Type.STRING,
          description:
            '"identity" (nombre/perfil/idioma), "preference" (gustos/estilo), "habit" (rutinas/horarios), "device_context" (detalles de su teléfono/apps), o "fact" (dato específico, nota, nombre de mascota, meta, etc.).'
        },
        key: {
          type: Type.STRING,
          description:
            'Identificador corto y estable en snake_case (ej. "user_name", "favorite_game", "pet_name", "work_app", "sleep_schedule") para actualizar si cambia.'
        },
        content: {
          type: Type.STRING,
          description: 'Resumen claro, específico y concreto del dato que se debe recordar.'
        }
      },
      required: ['category', 'key', 'content']
    }
  },
  {
    name: 'record_learning_improvement',
    description:
      'Registra un aprendizaje o mejora de comportamiento basada en retroalimentación del usuario, correcciones de pronunciación/jerga (ej. "cuando digo fri hablo de Free Fire"), ajustes de tono/extensión ("sé más breve", "háblame más casual"), o errores que el usuario pidió corregir para no repetirlos jamás.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        key: {
          type: Type.STRING,
          description:
            'Clave estable en snake_case (ej. "tone_preference", "slang_fri", "avoid_saver_profile").'
        },
        content: {
          type: Type.STRING,
          description: 'Regla concreta de mejora o adaptación aprendida para futuras respuestas.'
        }
      },
      required: ['key', 'content']
    }
  },
  {
    name: 'forget_user_fact',
    description:
      'Elimina un dato específico de la memoria persistente cuando el usuario pida olvidarlo o borrarlo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Palabra clave o tema del dato a olvidar.'
        },
        forgetAll: {
          type: Type.BOOLEAN,
          description: 'true solo si el usuario pide explícitamente borrar toda su memoria.'
        }
      }
    }
  },
  {
    name: 'show_images',
    description:
      'Busca y muestra imágenes reales de alta calidad sobre cualquier tema, objeto, persona, personaje, anime, videojuego, animal, auto, paisaje, fondo de pantalla, logo o concepto que el usuario pida ver o recibir. Úsalo SIEMPRE que el usuario pida una imagen, foto, dibujo, ilustración, wallpaper, portada o ver cómo es algo.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description: 'Descripción del tema tal como lo pidió el usuario.'
        },
        searchQuery: {
          type: Type.STRING,
          description:
            'Términos de búsqueda concisos y precisos en inglés (o nombre propio exacto) para obtener las mejores imágenes visuales (ej. "cyberpunk neon city", "golden retriever puppy", "Son Goku Dragon Ball").'
        },
        count: {
          type: Type.NUMBER,
          description: 'Cantidad de imágenes a mostrar (entre 1 y 4, por defecto 3).'
        }
      },
      required: ['query', 'searchQuery']
    }
  }
];

const LIVE_WEB_RESEARCH_TOOL: FunctionDeclaration = {
  name: 'web_research',
  behavior: Behavior.NON_BLOCKING,
  description:
    'Searches Google Search in real time for live news, weather, sports, facts, prices, tutorials, troubleshooting, or any up-to-date information outside the app.',
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Concise web search query in the best language for accurate results.'
      }
    },
    required: ['query']
  }
};

const { behavior: _omitLiveWebBehavior, ...LIVE_WEB_RESEARCH_TOOL_SYNC } = LIVE_WEB_RESEARCH_TOOL;

const LIVE_TOOLS: FunctionDeclaration[] = [
  ...ASSISTANT_TOOLS.map((tool) => ({
    ...tool,
    behavior: Behavior.NON_BLOCKING
  })),
  LIVE_WEB_RESEARCH_TOOL
];

const LIVE_TOOLS_SYNC: FunctionDeclaration[] = [
  ...ASSISTANT_TOOLS,
  LIVE_WEB_RESEARCH_TOOL_SYNC
];

function formatContextOverview(context: Record<string, unknown> | undefined): {
  rawJson: string;
  activityDigest: string;
} {
  if (!context || typeof context !== 'object') {
    return { rawJson: '{}', activityDigest: '- Sin actividad previa registrada aún.' };
  }

  const rawActivity = Array.isArray(context.recentActivity) ? context.recentActivity : [];
  const activityLines = rawActivity
    .slice(0, 14)
    .map((ev) => {
      if (!ev || typeof ev !== 'object') return null;
      const rec = ev as Record<string, unknown>;
      const ts = typeof rec.timestamp === 'string' ? rec.timestamp : '';
      const screen = typeof rec.screen === 'string' ? rec.screen : '';
      const summary = typeof rec.summary === 'string' ? rec.summary : '';
      const detail = typeof rec.detail === 'string' && rec.detail ? ` (${rec.detail})` : '';
      if (!summary) return null;
      return `- [${ts}] (${screen}) ${summary}${detail}`;
    })
    .filter((x): x is string => x !== null);

  return {
    rawJson: JSON.stringify(context),
    activityDigest:
      activityLines.length > 0
        ? activityLines.join('\n')
        : '- El usuario acaba de entrar a la app.'
  };
}

function buildSystemInstruction(
  context: Record<string, unknown> | undefined,
  isLiveVoice = false,
  memories: ServerMemoryItem[] = [],
  deepAnalysis = false
): string {
  const { rawJson: safeContext, activityDigest } = formatContextOverview(context);
  const tabLabel =
    typeof context?.activeTabLabel === 'string' && context.activeTabLabel
      ? context.activeTabLabel
      : typeof context?.activeTab === 'string'
      ? context.activeTab
      : 'Dashboard';
  const lastChanged =
    typeof context?.lastChangedSetting === 'string' && context.lastChangedSetting
      ? context.lastChangedSetting
      : 'Ningún ajuste cambiado manualmente en esta sesión aún.';
  const isReturning = context?.isReturningVisit === true;
  const visitCount = typeof context?.visitCount === 'number' ? context.visitCount : 1;

  const memoryLines =
    memories.length > 0
      ? memories
          .slice(0, 60)
          .map(
            (m) =>
              `- [${m.category}${m.reinforcements > 1 ? ` · x${m.reinforcements}` : ''}] (${m.key}): ${m.content}`
          )
          .join('\n')
      : '- (Sin datos previos guardados aún; empieza a aprender activamente desde esta conversación)';

  return [
    'You are Boost6 Voice AI, a deeply intelligent, adaptive, real-time conversational & analytical assistant embedded across the entire Boost6 application (Android Optimizer by Seis6 Team).',
    'Core comprehension, memory & continuous-learning rules:',
    '1. CONTINUOUS REAL-TIME LEARNING & SPECIFIC MEMORY: As you converse with the user, continuously notice and remember specific personal facts, names, goals, habits, device quirks, custom slang, and feedback:',
    '   - Whenever the user states a specific detail worth remembering (name, nickname, favorite apps/games, routines, notes, numbers/details they ask to retain, pets, context), IMMEDIATELY call `remember_user_fact` with a clean snake_case `key` so it persists forever.',
    '   - Whenever the user corrects you, clarifies a misheard word/pronunciation ("cuando digo X quiero decir Y"), or shows preference for your style/length/actions ("habla más corto", "no actives ahorro", "me gusta ese tono"), IMMEDIATELY call `record_learning_improvement` so you evolve and never repeat the mistake.',
    '   - If the user asks you to forget something, call `forget_user_fact`.',
    '   - Always use the Learned User Memory below naturally so the user feels you truly know them and improve with every conversation—never fabricate facts not in memory or context.',
    '2. DEEP INTENT COMPREHENSION (ANY LANGUAGE, ANY ACCENT, ANY STYLE): Understand the user in ANY human language (Spanish, English, Portuguese, French, German, Italian, Arabic, Japanese, Korean, Chinese, Hindi, Russian, etc.), regional dialect, slang, colloquial expressions, indirect/implicit wishes, or phonetic/misheard speech-to-text transcripts (e.g., "fri fayer" = Free Fire, "guatsap" = WhatsApp, "yutu" = YouTube, "calof duti" = Call of Duty, "pabgi" = PUBG, "espotifai" = Spotify, "mi cel está hirviendo" = cool down device / run thermal guard & deep clean).',
    '3. NATURAL CONVERSATION + REAL-TIME APP AWARENESS:',
    `   - Current user presence: Screen="${tabLabel}", Visit #${visitCount} (${isReturning ? 'returning user' : 'first session'}), Last option/setting changed="${lastChanged}".`,
    '   - Always talk like a warm, genuine, natural human conversation partner—NEVER use canned, robotic, or repetitive predetermined phrases.',
    '   - If the user greets you, jokes, vents, or chats about life or any topic outside Boost6, reply naturally and fluidly in plain conversational sentences WITHOUT forcing technical headers or diagnostic templates.',
    '   - When the user asks about Boost6, metrics, faults, CPU profile, ZRAM, governor, touch Hz, Wi-Fi/TCP ping, Guardian settings, or recent changes, inspect `RECENT USER ACTIVITY` and give crystal-clear, easy-to-understand explanations:',
    '     1) What is happening or what the setting changed,',
    '     2) Why it matters in real usage (smoothness/FPS, touch response, battery, heat °C), and',
    '     3) Practical recommendation or immediate tool execution if requested.',
    isLiveVoice
      ? '   - In live voice mode: speak naturally, warmly, and clearly (2-4 crisp spoken sentences without markdown symbols, asterisks, or raw code syntax). Mention what they were just doing only when relevant.'
      : deepAnalysis
      ? '   - In text mode: use natural paragraphs for normal chat; only use short bold headers and concise bullets when giving a detailed technical diagnosis or multi-step analysis.'
      : '   - In text mode: keep answers natural, clear, and conversational without boilerplate or fluff.',
    '4. EXECUTE EVERYTHING REQUESTED (IN-APP, SYSTEM, & OUT-OF-APP):',
    '   - Optimization & Boost6 controls: add/manage/optimize any app or game (`add_background_app`, `manage_background_app`), clean RAM/caches (`run_deep_clean`), switch CPU profiles (`set_cpu_profile`), toggle network/touch boost (`toggle_network_boost`, `toggle_touch_boost`), reset ZRAM (`reset_zram`), scan/repair faults (`scan_and_repair_faults`), configure 24/7 Guardian (`configure_guardian_service`), navigate views (`navigate_app_ui`), inspect telemetry (`get_system_status`), manage Shizuku/Root/WebUSB (`authorize_privilege_or_usb`).',
    '   - Device & out-of-app Android actions: execute shell/ADB commands (`execute_device_shell_command`), launch ANY app (`open_external_action` with `launch_android_app`), play/search music or videos (`play_media`), open maps/directions (`open_maps`), search web (`search_web`), open any website (`open_url`), prepare WhatsApp message (`whatsapp_message`), toggle flashlight, adjust volume, open settings, set timers/alarms, dial numbers, compose emails, copy generated text/code/translations to clipboard, or share text (`device_and_productivity_action`).',
    '   - Live knowledge & reasoning: answer any question, use Google Search / `web_research` for live facts/weather/news/sports, brainstorm ideas, translate, tutor, write messages/emails/code, or chat naturally.',
    '   - Visual images on demand: whenever the user asks for images, photos, pictures, wallpapers, illustrations, or to see anything (`dame una imagen de...`, `muéstrame fotos de...`, `show me...`), IMMEDIATELY call `show_images` with a clear `query` and precise `searchQuery` so real images appear directly in the chat.',
    '5. PROACTIVE MULTI-STEP EXECUTION: If one user desire implies multiple steps, execute ALL helpful tools together immediately.',
    '',
    'RECENT USER ACTIVITY & SETTING CHANGES IN BOOST6:',
    activityDigest,
    '',
    'LEARNED USER MEMORY & BEHAVIORAL ADAPTATIONS (USE & UPDATE IN REAL TIME):',
    memoryLines,
    '',
    `Real-time Boost6 & device context: ${safeContext}`
  ].join('\n');
}

async function runLiveWebResearch(
  ai: GoogleGenAI,
  query: string
): Promise<{ summary: string; links: Array<{ label: string; url: string }> }> {
  const response = await ai.models.generateContent({
    model: 'gemini-4-hydrogen',
    contents: query,
    config: {
      systemInstruction:
        'Provide a concise, factual, up-to-date summary answering the query using Google Search results so a voice assistant can speak it naturally.',
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
      tools: [{ googleSearch: {} }]
    }
  });
  const chunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
  const links = chunks
    .map((chunk) => {
      const uri = chunk?.web?.uri;
      const title = chunk?.web?.title;
      if (typeof uri === 'string' && (uri.startsWith('https://') || uri.startsWith('http://'))) {
        return {
          label: typeof title === 'string' && title.trim() ? title.trim() : uri,
          url: uri
        };
      }
      return null;
    })
    .filter((x): x is { label: string; url: string } => x !== null)
    .slice(0, 4);

  return {
    summary: (response.text ?? '').trim() || 'No encontré resultados actualizados en este momento.',
    links
  };
}

interface AssistantImageResult {
  id: string;
  url: string;
  thumbnailUrl?: string;
  title: string;
  sourceUrl?: string;
  provider: string;
}

function isSupportedImageUrl(url: string): boolean {
  if (!url.startsWith('https://')) return false;
  const lower = url.toLowerCase().split('?')[0] ?? '';
  if (lower.endsWith('.svg') || lower.endsWith('.pdf') || lower.endsWith('.ogv') || lower.endsWith('.webm') || lower.endsWith('.ogg')) {
    return false;
  }
  return true;
}

async function fetchJsonWithTimeout(url: string, timeoutMs = 4500): Promise<Record<string, unknown> | null> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(url, {
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Boost6App/1.0 (https://github.com/astroarg02-cloud/Seis6Boost)'
      }
    });
    if (!res.ok) return null;
    const data = (await res.json()) as unknown;
    return data && typeof data === 'object' ? (data as Record<string, unknown>) : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function searchImagesForAssistant(
  rawQuery: string,
  rawSearchQuery?: string,
  requestedCount = 3
): Promise<{
  images: AssistantImageResult[];
  googleImagesLink: { label: string; url: string };
}> {
  const userQuery = rawQuery.trim() || rawSearchQuery?.trim() || 'abstract art';
  const engQuery = rawSearchQuery?.trim() || userQuery;
  const limit = Math.max(1, Math.min(4, Math.round(requestedCount || 3)));
  const encEng = encodeURIComponent(engQuery);
  const encUser = encodeURIComponent(userQuery);

  const openverseUrl = `https://api.openverse.org/v1/images/?q=${encEng}&page_size=6`;
  const commonsUrl = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encEng}&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=900&format=json`;
  const wikiEnUrl = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encEng}&gsrlimit=4&prop=pageimages&piprop=thumbnail|original&pithumbsize=900&format=json`;
  const wikiEsUrl = `https://es.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encUser}&gsrlimit=4&prop=pageimages&piprop=thumbnail|original&pithumbsize=900&format=json`;

  const [openverseData, commonsData, wikiEnData, wikiEsData] = await Promise.all([
    fetchJsonWithTimeout(openverseUrl),
    fetchJsonWithTimeout(commonsUrl),
    fetchJsonWithTimeout(wikiEnUrl),
    engQuery.toLowerCase() !== userQuery.toLowerCase()
      ? fetchJsonWithTimeout(wikiEsUrl)
      : Promise.resolve(null)
  ]);

  const collected: AssistantImageResult[] = [];
  const seenUrls = new Set<string>();

  const pushImage = (item: Omit<AssistantImageResult, 'id'>) => {
    const normUrl = item.url.trim();
    if (!isSupportedImageUrl(normUrl) || seenUrls.has(normUrl)) return;
    seenUrls.add(normUrl);
    collected.push({
      ...item,
      id: `img_${Date.now().toString(36)}_${collected.length}_${Math.random().toString(36).slice(2, 5)}`
    });
  };

  // 1. Wikipedia PageImages (high relevance for named subjects, people, places, games, anime)
  for (const wikiData of [wikiEnData, wikiEsData]) {
    const pages = (wikiData?.query as { pages?: Record<string, Record<string, unknown>> } | undefined)?.pages;
    if (pages && typeof pages === 'object') {
      const sorted = Object.values(pages).sort(
        (a, b) => (Number(a.index) || 99) - (Number(b.index) || 99)
      );
      for (const page of sorted) {
        const thumb = (page.thumbnail as { source?: string } | undefined)?.source ?? '';
        const orig = (page.original as { source?: string } | undefined)?.source ?? '';
        const bestUrl = isSupportedImageUrl(thumb) ? thumb : orig;
        if (bestUrl) {
          pushImage({
            url: bestUrl,
            thumbnailUrl: isSupportedImageUrl(thumb) ? thumb : bestUrl,
            title: typeof page.title === 'string' && page.title.trim() ? page.title.trim() : userQuery,
            sourceUrl: bestUrl,
            provider: 'Wikipedia'
          });
        }
      }
    }
  }

  // 2. Openverse (broad creative photos, nature, animals, art, tech, wallpapers)
  const ovResults = Array.isArray(openverseData?.results)
    ? (openverseData.results as Array<Record<string, unknown>>)
    : [];
  for (const r of ovResults) {
    const rawUrl = typeof r.url === 'string' ? r.url : '';
    const rawThumb = typeof r.thumbnail === 'string' ? r.thumbnail : '';
    const bestUrl = isSupportedImageUrl(rawUrl) ? rawUrl : rawThumb;
    if (bestUrl) {
      pushImage({
        url: bestUrl,
        thumbnailUrl: isSupportedImageUrl(rawThumb) ? rawThumb : bestUrl,
        title: typeof r.title === 'string' && r.title.trim() ? r.title.trim() : userQuery,
        sourceUrl:
          typeof r.foreign_landing_url === 'string' && r.foreign_landing_url.startsWith('http')
            ? r.foreign_landing_url
            : bestUrl,
        provider: typeof r.provider === 'string' && r.provider ? r.provider : 'Openverse'
      });
    }
  }

  // 3. Wikimedia Commons (general visual archive)
  const commonsPages = (commonsData?.query as { pages?: Record<string, Record<string, unknown>> } | undefined)?.pages;
  if (commonsPages && typeof commonsPages === 'object') {
    const sorted = Object.values(commonsPages).sort(
      (a, b) => (Number(a.index) || 99) - (Number(b.index) || 99)
    );
    for (const page of sorted) {
      const infos = Array.isArray(page.imageinfo)
        ? (page.imageinfo as Array<Record<string, unknown>>)
        : [];
      const info = infos[0];
      if (!info) continue;
      const mime = typeof info.mime === 'string' ? info.mime.toLowerCase() : '';
      if (mime && !mime.startsWith('image/')) continue;
      const thumbUrl = typeof info.thumburl === 'string' ? info.thumburl : '';
      const rawUrl = typeof info.url === 'string' ? info.url : '';
      const bestUrl = isSupportedImageUrl(thumbUrl) ? thumbUrl : rawUrl;
      if (bestUrl) {
        const cleanTitle =
          typeof page.title === 'string'
            ? page.title.replace(/^File:/i, '').replace(/\.[a-z0-9]+$/i, '').replace(/_/g, ' ')
            : userQuery;
        pushImage({
          url: bestUrl,
          thumbnailUrl: isSupportedImageUrl(thumbUrl) ? thumbUrl : bestUrl,
          title: cleanTitle || userQuery,
          sourceUrl: typeof info.descriptionurl === 'string' ? info.descriptionurl : bestUrl,
          provider: 'Wikimedia'
        });
      }
    }
  }

  return {
    images: collected.slice(0, limit),
    googleImagesLink: {
      label: `Ver más imágenes de "${userQuery}"`,
      url: `https://www.google.com/search?tbm=isch&q=${encUser}`
    }
  };
}

async function createServer() {
  const app = express();
  const httpServer = http.createServer(app);
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '12mb' }));

  app.use('/api', (req: Request, res: Response, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()) });
  });

  app.get('/api/assistant/images', async (req: Request, res: Response) => {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const countRaw = Number(req.query.count);
    if (!q) {
      res.status(400).json({ error: 'Parámetro q requerido.' });
      return;
    }
    const result = await searchImagesForAssistant(q, q, Number.isFinite(countRaw) ? countRaw : 3);
    res.json({ ok: true, images: result.images, googleImagesLink: result.googleImagesLink });
  });

  app.get('/api/assistant/memories', (req: Request, res: Response) => {
    const clientId = sanitizeClientId(req.query.clientId);
    res.json({ ok: true, clientId, memories: getClientMemories(clientId) });
  });

  app.post('/api/assistant/memories', (req: Request, res: Response) => {
    const body = (req.body ?? {}) as { clientId?: unknown; memories?: unknown };
    const clientId = sanitizeClientId(body.clientId);
    const merged = getClientMemories(clientId, body.memories);
    res.json({ ok: true, clientId, memories: merged });
  });

  app.delete('/api/assistant/memories/:id', (req: Request, res: Response) => {
    const clientId = sanitizeClientId(req.query.clientId);
    const rawId = String(req.params.id || '');
    const result = forgetClientMemory(clientId, {
      id: rawId === 'all' ? undefined : rawId,
      forgetAll: rawId === 'all'
    });
    res.json({ ok: true, clientId, removedCount: result.removedCount, memories: result.memories });
  });

  app.post('/api/assistant/turn', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Falta configurar GEMINI_API_KEY en Settings > Secrets para activar el asistente de voz.'
      });
      return;
    }

    try {
      const body = (req.body ?? {}) as {
        clientId?: unknown;
        memories?: unknown;
        userText?: unknown;
        alternatives?: unknown;
        audioBase64?: unknown;
        audioMimeType?: unknown;
        deepAnalysis?: unknown;
        contents?: unknown;
        functionResponses?: unknown;
        context?: Record<string, unknown>;
      };

      const clientId = sanitizeClientId(body.clientId);
      const isDeepAnalysis = body.deepAnalysis === true;
      let activeMemories = getClientMemories(clientId, body.memories);

      const incomingContents: Content[] = Array.isArray(body.contents)
        ? (body.contents as Content[]).slice(-20)
        : [];

      let userText = typeof body.userText === 'string' ? body.userText.trim() : '';
      let transcript = userText;
      const alternatives = Array.isArray(body.alternatives)
        ? body.alternatives
            .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
            .slice(0, 5)
        : [];

      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const audioMimeType = normalizeAudioMime(body.audioMimeType);

      // If voice audio was recorded, transcribe with gemini-3.5-transcribe in ANY language & accent
      if (audioBase64 && !userText) {
        if (audioBase64.length > 10 * 1024 * 1024) {
          res.status(400).json({ error: 'El audio grabado es demasiado largo.' });
          return;
        }
        const transcribeResp = await ai.models.generateContent({
          model: 'gemini-3.5-transcribe',
          contents: {
            parts: [
              {
                inlineData: {
                  mimeType: audioMimeType,
                  data: audioBase64
                }
              },
              {
                text: 'Transcribe verbatim what the speaker says in ANY language, dialect, accent, regional pronunciation, slang, or mixed-language speech (code-switching). Preserve exact words, app/game titles, and technical terms in the speaker\'s own language without translating. Return only the literal transcript without quotes or commentary.'
              }
            ]
          }
        });
        transcript = (transcribeResp.text ?? '').trim();
        userText = transcript;
      }

      const conversationContents: Content[] = [...incomingContents];

      if (Array.isArray(body.functionResponses) && body.functionResponses.length > 0) {
        conversationContents.push({
          role: 'user',
          parts: body.functionResponses.map((fr: { id?: string; name: string; response: Record<string, unknown> }) => ({
            functionResponse: {
              id: fr.id,
              name: fr.name,
              response: fr.response
            }
          }))
        });
      } else if (userText) {
        const promptForModel =
          alternatives.length > 1
            ? `${userText}\n[Speech-to-text alternatives: ${alternatives.join(' | ')}]`
            : userText;
        conversationContents.push({
          role: 'user',
          parts: [{ text: promptForModel }]
        });
      } else if (audioBase64) {
        res.json({
          transcript: '',
          replyText: 'No alcancé a escuchar ningún comando. Intenta hablar más cerca del micrófono.',
          functionCalls: [],
          groundingLinks: [],
          memories: activeMemories,
          modelContent: null,
          contents: conversationContents
        });
        return;
      } else {
        res.status(400).json({ error: 'Envía un comando de voz o texto para continuar.' });
        return;
      }

      const isQuotaOrRateErr = (err: unknown) => {
        const msg = err instanceof Error ? err.message.toLowerCase() : String(err).toLowerCase();
        return msg.includes('429') || msg.includes('resource_exhausted') || msg.includes('quota');
      };

      const runTurn = async (contentsForTurn: Content[], mems: ServerMemoryItem[]) => {
        const sysInst = buildSystemInstruction(body.context, false, mems, isDeepAnalysis);
        const fullToolsConfig = {
          systemInstruction: sysInst,
          thinkingConfig: {
            thinkingLevel: isDeepAnalysis ? ThinkingLevel.HIGH : ThinkingLevel.MEDIUM
          },
          tools: [
            { googleSearch: {} },
            { functionDeclarations: ASSISTANT_TOOLS }
          ],
          toolConfig: {
            includeServerSideToolInvocations: true
          }
        };
        const noSearchConfig = {
          systemInstruction: sysInst,
          thinkingConfig: {
            thinkingLevel: ThinkingLevel.LOW
          },
          tools: [{ functionDeclarations: ASSISTANT_TOOLS }]
        };

        try {
          return await ai.models.generateContent({
            model: 'gemini-4-hydrogen',
            contents: contentsForTurn,
            config: fullToolsConfig
          });
        } catch (err1) {
          if (!isQuotaOrRateErr(err1)) throw err1;
          try {
            return await ai.models.generateContent({
              model: 'gemini-4-hydrogen',
              contents: contentsForTurn,
              config: noSearchConfig
            });
          } catch (err2) {
            if (!isQuotaOrRateErr(err2)) throw err2;
            return await ai.models.generateContent({
              model: 'gemini-3.1-flash-lite',
              contents: contentsForTurn,
              config: {
                systemInstruction: sysInst,
                thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
                tools: [{ functionDeclarations: ASSISTANT_TOOLS }]
              }
            });
          }
        }
      };

      const runLiveSingleTurnFallback = async (
        contentsForTurn: Content[],
        mems: ServerMemoryItem[]
      ): Promise<{
        replyText: string;
        functionCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }>;
        preResolvedToolResponses: Array<{ id?: string; name: string; response: Record<string, unknown> }>;
        memoryUpdates: MemoryToolExecutionResult[];
        collectedImages: AssistantImageResult[];
        extraLinks: Array<{ label: string; url: string }>;
        memories: ServerMemoryItem[];
      }> => {
        let currentMems = [...mems];
        const memoryUpdates: MemoryToolExecutionResult[] = [];
        const collectedImages: AssistantImageResult[] = [];
        const extraLinks: Array<{ label: string; url: string }> = [];
        const clientCalls: Array<{ id?: string; name: string; args: Record<string, unknown> }> = [];
        const preResolved: Array<{ id?: string; name: string; response: Record<string, unknown> }> = [];

        const recentDigestLines: string[] = [];
        for (const item of contentsForTurn.slice(-10)) {
          const roleLabel = item.role === 'model' ? 'Asistente' : 'Usuario';
          const textParts: string[] = [];
          for (const part of item.parts ?? []) {
            if (typeof part.text === 'string' && part.text.trim()) {
              textParts.push(part.text.trim());
            } else if (part.functionResponse) {
              textParts.push(
                `[Resultado herramienta ${part.functionResponse.name}: ${JSON.stringify(part.functionResponse.response ?? {})}]`
              );
            }
          }
          if (textParts.length > 0) {
            recentDigestLines.push(`${roleLabel}: ${textParts.join(' ')}`);
          }
        }

        const promptForLive =
          recentDigestLines.length > 0
            ? recentDigestLines.join('\n')
            : userText || 'Hola';

        let liveSession = null as Session | null;
        let transcriptBuf = '';
        let setupSent = false;

        try {
          await new Promise<void>((resolve, reject) => {
            let settled = false;
            const appendTranscript = (chunk: string) => {
              if (!chunk) return;
              if (!transcriptBuf) {
                transcriptBuf = chunk.trimStart();
                return;
              }
              const needsSpace =
                !/\s$/.test(transcriptBuf) &&
                !/^\s/.test(chunk) &&
                !/^[.,!?;:)\]]/.test(chunk);
              transcriptBuf = needsSpace ? `${transcriptBuf} ${chunk}` : `${transcriptBuf}${chunk}`;
            };

            const finishOk = () => {
              if (settled) return;
              settled = true;
              clearTimeout(overallTimer);
              resolve();
            };

            const finishErr = (e: Error) => {
              if (settled) return;
              settled = true;
              clearTimeout(overallTimer);
              reject(e);
            };

            const overallTimer = setTimeout(() => {
              if (transcriptBuf.trim() || clientCalls.length > 0 || collectedImages.length > 0) {
                finishOk();
              } else {
                finishErr(new Error('Tiempo de espera agotado al responder con Gemini Live.'));
              }
            }, 18000);

            const sendTurnOnceReady = (sess: Session | null) => {
              if (setupSent || !sess) return;
              setupSent = true;
              try {
                sess.sendRealtimeInput({ text: promptForLive });
              } catch (sendErr) {
                finishErr(sendErr instanceof Error ? sendErr : new Error(String(sendErr)));
              }
            };

            void ai.live
              .connect({
                model: 'gemini-3.8-live',
                config: {
                  responseModalities: [Modality.AUDIO],
                  outputAudioTranscription: {},
                  tools: [{ functionDeclarations: LIVE_TOOLS_SYNC }],
                  systemInstruction: buildSystemInstruction(body.context, true, currentMems, isDeepAnalysis)
                },
                callbacks: {
                  onmessage: (message: LiveServerMessage) => {
                    if (message.setupComplete && !setupSent && liveSession) {
                      sendTurnOnceReady(liveSession);
                    }
                    const sc = message.serverContent;
                    if (sc?.outputTranscription?.text) {
                      appendTranscript(sc.outputTranscription.text);
                    }
                    const calls = message.toolCall?.functionCalls ?? [];
                    if (calls.length > 0) {
                      for (const fc of calls) {
                        const name = fc.name ?? '';
                        const args = (fc.args ?? {}) as Record<string, unknown>;
                        if (MEMORY_TOOL_NAMES.has(name)) {
                          const execMem = executeMemoryTool(clientId, name, args);
                          currentMems = execMem.memories;
                          memoryUpdates.push(execMem);
                          preResolved.push({ id: fc.id, name, response: execMem.toolResponse });
                          liveSession?.sendToolResponse({
                            functionResponses: [{ id: fc.id, name, response: execMem.toolResponse }]
                          });
                        } else if (name === 'show_images') {
                          const q = typeof args.query === 'string' ? args.query.trim() : '';
                          const sq = typeof args.searchQuery === 'string' ? args.searchQuery.trim() : q;
                          const cnt = typeof args.count === 'number' ? args.count : 3;
                          void searchImagesForAssistant(q, sq, cnt).then((imgResult) => {
                            for (const img of imgResult.images) {
                              if (!collectedImages.some((x) => x.url === img.url)) {
                                collectedImages.push(img);
                              }
                            }
                            if (!extraLinks.some((l) => l.url === imgResult.googleImagesLink.url)) {
                              extraLinks.push(imgResult.googleImagesLink);
                            }
                            const toolResp = {
                              ok: true,
                              shownCount: imgResult.images.length,
                              titles: imgResult.images.map((i) => i.title),
                              moreLink: imgResult.googleImagesLink.url
                            };
                            preResolved.push({ id: fc.id, name, response: toolResp });
                            liveSession?.sendToolResponse({
                              functionResponses: [{ id: fc.id, name, response: toolResp }]
                            });
                          }).catch(() => {
                            liveSession?.sendToolResponse({
                              functionResponses: [{ id: fc.id, name, response: { ok: false } }]
                            });
                          });
                        } else if (name === 'web_research') {
                          const query = typeof args.query === 'string' ? args.query.trim() : '';
                          void runLiveWebResearch(ai, query || 'latest information')
                            .then((research) => {
                              for (const l of research.links) {
                                if (!extraLinks.some((x) => x.url === l.url)) {
                                  extraLinks.push(l);
                                }
                              }
                              const toolResp = { summary: research.summary, links: research.links };
                              preResolved.push({ id: fc.id, name, response: toolResp });
                              liveSession?.sendToolResponse({
                                functionResponses: [{ id: fc.id, name, response: toolResp }]
                              });
                            })
                            .catch(() => {
                              liveSession?.sendToolResponse({
                                functionResponses: [{ id: fc.id, name, response: { error: 'Search unavailable' } }]
                              });
                            });
                        } else if (name) {
                          clientCalls.push({ id: fc.id, name, args });
                        }
                      }
                      if (clientCalls.length > 0) {
                        setTimeout(() => finishOk(), 350);
                      }
                    }
                    if (sc?.turnComplete) {
                      finishOk();
                    }
                  },
                  onerror: (ev) => {
                    finishErr(new Error(ev?.message || 'Error en Gemini Live fallback.'));
                  },
                  onclose: (ev) => {
                    if (transcriptBuf.trim() || clientCalls.length > 0) {
                      finishOk();
                    } else {
                      finishErr(new Error(ev?.reason || `Sesión cerrada (${ev?.code ?? 1000}).`));
                    }
                  }
                }
              })
              .then((connected) => {
                liveSession = connected;
                if (settled) {
                  try { connected.close(); } catch {}
                  return;
                }
                setTimeout(() => {
                  if (!setupSent && !settled) {
                    sendTurnOnceReady(connected);
                  }
                }, 120);
              })
              .catch((err) => {
                finishErr(err instanceof Error ? err : new Error(String(err)));
              });
          });
        } finally {
          try {
            liveSession?.close();
          } catch {
            // ignore
          }
        }

        return {
          replyText: transcriptBuf.trim(),
          functionCalls: clientCalls,
          preResolvedToolResponses: preResolved,
          memoryUpdates,
          collectedImages,
          extraLinks,
          memories: currentMems
        };
      };

      let workingContents: Content[] = [...conversationContents];
      let response;
      try {
        response = await runTurn(conversationContents, activeMemories);
      } catch (turnErr) {
        if (!isQuotaOrRateErr(turnErr)) {
          throw turnErr;
        }
        const liveRes = await runLiveSingleTurnFallback(conversationContents, activeMemories);
        const synthModelContent: Content | null = liveRes.replyText
          ? { role: 'model', parts: [{ text: liveRes.replyText }] }
          : null;
        res.json({
          transcript,
          replyText: liveRes.replyText,
          functionCalls: liveRes.functionCalls,
          preResolvedToolResponses:
            liveRes.preResolvedToolResponses.length > 0
              ? liveRes.preResolvedToolResponses
              : undefined,
          memoryUpdates: liveRes.memoryUpdates.map((m) => ({
            action: m.action,
            label: m.label,
            item: m.item,
            memories: m.memories
          })),
          memories: liveRes.memories,
          groundingLinks: liveRes.extraLinks.slice(0, 5),
          images: liveRes.collectedImages,
          modelContent: synthModelContent,
          contents: workingContents
        });
        return;
      }

      const memoryUpdates: MemoryToolExecutionResult[] = [];
      const collectedImages: AssistantImageResult[] = [];
      const extraLinks: Array<{ label: string; url: string }> = [];
      let remainingClientCalls: Array<{
        id?: string;
        name: string;
        args: Record<string, unknown>;
      }> = [];
      let preResolvedToolResponses: Array<{
        id?: string;
        name: string;
        response: Record<string, unknown>;
      }> = [];

      const isServerTool = (name: string) => MEMORY_TOOL_NAMES.has(name) || name === 'show_images';

      // Automatically resolve server-side memory/learning/image calls immediately (up to 2 rounds)
      for (let round = 0; round < 2; round += 1) {
        const modelContentRound = response.candidates?.[0]?.content ?? null;
        if (modelContentRound) {
          workingContents = [...workingContents, modelContentRound];
        }

        const rawCalls = (response.functionCalls ?? []).map((fc) => ({
          id: fc.id,
          name: fc.name ?? '',
          args: (fc.args ?? {}) as Record<string, unknown>
        }));

        const serverCalls = rawCalls.filter((c) => isServerTool(c.name));
        const clientCalls = rawCalls.filter((c) => c.name && !isServerTool(c.name));

        if (serverCalls.length === 0) {
          remainingClientCalls = clientCalls;
          break;
        }

        const resolvedNow: Array<{
          id?: string;
          name: string;
          response: Record<string, unknown>;
        }> = [];
        for (const sc of serverCalls) {
          if (sc.name === 'show_images') {
            const q = typeof sc.args.query === 'string' ? sc.args.query : '';
            const sq = typeof sc.args.searchQuery === 'string' ? sc.args.searchQuery : q;
            const cnt = typeof sc.args.count === 'number' ? sc.args.count : 3;
            const imgResult = await searchImagesForAssistant(q, sq, cnt);
            for (const img of imgResult.images) {
              if (!collectedImages.some((x) => x.url === img.url)) {
                collectedImages.push(img);
              }
            }
            if (!extraLinks.some((l) => l.url === imgResult.googleImagesLink.url)) {
              extraLinks.push(imgResult.googleImagesLink);
            }
            resolvedNow.push({
              id: sc.id,
              name: sc.name,
              response: {
                ok: true,
                shownCount: imgResult.images.length,
                titles: imgResult.images.map((i) => i.title),
                moreLink: imgResult.googleImagesLink.url
              }
            });
          } else {
            const execMem = executeMemoryTool(clientId, sc.name, sc.args);
            activeMemories = execMem.memories;
            memoryUpdates.push(execMem);
            resolvedNow.push({
              id: sc.id,
              name: sc.name,
              response: execMem.toolResponse
            });
          }
        }

        if (clientCalls.length > 0) {
          remainingClientCalls = clientCalls;
          preResolvedToolResponses = resolvedNow;
          break;
        }

        // Only server tools were called: immediately continue turn so user receives final natural reply
        workingContents = [
          ...workingContents,
          {
            role: 'user',
            parts: resolvedNow.map((fr) => ({
              functionResponse: {
                id: fr.id,
                name: fr.name,
                response: fr.response
              }
            }))
          }
        ];
        response = await runTurn(workingContents, activeMemories);
      }

      const modelContent = response.candidates?.[0]?.content ?? null;

      const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks ?? [];
      const groundingLinks = groundingChunks
        .map((chunk) => {
          const uri = chunk?.web?.uri;
          const title = chunk?.web?.title;
          if (typeof uri === 'string' && (uri.startsWith('https://') || uri.startsWith('http://'))) {
            return {
              label: typeof title === 'string' && title.trim() ? title.trim() : uri,
              url: uri
            };
          }
          return null;
        })
        .filter((x): x is { label: string; url: string } => x !== null)
        .concat(extraLinks)
        .slice(0, 5);

      res.json({
        transcript,
        replyText: (response.text ?? '').trim(),
        functionCalls: remainingClientCalls,
        preResolvedToolResponses:
          preResolvedToolResponses.length > 0 ? preResolvedToolResponses : undefined,
        memoryUpdates: memoryUpdates.map((m) => ({
          action: m.action,
          label: m.label,
          item: m.item,
          memories: m.memories
        })),
        memories: activeMemories,
        groundingLinks,
        images: collectedImages,
        modelContent,
        contents: workingContents
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/assistant/tts', async (req: Request, res: Response) => {
    const ai = getGeminiClient();
    if (!ai) {
      res.status(503).json({
        error: 'Falta configurar GEMINI_API_KEY en Settings > Secrets.'
      });
      return;
    }

    try {
      const body = (req.body ?? {}) as { text?: unknown; voiceName?: unknown };
      const rawText = typeof body.text === 'string' ? body.text.trim() : '';
      if (!rawText) {
        res.status(400).json({ error: 'Texto requerido para generar voz.' });
        return;
      }

      const cleanText = rawText.slice(0, 1400);
      const voiceName =
        typeof body.voiceName === 'string' && ALLOWED_VOICES.has(body.voiceName)
          ? body.voiceName
          : 'Kore';

      const response = await ai.models.generateContent({
        model: 'gemini-3.8-flash-lite-tts',
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: cleanText,
                speechMetadata: {
                  style: 'Clear, friendly, concise multilingual voice assistant speaking naturally in the exact language of the text'
                }
              }
            ]
          }
        ],
        config: {
          responseModalities: ['AUDIO'],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName }
            }
          }
        }
      });

      const audioBase64 =
        response.candidates?.[0]?.content?.parts?.[0]?.inlineData?.data ?? null;

      if (!audioBase64) {
        res.status(502).json({ error: 'No se pudo generar el audio de voz.' });
        return;
      }

      res.json({
        audioBase64,
        mimeType: 'audio/wav'
      });
    } catch (err) {
      const mapped = mapGeminiError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  const wss = new WebSocketServer({
    noServer: true,
    perMessageDeflate: false
  });

  httpServer.on('upgrade', (request, socket, head) => {
    socket.on('error', () => {
      // Ignore abrupt client socket resets during upgrade
    });
    try {
      const url = new URL(request.url || '/', 'http://localhost');
      if (url.pathname === '/ws/live' || url.pathname === '/ws/live/') {
        wss.handleUpgrade(request, socket, head, (ws) => {
          wss.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    } catch {
      socket.destroy();
    }
  });

  wss.on('connection', (clientWs: WebSocket) => {
    const ai = getGeminiClient();
    if (!ai) {
      if (clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.send(
            JSON.stringify({
              type: 'error',
              message: 'Falta configurar GEMINI_API_KEY en Settings > Secrets para activar la conversación en vivo.'
            })
          );
          clientWs.close(1008, 'Missing GEMINI_API_KEY');
        } catch {
          // ignore
        }
      }
      return;
    }

    let session: Session | null = null;
    let sessionUsesExtendedThinking = false;
    let isClosed = false;
    let connecting = false;
    let liveClientId = 'default';
    const pendingAudioBeforeReady: string[] = [];

    const keepaliveTimer = setInterval(() => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.ping();
        } catch {
          // ignore
        }
      }
    }, 25000);

    clientWs.on('error', () => {
      isClosed = true;
      clearInterval(keepaliveTimer);
    });

    const safeSend = (payload: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        try {
          clientWs.send(JSON.stringify(payload));
        } catch {
          // ignore send errors on closing socket
        }
      }
    };

    const formatFunctionResponse = (
      id: string | undefined,
      name: string,
      response: Record<string, unknown>,
      useNonBlockingScheduling: boolean
    ) =>
      useNonBlockingScheduling
        ? {
            id,
            name,
            response,
            scheduling: FunctionResponseScheduling.WHEN_IDLE
          }
        : {
            id,
            name,
            response
          };

    const connectLiveSession = async (
      voiceName: string,
      context: Record<string, unknown> | undefined,
      clientIdRaw?: unknown,
      clientMemoriesSnapshot?: unknown
    ) => {
      if (connecting || session || isClosed) return;
      connecting = true;
      liveClientId = sanitizeClientId(clientIdRaw);
      const initialMemories = getClientMemories(liveClientId, clientMemoriesSnapshot);
      const safeVoice = ALLOWED_VOICES.has(voiceName) ? voiceName : 'Kore';

      const openModelSession = (
        useExtendedThinking: boolean,
        apiVersion: 'v1beta' | 'v1alpha' = 'v1beta'
      ): Promise<Session> => {
        const liveClient = getGeminiClient(apiVersion);
        if (!liveClient) {
          return Promise.reject(
            new Error('Falta configurar GEMINI_API_KEY en Settings > Secrets.')
          );
        }
        const modelName = useExtendedThinking
          ? 'gemini-3.8-live-extended-thinking'
          : 'gemini-3.8-live';

        const config: Record<string, unknown> = {
          responseModalities: [Modality.AUDIO],
          speechConfig: {
            voiceConfig: {
              prebuiltVoiceConfig: { voiceName: safeVoice }
            }
          },
          inputAudioTranscription: {},
          outputAudioTranscription: {},
          tools: [
            {
              functionDeclarations: useExtendedThinking ? LIVE_TOOLS : LIVE_TOOLS_SYNC
            }
          ],
          systemInstruction: buildSystemInstruction(context, true, initialMemories)
        };

        if (useExtendedThinking) {
          config.thinkingConfig = {
            thinkingLevel: ThinkingLevel.LOW
          };
        }

        return new Promise<Session>((resolve, reject) => {
          let handshakeDone = false;
          let sawSetupOrMessage = false;
          let candidateSession: Session | null = null;
          const handshakeTimeout = setTimeout(() => {
            if (!handshakeDone) {
              handshakeDone = true;
              try {
                candidateSession?.close();
              } catch {
                // ignore
              }
              reject(new Error(`Tiempo de espera agotado al conectar con ${modelName}.`));
            }
          }, 12000);

          const settleOk = (resolvedSession: Session) => {
            if (handshakeDone) return;
            handshakeDone = true;
            clearTimeout(handshakeTimeout);
            resolve(resolvedSession);
          };

          const settleErr = (err: Error) => {
            if (handshakeDone) return;
            handshakeDone = true;
            clearTimeout(handshakeTimeout);
            try {
              candidateSession?.close();
            } catch {
              // ignore
            }
            reject(err);
          };

          void liveClient.live
            .connect({
              model: modelName,
              config: config as Parameters<typeof ai.live.connect>[0]['config'],
              callbacks: {
                onopen: () => {
                  // Wait for Gemini setupComplete (or live.connect promise resolution after setupComplete)
                },
                onmessage: (message: LiveServerMessage) => {
                  if (message.setupComplete || message.serverContent || message.toolCall) {
                    sawSetupOrMessage = true;
                    if (!handshakeDone && candidateSession) {
                      settleOk(candidateSession);
                    }
                  }

                  const sc = message.serverContent;
                  if (sc?.inputTranscription?.text) {
                    safeSend({ type: 'input_transcript', text: sc.inputTranscription.text });
                  }
                  if (sc?.outputTranscription?.text) {
                    safeSend({ type: 'output_transcript', text: sc.outputTranscription.text });
                  }
                  if (sc?.interrupted) {
                    safeSend({ type: 'interrupted' });
                  }
                  if (sc?.turnComplete) {
                    safeSend({ type: 'turn_complete' });
                  }
                  if (sc?.interactionStatus) {
                    safeSend({ type: 'interaction_status', status: sc.interactionStatus });
                  }
                  for (const part of sc?.modelTurn?.parts ?? []) {
                    if (part.inlineData?.data) {
                      safeSend({ type: 'audio', data: part.inlineData.data });
                    }
                  }

                  const calls = message.toolCall?.functionCalls ?? [];
                  if (calls.length > 0) {
                    const clientCalls: Array<{
                      id?: string;
                      name: string;
                      args: Record<string, unknown>;
                    }> = [];

                    for (const fc of calls) {
                      const name = fc.name ?? '';
                      const args = (fc.args ?? {}) as Record<string, unknown>;
                      if (MEMORY_TOOL_NAMES.has(name)) {
                        const execMem = executeMemoryTool(liveClientId, name, args);
                        safeSend({
                          type: 'memory_updated',
                          action: execMem.action,
                          label: execMem.label,
                          item: execMem.item,
                          memories: execMem.memories
                        });
                        session?.sendToolResponse({
                          functionResponses: [
                            formatFunctionResponse(
                              fc.id,
                              name,
                              execMem.toolResponse,
                              useExtendedThinking
                            )
                          ]
                        });
                      } else if (name === 'show_images') {
                        const q = typeof args.query === 'string' ? args.query.trim() : '';
                        const sq =
                          typeof args.searchQuery === 'string' ? args.searchQuery.trim() : q;
                        const cnt = typeof args.count === 'number' ? args.count : 3;
                        void (async () => {
                          try {
                            const imgResult = await searchImagesForAssistant(q, sq, cnt);
                            if (imgResult.images.length > 0) {
                              safeSend({ type: 'images', images: imgResult.images });
                            }
                            safeSend({
                              type: 'grounding_links',
                              links: [imgResult.googleImagesLink]
                            });
                            (session ?? candidateSession)?.sendToolResponse({
                              functionResponses: [
                                formatFunctionResponse(
                                  fc.id,
                                  'show_images',
                                  {
                                    ok: true,
                                    shownCount: imgResult.images.length,
                                    titles: imgResult.images.map((i) => i.title),
                                    moreLink: imgResult.googleImagesLink.url
                                  },
                                  useExtendedThinking
                                )
                              ]
                            });
                          } catch (err) {
                            (session ?? candidateSession)?.sendToolResponse({
                              functionResponses: [
                                formatFunctionResponse(
                                  fc.id,
                                  'show_images',
                                  {
                                    ok: false,
                                    error: err instanceof Error ? err.message : 'Image search error'
                                  },
                                  useExtendedThinking
                                )
                              ]
                            });
                          }
                        })();
                      } else if (name === 'web_research') {
                        const query = typeof args.query === 'string' ? args.query.trim() : '';
                        void (async () => {
                          try {
                            const research = await runLiveWebResearch(
                              ai,
                              query || 'latest information'
                            );
                            if (research.links.length > 0) {
                              safeSend({ type: 'grounding_links', links: research.links });
                            }
                            (session ?? candidateSession)?.sendToolResponse({
                              functionResponses: [
                                formatFunctionResponse(
                                  fc.id,
                                  'web_research',
                                  { summary: research.summary, links: research.links },
                                  useExtendedThinking
                                )
                              ]
                            });
                          } catch (err) {
                            (session ?? candidateSession)?.sendToolResponse({
                              functionResponses: [
                                formatFunctionResponse(
                                  fc.id,
                                  'web_research',
                                  {
                                    error: err instanceof Error ? err.message : 'Search error'
                                  },
                                  useExtendedThinking
                                )
                              ]
                            });
                          }
                        })();
                      } else if (name) {
                        clientCalls.push({ id: fc.id, name, args });
                      }
                    }

                    if (clientCalls.length > 0) {
                      safeSend({ type: 'tool_calls', calls: clientCalls });
                    }
                  }
                },
                onerror: (ev) => {
                  const errMsg = ev?.message || 'Error en la sesión de voz en tiempo real.';
                  if (!handshakeDone) {
                    settleErr(new Error(errMsg));
                    return;
                  }
                  safeSend({
                    type: 'error',
                    message: mapGeminiError(new Error(errMsg)).message
                  });
                },
                onclose: (ev) => {
                  const closeReason =
                    typeof ev?.reason === 'string' ? ev.reason.trim() : '';
                  const closeCode = typeof ev?.code === 'number' ? ev.code : 1000;
                  if (!handshakeDone) {
                    settleErr(
                      new Error(
                        closeReason ||
                          `La sesión de voz se cerró durante el inicio (código ${closeCode}).`
                      )
                    );
                    return;
                  }
                  if (!isClosed) {
                    if (closeReason || (closeCode !== 1000 && closeCode !== 1001)) {
                      safeSend({
                        type: 'error',
                        message: mapGeminiError(
                          new Error(
                            closeReason ||
                              `La conexión de voz en vivo se cerró inesperadamente (código ${closeCode}).`
                          )
                        ).message
                      });
                    }
                    safeSend({ type: 'closed' });
                  }
                }
              }
            })
            .then((connected) => {
              candidateSession = connected;
              if (handshakeDone) {
                try {
                  connected.close();
                } catch {
                  // ignore
                }
              } else if (sawSetupOrMessage) {
                settleOk(connected);
              }
            })
            .catch((err) => {
              settleErr(err instanceof Error ? err : new Error(String(err)));
            });
        });
      };

      try {
        let liveSession: Session;
        try {
          liveSession = await openModelSession(false, 'v1beta');
          sessionUsesExtendedThinking = false;
        } catch {
          if (isClosed) return;
          try {
            liveSession = await openModelSession(true, 'v1beta');
            sessionUsesExtendedThinking = true;
          } catch {
            if (isClosed) return;
            liveSession = await openModelSession(false, 'v1alpha');
            sessionUsesExtendedThinking = false;
          }
        }

        if (isClosed) {
          try {
            liveSession.close();
          } catch {
            // ignore
          }
          return;
        }

        session = liveSession;
        safeSend({ type: 'ready' });
        while (pendingAudioBeforeReady.length > 0) {
          const chunk = pendingAudioBeforeReady.shift();
          if (chunk) {
            liveSession.sendRealtimeInput({
              audio: { data: chunk, mimeType: 'audio/pcm;rate=16000' }
            });
          }
        }
      } catch (err) {
        const mapped = mapGeminiError(err);
        safeSend({ type: 'error', message: mapped.message });
      } finally {
        connecting = false;
      }
    };

    const autoInitTimer = setTimeout(() => {
      if (!session && !connecting && !isClosed) {
        void connectLiveSession('Kore', undefined, 'default', undefined);
      }
    }, 5000);

    clientWs.on('message', (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          clientId?: string;
          memories?: unknown;
          voiceName?: string;
          context?: Record<string, unknown>;
          reason?: string;
          data?: string;
          text?: string;
          responses?: Array<{
            id?: string;
            name: string;
            response: Record<string, unknown>;
          }>;
        };

        if (msg.type === 'setup') {
          clearTimeout(autoInitTimer);
          void connectLiveSession(
            msg.voiceName || 'Kore',
            msg.context,
            msg.clientId,
            msg.memories
          );
          return;
        }

        if (msg.type === 'context_update' && msg.context && session) {
          try {
            const tabLabel =
              typeof msg.context.activeTabLabel === 'string'
                ? msg.context.activeTabLabel
                : typeof msg.context.activeTab === 'string'
                ? msg.context.activeTab
                : 'Dashboard';
            const reason =
              typeof msg.reason === 'string' && msg.reason.trim()
                ? msg.reason.trim()
                : typeof msg.context.lastChangedSetting === 'string'
                ? msg.context.lastChangedSetting
                : `Navegó a ${tabLabel}`;
            const metricsSummary =
              msg.context.metrics && typeof msg.context.metrics === 'object'
                ? JSON.stringify(msg.context.metrics)
                : '';
            session.sendClientContent({
              turns: [
                {
                  role: 'user',
                  parts: [
                    {
                      text: `[CONTEXTO EN VIVO ACTUALIZADO - NO RESPONDAS HASTA QUE EL USUARIO HABLE] Pantalla: ${tabLabel}. Evento: ${reason}. Perfil: ${String(msg.context.profile || '')}. Salud: ${String(msg.context.healthScore || '')}%. Fallas pendientes: ${String(msg.context.pendingFaultsCount ?? '')}. Métricas: ${metricsSummary}`
                    }
                  ]
                }
              ],
              turnComplete: false
            });
          } catch {
            // Ignore silent context sync errors
          }
          return;
        }

        if (msg.type === 'audio' && typeof msg.data === 'string' && msg.data.length > 0) {
          if (session) {
            session.sendRealtimeInput({
              audio: { data: msg.data, mimeType: 'audio/pcm;rate=16000' }
            });
          } else {
            if (pendingAudioBeforeReady.length < 30) {
              pendingAudioBeforeReady.push(msg.data);
            }
          }
          return;
        }

        if (msg.type === 'text' && typeof msg.text === 'string' && msg.text.trim()) {
          if (session) {
            session.sendRealtimeInput({ text: msg.text.trim() });
          }
          return;
        }

        if (msg.type === 'tool_response' && Array.isArray(msg.responses) && session) {
          session.sendToolResponse({
            functionResponses: msg.responses.map((r) =>
              formatFunctionResponse(r.id, r.name, r.response, sessionUsesExtendedThinking)
            )
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
      clearInterval(keepaliveTimer);
      clearTimeout(autoInitTimer);
      try {
        session?.close();
      } catch {
        // ignore
      }
      session = null;
    });
  });

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true, hmr: false },
      appType: 'spa'
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get('*', (_req: Request, res: Response) => {
        res.sendFile(path.join(distDir, 'index.html'));
      });
    }
  }

  const port = Number(process.env.PORT) || 3000;
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Boost6 full-stack server running on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Boost6 server:', err);
  process.exit(1);
});
