import {
  AssistantContextSnapshot,
  AssistantFunctionCall,
  AssistantFunctionResponseItem,
  AssistantMemoryItem,
  AssistantVoiceName,
  MemoryUpdateEvent,
  VoiceExternalLink,
  VoiceImageAttachment
} from '../types/voiceAssistant';

export type LiveSessionState = 'connecting' | 'listening' | 'thinking' | 'speaking' | 'closed';

export interface LiveVoiceCallbacks {
  onStateChange: (state: LiveSessionState) => void;
  onInputTranscript: (deltaText: string) => void;
  onOutputTranscript: (deltaText: string) => void;
  onInterrupted: () => void;
  onTurnComplete: () => void;
  onToolCalls: (calls: AssistantFunctionCall[]) => void;
  onGroundingLinks: (links: VoiceExternalLink[]) => void;
  onImages?: (images: VoiceImageAttachment[]) => void;
  onMemoryUpdated: (event: MemoryUpdateEvent) => void;
  onWarning?: (message: string) => void;
  onError: (message: string) => void;
  onClose: () => void;
}

function uint8ToBase64(bytes: Uint8Array): string {
  let binary = '';
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode(...slice);
  }
  return btoa(binary);
}

function base64ToUint8(b64: string): Uint8Array {
  const binary = atob(b64);
  const len = binary.length;
  const out = new Uint8Array(len);
  for (let i = 0; i < len; i += 1) {
    out[i] = binary.charCodeAt(i);
  }
  return out;
}

function downsampleToInt16PcmBase64(
  floatBuffer: Float32Array,
  inputSampleRate: number,
  targetSampleRate = 16000
): string {
  const ratio = inputSampleRate / targetSampleRate;
  const outLength = Math.max(1, Math.floor(floatBuffer.length / ratio));
  const pcm16 = new Int16Array(outLength);

  for (let i = 0; i < outLength; i += 1) {
    const pos = i * ratio;
    const idx = Math.floor(pos);
    const frac = pos - idx;
    const s0 = floatBuffer[idx] ?? 0;
    const s1 = floatBuffer[Math.min(idx + 1, floatBuffer.length - 1)] ?? s0;
    const sample = Math.max(-1, Math.min(1, s0 + (s1 - s0) * frac));
    pcm16[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }

  return uint8ToBase64(new Uint8Array(pcm16.buffer));
}

export class LiveVoiceSession {
  private ws: WebSocket | null = null;
  private inputCtx: AudioContext | null = null;
  private outputCtx: AudioContext | null = null;
  private mediaStream: MediaStream | null = null;
  private processor: ScriptProcessorNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private silentGain: GainNode | null = null;

  private activeOutputSources = new Set<AudioBufferSourceNode>();
  private nextStartTime = 0;
  private micMuted = false;
  private speakerMuted = false;
  private closed = false;
  private connectTimeout: ReturnType<typeof setTimeout> | null = null;
  private callbacks: LiveVoiceCallbacks;

  constructor(callbacks: LiveVoiceCallbacks) {
    this.callbacks = callbacks;
  }

  async start(
    voiceName: AssistantVoiceName,
    context: AssistantContextSnapshot,
    clientId?: string,
    memories?: AssistantMemoryItem[]
  ): Promise<void> {
    if (this.closed) return;
    this.callbacks.onStateChange('connecting');

    let stream: MediaStream | null = null;
    if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
      try {
        stream = await navigator.mediaDevices.getUserMedia({
          audio: {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
            channelCount: 1
          }
        });
      } catch (firstErr) {
        try {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        } catch (micErr) {
          const errName = micErr instanceof DOMException ? micErr.name : '';
          if (
            errName === 'NotAllowedError' ||
            errName === 'PermissionDeniedError' ||
            errName === 'SecurityError'
          ) {
            throw new Error(
              'Permiso de micrófono denegado. Habilítalo en los permisos del navegador para conversar en vivo.'
            );
          }
          // Hardware missing or busy: allow Live session in listen + text mode
          console.warn('[LiveVoice] Microphone unavailable, continuing in listen+text mode:', firstErr, micErr);
          stream = null;
          this.micMuted = true;
          this.callbacks.onWarning?.(
            'No se detectó micrófono activo; conectado en modo escucha y texto en vivo.'
          );
        }
      }
    } else {
      this.micMuted = true;
      this.callbacks.onWarning?.(
        'Navegador sin captura de micrófono; conectado en modo escucha y texto en vivo.'
      );
    }

    if (this.closed) {
      stream?.getTracks().forEach((t) => t.stop());
      return;
    }
    this.mediaStream = stream;

    const AudioCtxCtor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;

    if (stream) {
      try {
        this.inputCtx = new AudioCtxCtor({ sampleRate: 16000 });
      } catch {
        this.inputCtx = new AudioCtxCtor();
      }
      if (this.inputCtx.state === 'suspended') {
        await this.inputCtx.resume().catch(() => undefined);
      }
    }

    try {
      this.outputCtx = new AudioCtxCtor({ sampleRate: 24000 });
    } catch {
      this.outputCtx = new AudioCtxCtor();
    }
    if (this.outputCtx.state === 'suspended') {
      await this.outputCtx.resume().catch(() => undefined);
    }

    try {
      const healthRes = await fetch('/api/health');
      if (healthRes.ok) {
        const health = (await healthRes.json()) as { hasGeminiKey?: boolean };
        if (health.hasGeminiKey === false) {
          this.callbacks.onError(
            'Falta configurar GEMINI_API_KEY en Settings > Secrets para conectar En vivo.'
          );
          this.close();
          return;
        }
      }
    } catch {
      // Proceed to WebSocket attempt even if health check was intercepted
    }

    if (this.closed) return;

    const wsProtocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${wsProtocol}//${window.location.host}/ws/live`;
    let ws: WebSocket;
    try {
      ws = new WebSocket(wsUrl);
    } catch (wsErr) {
      throw new Error(
        wsErr instanceof Error
          ? `No se pudo abrir el canal WebSocket: ${wsErr.message}`
          : 'No se pudo abrir el canal WebSocket /ws/live.'
      );
    }

    this.ws = ws;
    let receivedReady = false;
    let receivedError = false;

    this.connectTimeout = setTimeout(() => {
      if (!this.closed && !receivedReady) {
        receivedError = true;
        this.callbacks.onError(
          'Tiempo de espera agotado al conectar en vivo. Verifica tu conexión o GEMINI_API_KEY.'
        );
        this.close();
      }
    }, 15000);

    ws.onopen = () => {
      if (this.closed) return;
      ws.send(
        JSON.stringify({
          type: 'setup',
          voiceName,
          context,
          clientId,
          memories
        })
      );
    };

    ws.onmessage = (event) => {
      if (this.closed) return;
      try {
        const msg = JSON.parse(String(event.data)) as {
          type?: string;
          text?: string;
          data?: string;
          status?: string;
          message?: string;
          calls?: AssistantFunctionCall[];
          links?: VoiceExternalLink[];
          images?: VoiceImageAttachment[];
          action?: MemoryUpdateEvent['action'];
          label?: string;
          item?: AssistantMemoryItem;
          memories?: AssistantMemoryItem[];
        };

        switch (msg.type) {
          case 'ready':
            receivedReady = true;
            if (this.connectTimeout) {
              clearTimeout(this.connectTimeout);
              this.connectTimeout = null;
            }
            this.startMicPipeline();
            this.callbacks.onStateChange('listening');
            break;
          case 'input_transcript':
            if (msg.text) this.callbacks.onInputTranscript(msg.text);
            break;
          case 'output_transcript':
            if (msg.text) this.callbacks.onOutputTranscript(msg.text);
            break;
          case 'audio':
            if (msg.data) {
              this.callbacks.onStateChange('speaking');
              this.schedulePcm24kAudio(msg.data);
            }
            break;
          case 'interrupted':
            this.stopOutputPlayback();
            this.callbacks.onInterrupted();
            this.callbacks.onStateChange('listening');
            break;
          case 'interaction_status':
            if (msg.status === 'IN_PROGRESS') {
              this.callbacks.onStateChange('thinking');
            } else if (msg.status === 'IDLE') {
              this.callbacks.onStateChange('listening');
              this.callbacks.onTurnComplete();
            }
            break;
          case 'turn_complete':
            this.callbacks.onTurnComplete();
            if (this.activeOutputSources.size === 0) {
              this.callbacks.onStateChange('listening');
            }
            break;
          case 'tool_calls':
            if (Array.isArray(msg.calls) && msg.calls.length > 0) {
              this.callbacks.onToolCalls(msg.calls);
            }
            break;
          case 'grounding_links':
            if (Array.isArray(msg.links) && msg.links.length > 0) {
              this.callbacks.onGroundingLinks(msg.links);
            }
            break;
          case 'images':
            if (Array.isArray(msg.images) && msg.images.length > 0) {
              this.callbacks.onImages?.(msg.images);
            }
            break;
          case 'memory_updated':
            if (Array.isArray(msg.memories)) {
              this.callbacks.onMemoryUpdated({
                action: msg.action ?? 'learned',
                label: msg.label ?? 'Memoria actualizada',
                item: msg.item,
                memories: msg.memories
              });
            }
            break;
          case 'error':
            receivedError = true;
            this.callbacks.onError(msg.message || 'Error en conversación en tiempo real.');
            break;
          case 'closed':
            if (!receivedReady && !receivedError) {
              receivedError = true;
              this.callbacks.onError('La sesión en vivo se cerró antes de completar la conexión.');
            }
            this.close();
            break;
          default:
            break;
        }
      } catch {
        // Ignore non-JSON frame
      }
    };

    ws.onerror = () => {
      if (!this.closed && !receivedError) {
        receivedError = true;
        this.callbacks.onError(
          receivedReady
            ? 'Se interrumpió la conexión WebSocket de voz en tiempo real.'
            : 'No se pudo establecer la conexión WebSocket con /ws/live.'
        );
      }
    };

    ws.onclose = (ev) => {
      if (!this.closed) {
        if (!receivedReady && !receivedError) {
          this.callbacks.onError(
            ev.reason || `No se pudo conectar en vivo (código ${ev.code || 1006}).`
          );
        }
        this.close();
      }
    };
  }

  private startMicPipeline() {
    if (!this.inputCtx || !this.mediaStream || this.closed) return;

    const source = this.inputCtx.createMediaStreamSource(this.mediaStream);
    const processor = this.inputCtx.createScriptProcessor(4096, 1, 1);
    const silentGain = this.inputCtx.createGain();
    silentGain.gain.value = 0;

    this.sourceNode = source;
    this.processor = processor;
    this.silentGain = silentGain;

    const sampleRate = this.inputCtx.sampleRate || 16000;

    processor.onaudioprocess = (ev) => {
      if (this.closed || this.micMuted || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
        return;
      }
      const inputData = ev.inputBuffer.getChannelData(0);
      const b64 = downsampleToInt16PcmBase64(inputData, sampleRate, 16000);
      this.safeSendJson({ type: 'audio', data: b64 });
    };

    source.connect(processor);
    processor.connect(silentGain);
    silentGain.connect(this.inputCtx.destination);
  }

  private safeSendJson(payload: Record<string, unknown>): boolean {
    if (this.closed || !this.ws || this.ws.readyState !== WebSocket.OPEN) {
      return false;
    }
    try {
      this.ws.send(JSON.stringify(payload));
      return true;
    } catch {
      return false;
    }
  }

  private schedulePcm24kAudio(base64Pcm: string) {
    if (this.speakerMuted || !this.outputCtx || this.closed) return;
    if (this.outputCtx.state === 'suspended') {
      void this.outputCtx.resume();
    }

    const bytes = base64ToUint8(base64Pcm);
    const sampleCount = Math.floor(bytes.byteLength / 2);
    if (sampleCount <= 0) return;

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const float32 = new Float32Array(sampleCount);
    for (let i = 0; i < sampleCount; i += 1) {
      float32[i] = view.getInt16(i * 2, true) / 32768;
    }

    const audioBuffer = this.outputCtx.createBuffer(1, sampleCount, 24000);
    audioBuffer.copyToChannel(float32, 0);

    const src = this.outputCtx.createBufferSource();
    src.buffer = audioBuffer;
    src.connect(this.outputCtx.destination);

    const now = this.outputCtx.currentTime;
    const startAt = Math.max(this.nextStartTime, now + 0.02);
    this.nextStartTime = startAt + audioBuffer.duration;

    this.activeOutputSources.add(src);
    src.onended = () => {
      this.activeOutputSources.delete(src);
      if (this.activeOutputSources.size === 0 && !this.closed) {
        this.callbacks.onStateChange('listening');
      }
    };
    src.start(startAt);
  }

  stopOutputPlayback() {
    for (const node of this.activeOutputSources) {
      try {
        node.stop();
        node.disconnect();
      } catch {
        // ignore
      }
    }
    this.activeOutputSources.clear();
    this.nextStartTime = 0;
  }

  setMicMuted(muted: boolean) {
    this.micMuted = muted;
  }

  setSpeakerMuted(muted: boolean) {
    this.speakerMuted = muted;
    if (muted) {
      this.stopOutputPlayback();
    }
  }

  sendText(text: string): boolean {
    if (!text.trim()) {
      return false;
    }
    this.stopOutputPlayback();
    return this.safeSendJson({ type: 'text', text: text.trim() });
  }

  sendContextUpdate(context: AssistantContextSnapshot, reason?: string): boolean {
    return this.safeSendJson({ type: 'context_update', context, reason });
  }

  sendToolResponses(responses: AssistantFunctionResponseItem[]) {
    if (responses.length === 0) {
      return;
    }
    this.safeSendJson({ type: 'tool_response', responses });
  }

  close() {
    if (this.closed) return;
    this.closed = true;
    if (this.connectTimeout) {
      clearTimeout(this.connectTimeout);
      this.connectTimeout = null;
    }
    this.stopOutputPlayback();

    try {
      this.processor?.disconnect();
      this.sourceNode?.disconnect();
      this.silentGain?.disconnect();
    } catch {
      // ignore
    }
    this.processor = null;
    this.sourceNode = null;
    this.silentGain = null;

    if (this.mediaStream) {
      this.mediaStream.getTracks().forEach((t) => t.stop());
      this.mediaStream = null;
    }

    try {
      void this.inputCtx?.close();
    } catch {
      // ignore
    }
    try {
      void this.outputCtx?.close();
    } catch {
      // ignore
    }
    this.inputCtx = null;
    this.outputCtx = null;

    if (this.ws) {
      try {
        if (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING) {
          this.ws.close();
        }
      } catch {
        // ignore
      }
      this.ws = null;
    }

    this.callbacks.onStateChange('closed');
    this.callbacks.onClose();
  }
}
