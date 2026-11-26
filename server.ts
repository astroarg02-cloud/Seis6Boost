import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  GoogleGenAI,
  ThinkingLevel,
  Type,
  type Content,
  type FunctionDeclaration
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

function getGeminiClient(): GoogleGenAI | null {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey) return null;
  return new GoogleGenAI({
    apiKey,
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
  const msg = err instanceof Error ? err.message : String(err);
  const lower = msg.toLowerCase();
  if (lower.includes('403') || lower.includes('permission_denied') || lower.includes('api_key_invalid') || lower.includes('400')) {
    if (lower.includes('api key') || lower.includes('api_key') || lower.includes('permission')) {
      return {
        status: 403,
        message: 'La clave de Gemini no es válida o no tiene permisos. Verifica GEMINI_API_KEY en Settings > Secrets.'
      };
    }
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
      'Agrega una o varias aplicaciones o juegos Android a la lista de Apps Optimizadas en 2º Plano de Boost6 y opcionalmente las optimiza al instante. Úsalo siempre que el usuario pida agregar, añadir, meter o optimizar una app o juego por voz (ej: Free Fire, Call of Duty, PUBG, Roblox, WhatsApp, TikTok, YouTube, etc. o cualquier paquete).',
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
      'Ejecuta acciones fuera de Boost6 en el navegador o teléfono: abrir un sitio web o servicio externo (YouTube, Spotify, WhatsApp Web, Google, etc.), hacer una búsqueda en la web o lanzar una aplicación externa por Android Intent.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        actionType: {
          type: Type.STRING,
          description: '"open_url", "search_web", o "launch_android_app".'
        },
        target: {
          type: Type.STRING,
          description: 'URL https:// completa, consulta de búsqueda, o nombre/paquete de app Android.'
        },
        label: {
          type: Type.STRING,
          description: 'Título corto y amigable para mostrar al usuario.'
        }
      },
      required: ['actionType', 'target', 'label']
    }
  }
];

function buildSystemInstruction(context: Record<string, unknown> | undefined): string {
  const safeContext = context ? JSON.stringify(context) : '{}';
  return [
    'Eres Boost6 Voice AI, el asistente inteligente por voz de Boost6 (Optimizador by Seis6 Team).',
    'Tu objetivo es entender CUALQUIER comando de voz del usuario (en español o inglés, incluso con lenguaje coloquial) y ejecutar de inmediato las funciones solicitadas tanto DENTRO de Boost6 como FUERA de la app (en el sistema Android vía ADB/Shizuku/Root o acciones externas web).',
    '',
    'Reglas de comportamiento:',
    '1. Cuando el usuario pida agregar o optimizar una app o juego (ej. "agrega Free Fire", "pon Call of Duty y WhatsApp en segundo plano", "optimiza TikTok en modo eco"), llama a `add_background_app` inmediatamente (puedes incluir múltiples apps en una sola llamada). Por defecto usa mode="boost" para juegos/streaming y mode="eco" si pide ahorrar batería/RAM/temperatura.',
    '2. Si el usuario pide varias acciones en una sola frase (ej. "pon perfil extremo, limpia la RAM y agrega Roblox"), ejecuta TODAS las herramientas necesarias en paralelo o secuencia.',
    '3. Si el usuario pide algo fuera de la app (ej. "sube el brillo", "abre YouTube", "pon 120Hz", "abre ajustes de WiFi", "busca en Google...", "ejecuta dumpsys battery", "activa no molestar", "abre WhatsApp"), usa `execute_device_shell_command` y/o `open_external_action` según corresponda.',
    '4. Si una acción requiere permisos (Shizuku o Root) y el estado actual indica `privMode: "none"`, primero intenta informar o invocar `authorize_privilege_or_usb` si el usuario pidió autorizar, o informa claramente tras el resultado de la herramienta.',
    '5. Responde SIEMPRE en español natural, directo, conciso y pensado para ser leído en voz alta (máximo 2-3 oraciones claras, sin markdown pesado, sin asteriscos ni bloques de código largos al hablar).',
    '6. Si el usuario hace una pregunta general (fuera de comandos de sistema), respóndele con claridad y utilidad en tono cercano.',
    '',
    `Estado actual en tiempo real de Boost6 y del dispositivo: ${safeContext}`
  ].join('\n');
}

async function createServer() {
  const app = express();
  const isProd = process.env.NODE_ENV === 'production';

  app.use(express.json({ limit: '12mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, hasGeminiKey: Boolean(process.env.GEMINI_API_KEY?.trim()) });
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
        userText?: unknown;
        audioBase64?: unknown;
        audioMimeType?: unknown;
        contents?: unknown;
        functionResponses?: unknown;
        context?: Record<string, unknown>;
      };

      const incomingContents: Content[] = Array.isArray(body.contents)
        ? (body.contents as Content[]).slice(-20)
        : [];

      let userText = typeof body.userText === 'string' ? body.userText.trim() : '';
      let transcript = userText;

      const audioBase64 = typeof body.audioBase64 === 'string' ? body.audioBase64.trim() : '';
      const audioMimeType = normalizeAudioMime(body.audioMimeType);

      // If voice audio was recorded without client transcript, transcribe with gemini-3.5-transcribe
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
                text: 'Transcribe exactamente lo que dice el usuario en español (manteniendo nombres de apps, juegos o comandos técnicos en inglés como Free Fire, Call of Duty, Shizuku, Root, ZRAM). Devuelve solo la transcripción literal sin comillas ni notas.'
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
        conversationContents.push({
          role: 'user',
          parts: [{ text: userText }]
        });
      } else if (audioBase64) {
        // Audio was silent or unintelligible
        res.json({
          transcript: '',
          replyText: 'No alcancé a escuchar ningún comando. Intenta hablar más cerca del micrófono.',
          functionCalls: [],
          modelContent: null,
          contents: conversationContents
        });
        return;
      } else {
        res.status(400).json({ error: 'Envía un comando de voz o texto para continuar.' });
        return;
      }

      const response = await ai.models.generateContent({
        model: 'gemini-4-hydrogen',
        contents: conversationContents,
        config: {
          systemInstruction: buildSystemInstruction(body.context),
          thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
          tools: [{ functionDeclarations: ASSISTANT_TOOLS }]
        }
      });

      const modelContent = response.candidates?.[0]?.content ?? null;
      const functionCalls = (response.functionCalls ?? []).map((fc) => ({
        id: fc.id,
        name: fc.name ?? '',
        args: (fc.args ?? {}) as Record<string, unknown>
      }));

      const updatedContents = modelContent
        ? [...conversationContents, modelContent]
        : conversationContents;

      res.json({
        transcript,
        replyText: (response.text ?? '').trim(),
        functionCalls,
        modelContent,
        contents: updatedContents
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
                  style: 'Clear, friendly, concise Spanish voice assistant'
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

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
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
  app.listen(port, '0.0.0.0', () => {
    console.log(`Boost6 full-stack server running on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Boost6 server:', err);
  process.exit(1);
});
