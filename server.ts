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

const LIVE_TOOLS: FunctionDeclaration[] = [
  ...ASSISTANT_TOOLS.map((tool) => ({
    ...tool,
    behavior: Behavior.NON_BLOCKING
  })),
  LIVE_WEB_RESEARCH_TOOL
];

function buildSystemInstruction(
  context: Record<string, unknown> | undefined,
  isLiveVoice = false
): string {
  const safeContext = context ? JSON.stringify(context) : '{}';
  return [
    'You are Boost6 Voice AI, a deeply intelligent, real-time conversational & universal voice assistant built into Boost6 (Optimizer by Seis6 Team).',
    'Core comprehension & conversation rules:',
    '1. DEEP INTENT COMPREHENSION (ANY LANGUAGE, ANY ACCENT, ANY STYLE): Understand the user in ANY human language (Spanish, English, Portuguese, French, German, Italian, Arabic, Japanese, Korean, Chinese, Hindi, Russian, etc.), regional dialect, slang, colloquial expressions, indirect/implicit wishes, or phonetic/misheard speech-to-text transcripts (e.g., "fri fayer" = Free Fire, "guatsap" = WhatsApp, "yutu" = YouTube, "calof duti" = Call of Duty, "pabgi" = PUBG, "espotifai" = Spotify, "mi cel está hirviendo" = cool down device / run thermal guard & deep clean, "no se me traba / va lag" = optimize game/CPU extreme/deep clean, "estoy aburrido" = converse naturally and suggest games/music/activities). Infer what the user REALLY wants even from incomplete, casual, or noisy phrases.',
    '2. NATURAL REAL-TIME CONVERSATION: Talk naturally like a sharp, warm, attentive human companion in a live conversation. Always reply in the exact language and tone the user uses (unless they ask to translate or switch languages).',
    isLiveVoice
      ? '   - In live voice mode: speak naturally, conversationally, and concisely (1-3 crisp spoken sentences without markdown bullets, asterisks, or raw code syntax unless reading something specific). If an action succeeds, confirm it briefly and stay engaged for follow-ups.'
      : '   - Keep replies concise, natural, and conversational (2-3 sentences max, avoid heavy markdown unless requested).',
    '3. EXECUTE EVERYTHING REQUESTED (IN-APP, SYSTEM, & OUT-OF-APP):',
    '   - Optimization & Boost6 controls: add/manage/optimize any app or game (`add_background_app`, `manage_background_app`), clean RAM/caches (`run_deep_clean`), switch CPU profiles (`set_cpu_profile`), toggle network/touch boost (`toggle_network_boost`, `toggle_touch_boost`), reset ZRAM (`reset_zram`), scan/repair faults (`scan_and_repair_faults`), configure 24/7 Guardian (`configure_guardian_service`), navigate views (`navigate_app_ui`), inspect telemetry (`get_system_status`), manage Shizuku/Root/WebUSB (`authorize_privilege_or_usb`).',
    '   - Device & out-of-app Android actions: execute shell/ADB commands (`execute_device_shell_command`), launch ANY app (`open_external_action` with `launch_android_app`), play/search music or videos (`play_media`), open maps/directions (`open_maps`), search web (`search_web`), open any website (`open_url`), prepare WhatsApp message (`whatsapp_message`), toggle flashlight, adjust volume, open settings, set timers/alarms, dial numbers, compose emails, copy generated text/code/translations to clipboard, or share text (`device_and_productivity_action`).',
    '   - Live knowledge, reasoning, creative help & conversation: answer any question, use Google Search / `web_research` for live facts/weather/news/sports, brainstorm ideas, translate, tutor, write messages/emails/code, or simply chat naturally about anything.',
    '4. PROACTIVE MULTI-STEP EXECUTION: If one user desire implies multiple steps (e.g., "prepárame el teléfono para jugar Free Fire sin lag"), execute ALL helpful tools together (`add_background_app`, `set_cpu_profile` extreme, `toggle_network_boost`, `run_deep_clean`) instead of asking unnecessarily.',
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

async function createServer() {
  const app = express();
  const httpServer = http.createServer(app);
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
        alternatives?: unknown;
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
        // Audio was silent or unintelligible
        res.json({
          transcript: '',
          replyText: 'No alcancé a escuchar ningún comando. Intenta hablar más cerca del micrófono.',
          functionCalls: [],
          groundingLinks: [],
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
          systemInstruction: buildSystemInstruction(body.context, false),
          thinkingConfig: { thinkingLevel: ThinkingLevel.MEDIUM },
          tools: [
            { googleSearch: {} },
            { functionDeclarations: ASSISTANT_TOOLS }
          ],
          toolConfig: {
            includeServerSideToolInvocations: true
          }
        }
      });

      const modelContent = response.candidates?.[0]?.content ?? null;
      const functionCalls = (response.functionCalls ?? []).map((fc) => ({
        id: fc.id,
        name: fc.name ?? '',
        args: (fc.args ?? {}) as Record<string, unknown>
      }));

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
        .slice(0, 4);

      const updatedContents = modelContent
        ? [...conversationContents, modelContent]
        : conversationContents;

      res.json({
        transcript,
        replyText: (response.text ?? '').trim(),
        functionCalls,
        groundingLinks,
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

  const wss = new WebSocketServer({ server: httpServer, path: '/ws/live' });

  wss.on('connection', (clientWs: WebSocket) => {
    const ai = getGeminiClient();
    if (!ai) {
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(
          JSON.stringify({
            type: 'error',
            message: 'Falta configurar GEMINI_API_KEY en Settings > Secrets para activar la conversación en vivo.'
          })
        );
        clientWs.close();
      }
      return;
    }

    let session: Session | null = null;
    let isClosed = false;
    let connecting = false;
    const pendingAudioBeforeReady: string[] = [];

    const safeSend = (payload: Record<string, unknown>) => {
      if (!isClosed && clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify(payload));
      }
    };

    const connectLiveSession = async (
      voiceName: string,
      context: Record<string, unknown> | undefined
    ) => {
      if (connecting || session || isClosed) return;
      connecting = true;
      const safeVoice = ALLOWED_VOICES.has(voiceName) ? voiceName : 'Kore';

      try {
        const liveSession = await ai.live.connect({
          model: 'gemini-3.8-live-extended-thinking',
          config: {
            responseModalities: [Modality.AUDIO],
            thinkingConfig: {
              thinkingLevel: ThinkingLevel.LOW
            },
            speechConfig: {
              voiceConfig: {
                prebuiltVoiceConfig: { voiceName: safeVoice }
              }
            },
            inputAudioTranscription: {},
            outputAudioTranscription: {},
            tools: [{ functionDeclarations: LIVE_TOOLS }],
            systemInstruction: buildSystemInstruction(context, true)
          },
          callbacks: {
            onopen: () => {
              safeSend({ type: 'ready' });
            },
            onmessage: (message: LiveServerMessage) => {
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
                  if (name === 'web_research') {
                    const query = typeof args.query === 'string' ? args.query.trim() : '';
                    void (async () => {
                      try {
                        const research = await runLiveWebResearch(ai, query || 'latest information');
                        if (research.links.length > 0) {
                          safeSend({ type: 'grounding_links', links: research.links });
                        }
                        session?.sendToolResponse({
                          functionResponses: [
                            {
                              id: fc.id,
                              name: 'web_research',
                              response: { summary: research.summary, links: research.links },
                              scheduling: FunctionResponseScheduling.WHEN_IDLE
                            }
                          ]
                        });
                      } catch (err) {
                        session?.sendToolResponse({
                          functionResponses: [
                            {
                              id: fc.id,
                              name: 'web_research',
                              response: {
                                error: err instanceof Error ? err.message : 'Search error'
                              },
                              scheduling: FunctionResponseScheduling.WHEN_IDLE
                            }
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
              safeSend({
                type: 'error',
                message: ev?.message || 'Error en la sesión de voz en tiempo real.'
              });
            },
            onclose: () => {
              if (!isClosed) {
                safeSend({ type: 'closed' });
              }
            }
          }
        });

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
        void connectLiveSession('Kore', undefined);
      }
    }, 1200);

    clientWs.on('message', (rawData) => {
      try {
        const msg = JSON.parse(rawData.toString()) as {
          type?: string;
          voiceName?: string;
          context?: Record<string, unknown>;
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
          void connectLiveSession(msg.voiceName || 'Kore', msg.context);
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
            functionResponses: msg.responses.map((r) => ({
              id: r.id,
              name: r.name,
              response: r.response,
              scheduling: FunctionResponseScheduling.WHEN_IDLE
            }))
          });
        }
      } catch {
        // Ignore malformed frame
      }
    });

    clientWs.on('close', () => {
      isClosed = true;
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
  httpServer.listen(port, '0.0.0.0', () => {
    console.log(`Boost6 full-stack server running on http://0.0.0.0:${port}`);
  });
}

createServer().catch((err) => {
  console.error('Failed to start Boost6 server:', err);
  process.exit(1);
});
