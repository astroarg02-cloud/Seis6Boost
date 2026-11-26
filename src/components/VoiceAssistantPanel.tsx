import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  CheckCircle2,
  ExternalLink,
  Mic,
  MicOff,
  Send,
  Sparkles,
  Square,
  Terminal,
  Trash2,
  Volume2,
  VolumeX,
  X
} from 'lucide-react';
import {
  AssistantContextSnapshot,
  AssistantFunctionCall,
  AssistantFunctionResponseItem,
  AssistantVoiceName,
  VoiceActionBadge,
  VoiceChatMessage,
  VoiceExternalLink
} from '../types/voiceAssistant';
import {
  blobToBase64,
  requestAssistantSpeech,
  requestAssistantTurn,
  speakWithBrowserFallback
} from '../services/voiceAssistantClient';
import { CUPERTINO_SPRING, FAST_EASE, SNAPPY_SPRING } from './MotionPrimitives';

export interface ExecutedToolResult {
  response: Record<string, unknown>;
  badges?: VoiceActionBadge[];
  externalLinks?: VoiceExternalLink[];
}

interface VoiceAssistantPanelProps {
  isOpen: boolean;
  onSetOpen: (open: boolean) => void;
  getContextSnapshot: () => AssistantContextSnapshot;
  executeFunctionCall: (call: AssistantFunctionCall) => Promise<ExecutedToolResult>;
}

const QUICK_PROMPTS = [
  'Agrega Free Fire y Call of Duty en modo boost',
  'Limpia la RAM, activa perfil extremo y red baja latencia',
  'Escanea y repara todas las fallas del sistema',
  'Sube el brillo del teléfono al máximo y pon 120Hz',
  'Abre YouTube fuera de la app'
];

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

export const VoiceAssistantPanel: React.FC<VoiceAssistantPanelProps> = ({
  isOpen,
  onSetOpen,
  getContextSnapshot,
  executeFunctionCall
}) => {
  const [messages, setMessages] = useState<VoiceChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: '¡Hola! Soy Boost6 Voice AI. Pídeme por voz agregar aplicaciones para optimizar, limpiar la RAM, reparar fallas o ejecutar comandos dentro y fuera de la app.',
      timestamp: nowTimeStr()
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isRecording, setIsRecording] = useState(false);
  const [liveCaption, setLiveCaption] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceName, setVoiceName] = useState<AssistantVoiceName>('Kore');
  const [micError, setMicError] = useState<string | null>(null);

  const geminiHistoryRef = useRef<unknown[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<{ stop?: () => void; abort?: () => void } | null>(null);
  const liveCaptionRef = useRef('');
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isProcessing, liveCaption]);

  useEffect(() => {
    return () => {
      stopPlayback();
      cleanupRecording();
    };
  }, []);

  const stopPlayback = () => {
    if (currentAudioRef.current) {
      currentAudioRef.current.pause();
      currentAudioRef.current.src = '';
      currentAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setIsSpeaking(false);
  };

  const cleanupRecording = () => {
    try {
      speechRecRef.current?.stop?.();
    } catch {
      // ignore
    }
    speechRecRef.current = null;

    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop());
      mediaStreamRef.current = null;
    }
    mediaRecorderRef.current = null;
  };

  const speakResponse = async (text: string) => {
    if (voiceMuted || !text.trim()) return;
    stopPlayback();
    setIsSpeaking(true);

    try {
      const tts = await requestAssistantSpeech(text, voiceName);
      const audio = new Audio(`data:${tts.mimeType};base64,${tts.audioBase64}`);
      currentAudioRef.current = audio;
      audio.onended = () => {
        if (currentAudioRef.current === audio) {
          currentAudioRef.current = null;
        }
        setIsSpeaking(false);
      };
      audio.onerror = async () => {
        currentAudioRef.current = null;
        await speakWithBrowserFallback(text);
        setIsSpeaking(false);
      };
      await audio.play();
    } catch {
      await speakWithBrowserFallback(text);
      setIsSpeaking(false);
    }
  };

  const runAssistantConversation = async (params: {
    userText?: string;
    audioBase64?: string;
    audioMimeType?: string;
  }) => {
    setIsProcessing(true);
    setMicError(null);
    stopPlayback();

    const optimisticUserId = `u-${Date.now()}`;
    if (params.userText) {
      setMessages((prev) => [
        ...prev,
        {
          id: optimisticUserId,
          role: 'user',
          text: params.userText!,
          timestamp: nowTimeStr()
        }
      ]);
    } else {
      setMessages((prev) => [
        ...prev,
        {
          id: optimisticUserId,
          role: 'user',
          text: 'Procesando comando de voz...',
          timestamp: nowTimeStr()
        }
      ]);
    }

    try {
      let turn = await requestAssistantTurn({
        userText: params.userText,
        audioBase64: params.audioBase64,
        audioMimeType: params.audioMimeType,
        contents: geminiHistoryRef.current,
        context: getContextSnapshot()
      });

      if (!params.userText) {
        const spokenText = turn.transcript?.trim() || '(Audio recibido)';
        setMessages((prev) =>
          prev.map((m) => (m.id === optimisticUserId ? { ...m, text: spokenText } : m))
        );
      }

      geminiHistoryRef.current = turn.contents;

      const collectedBadges: VoiceActionBadge[] = [];
      const collectedLinks: VoiceExternalLink[] = [];
      let safetyLoop = 0;

      while (turn.functionCalls.length > 0 && safetyLoop < 4) {
        safetyLoop += 1;
        const functionResponses: AssistantFunctionResponseItem[] = [];

        for (const call of turn.functionCalls) {
          const execResult = await executeFunctionCall(call);
          if (execResult.badges) collectedBadges.push(...execResult.badges);
          if (execResult.externalLinks) collectedLinks.push(...execResult.externalLinks);
          functionResponses.push({
            id: call.id,
            name: call.name,
            response: execResult.response
          });
        }

        turn = await requestAssistantTurn({
          contents: geminiHistoryRef.current,
          functionResponses,
          context: getContextSnapshot()
        });
        geminiHistoryRef.current = turn.contents;
      }

      const finalReply =
        turn.replyText.trim() ||
        (collectedBadges.length > 0
          ? 'Listo, ejecuté las acciones solicitadas.'
          : 'Comando procesado correctamente.');

      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: finalReply,
          timestamp: nowTimeStr(),
          actions: collectedBadges.length > 0 ? collectedBadges : undefined,
          externalLinks: collectedLinks.length > 0 ? collectedLinks : undefined
        }
      ]);

      void speakResponse(finalReply);
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Error al procesar el comando.';
      setMessages((prev) => [
        ...prev,
        {
          id: `err-${Date.now()}`,
          role: 'assistant',
          text: msg,
          timestamp: nowTimeStr(),
          isError: true
        }
      ]);
      void speakResponse(msg);
    } finally {
      setIsProcessing(false);
    }
  };

  const startVoiceRecording = async () => {
    if (isProcessing || isRecording) return;
    setMicError(null);
    stopPlayback();
    setLiveCaption('');
    liveCaptionRef.current = '';

    // Optional live captioning via Web Speech API while MediaRecorder records high-quality audio
    const SpeechRecCtor =
      typeof window !== 'undefined'
        ? ((window as unknown as Record<string, unknown>).SpeechRecognition ||
            (window as unknown as Record<string, unknown>).webkitSpeechRecognition)
        : null;

    if (typeof SpeechRecCtor === 'function') {
      try {
        const rec = new (SpeechRecCtor as new () => {
          lang: string;
          continuous: boolean;
          interimResults: boolean;
          onresult: ((ev: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null;
          onerror: (() => void) | null;
          start: () => void;
          stop: () => void;
        })();
        rec.lang = 'es-ES';
        rec.continuous = true;
        rec.interimResults = true;
        rec.onresult = (ev) => {
          const chunks: string[] = [];
          for (let i = 0; i < ev.results.length; i += 1) {
            const item = ev.results[i];
            if (item?.[0]?.transcript) chunks.push(item[0].transcript);
          }
          const combined = chunks.join(' ').trim();
          liveCaptionRef.current = combined;
          setLiveCaption(combined);
        };
        rec.onerror = () => {
          // Audio MediaRecorder still handles transcription cleanly
        };
        rec.start();
        speechRecRef.current = rec;
      } catch {
        // Ignore SpeechRecognition startup error
      }
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      if (speechRecRef.current) {
        setIsRecording(true);
        return;
      }
      setMicError('Tu navegador no permite acceso al micrófono. Escribe tu comando abajo.');
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];

      const preferredTypes = [
        'audio/webm;codecs=opus',
        'audio/webm',
        'audio/mp4',
        'audio/ogg;codecs=opus'
      ];
      const mimeType =
        typeof MediaRecorder !== 'undefined'
          ? preferredTypes.find((t) => MediaRecorder.isTypeSupported(t)) || ''
          : '';

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);

      mediaRecorderRef.current = recorder;
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = async () => {
        const chunks = audioChunksRef.current;
        const usedMime = recorder.mimeType || mimeType || 'audio/webm';
        cleanupRecording();

        const blob = new Blob(chunks, { type: usedMime });
        const caption = liveCaptionRef.current.trim();
        setLiveCaption('');

        if (blob.size >= 800) {
          const audioBase64 = await blobToBase64(blob);
          await runAssistantConversation({
            audioBase64,
            audioMimeType: usedMime
          });
        } else if (caption) {
          await runAssistantConversation({ userText: caption });
        } else {
          setMicError('No se capturó audio suficiente. Mantén pulsado o habla más cerca.');
        }
      };

      recorder.start(250);
      setIsRecording(true);
    } catch {
      cleanupRecording();
      setMicError('Permiso de micrófono denegado. Actívalo en el navegador o escribe tu comando.');
    }
  };

  const stopVoiceRecording = () => {
    if (!isRecording) return;
    setIsRecording(false);

    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
      return;
    }

    // Fallback when only SpeechRecognition was active
    const caption = liveCaptionRef.current.trim();
    cleanupRecording();
    setLiveCaption('');
    if (caption) {
      void runAssistantConversation({ userText: caption });
    }
  };

  const handleSubmitText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || isProcessing) return;
    setInputText('');
    void runAssistantConversation({ userText: trimmed });
  };

  const handleClearHistory = () => {
    stopPlayback();
    geminiHistoryRef.current = [];
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: 'Conversación reiniciada. ¿Qué aplicación agregamos o qué comando ejecutamos?',
        timestamp: nowTimeStr()
      }
    ]);
  };

  return (
    <>
      {/* Floating Voice AI Trigger Orb */}
      <div className="fixed bottom-5 right-5 z-40 flex items-center gap-2.5">
        <AnimatePresence>
          {!isOpen && (
            <motion.button
              type="button"
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              whileHover={{ scale: 1.05 }}
              whileTap={{ scale: 0.94 }}
              transition={CUPERTINO_SPRING}
              onClick={() => onSetOpen(true)}
              className="group relative flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 text-white shadow-2xl shadow-blue-600/35 border border-white/20 cursor-pointer transform-gpu"
              aria-label="Abrir asistente de voz IA"
            >
              <span className="relative flex items-center justify-center w-6 h-6 rounded-full bg-white/15">
                <Mic className="w-3.5 h-3.5 text-white" />
                {isSpeaking && (
                  <span className="absolute inset-0 rounded-full animate-ping bg-emerald-400/50" />
                )}
              </span>
              <span className="text-[13px] font-semibold tracking-tight whitespace-nowrap">
                Voz IA
              </span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Voice AI Assistant Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={CUPERTINO_SPRING}
            className="fixed bottom-4 right-4 z-50 w-[min(94vw,440px)] h-[min(82vh,640px)] rounded-3xl bg-[#0F1117]/95 backdrop-blur-2xl border border-white/15 shadow-2xl flex flex-col overflow-hidden transform-gpu"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-white/[0.08] bg-white/[0.02] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-2xl flex items-center justify-center border shrink-0 transition-colors ${
                    isRecording
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                      : isSpeaking
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-blue-600/20 border-blue-500/40 text-blue-300'
                  }`}
                >
                  {isRecording ? (
                    <Mic className="w-4 h-4 animate-pulse" />
                  ) : isSpeaking ? (
                    <Volume2 className="w-4 h-4 animate-pulse" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <h2 className="text-[14.5px] font-bold text-white truncate">
                    Boost6 Voice AI
                  </h2>
                  <p className="text-[11px] text-zinc-400 truncate">
                    {isRecording
                      ? 'Escuchando tu voz...'
                      : isProcessing
                      ? 'Analizando y ejecutando...'
                      : isSpeaking
                      ? 'Hablando respuesta...'
                      : 'Control total por voz · Dentro y fuera'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label="Voz del asistente"
                  value={voiceName}
                  onChange={(e) => setVoiceName(e.target.value as AssistantVoiceName)}
                  className="px-2 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[11px] font-medium text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer"
                >
                  <option value="Kore">Voz Kore</option>
                  <option value="Puck">Voz Puck</option>
                  <option value="Zephyr">Voz Zephyr</option>
                  <option value="Charon">Voz Charon</option>
                  <option value="Fenrir">Voz Fenrir</option>
                </select>

                <button
                  type="button"
                  onClick={() => {
                    if (!voiceMuted) stopPlayback();
                    setVoiceMuted(!voiceMuted);
                  }}
                  title={voiceMuted ? 'Activar voz del asistente' : 'Silenciar voz'}
                  className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-300 transition-colors cursor-pointer"
                >
                  {voiceMuted ? (
                    <VolumeX className="w-3.5 h-3.5 text-zinc-400" />
                  ) : (
                    <Volume2 className="w-3.5 h-3.5 text-blue-400" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleClearHistory}
                  title="Limpiar conversación"
                  className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  onClick={() => onSetOpen(false)}
                  title="Cerrar asistente"
                  className="p-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-white/10 text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>

            {/* Quick Voice Command Chips */}
            <div className="px-3.5 py-2 border-b border-white/[0.06] flex items-center gap-1.5 overflow-x-auto scrollbar-none bg-black/25">
              {QUICK_PROMPTS.map((prompt) => (
                <button
                  key={prompt}
                  type="button"
                  disabled={isProcessing || isRecording}
                  onClick={() => runAssistantConversation({ userText: prompt })}
                  className="px-2.5 py-1 rounded-lg bg-zinc-900/90 hover:bg-blue-600/25 border border-white/[0.08] hover:border-blue-500/35 text-[11px] text-zinc-300 hover:text-white whitespace-nowrap shrink-0 transition-colors disabled:opacity-45 cursor-pointer"
                >
                  {prompt}
                </button>
              ))}
            </div>

            {/* Conversation Feed */}
            <div className="flex-1 overflow-y-auto p-3.5 space-y-3">
              {messages.map((msg) => (
                <motion.div
                  key={msg.id}
                  initial={{ opacity: 0, y: 6 }}
                  animate={{ opacity: 1, y: 0 }}
                  transition={FAST_EASE}
                  className={`flex flex-col ${
                    msg.role === 'user' ? 'items-end' : 'items-start'
                  }`}
                >
                  <div
                    className={`max-w-[88%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white rounded-br-md'
                        : msg.isError
                        ? 'bg-rose-500/15 border border-rose-500/30 text-rose-200 rounded-bl-md'
                        : 'bg-[#171A22] border border-white/[0.08] text-zinc-100 rounded-bl-md'
                    }`}
                  >
                    <p>{msg.text}</p>

                    {/* Action badges */}
                    {msg.actions && msg.actions.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                        {msg.actions.map((act) => (
                          <span
                            key={act.id}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-mono ${
                              act.status === 'error'
                                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/30'
                                : act.status === 'warning'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : act.scope === 'device'
                                ? 'bg-indigo-500/20 text-indigo-200 border border-indigo-500/30'
                                : act.scope === 'external'
                                ? 'bg-cyan-500/20 text-cyan-200 border border-cyan-500/30'
                                : 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                            }`}
                          >
                            {act.scope === 'device' ? (
                              <Terminal className="w-2.5 h-2.5 shrink-0" />
                            ) : (
                              <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                            )}
                            <span>{act.label}</span>
                          </span>
                        ))}
                      </div>
                    )}

                    {/* Safe External Action Cards */}
                    {msg.externalLinks && msg.externalLinks.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        {msg.externalLinks.map((link, idx) => (
                          <a
                            key={`${link.url}-${idx}`}
                            href={link.url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-between gap-2 px-2.5 py-2 rounded-xl bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/35 text-[12px] font-semibold text-blue-200 transition-colors"
                          >
                            <span className="truncate">{link.label}</span>
                            <ExternalLink className="w-3.5 h-3.5 shrink-0" />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500 mt-1 px-1 tabular-nums">
                    {msg.timestamp}
                  </span>
                </motion.div>
              ))}

              {/* Live recording caption / processing indicator */}
              {isRecording && (
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-[12.5px] text-rose-200 flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0" />
                  <span className="flex-1">
                    {liveCaption ? `"${liveCaption}"` : 'Habla ahora... pulsa Detener al terminar.'}
                  </span>
                </div>
              )}

              {isProcessing && (
                <div className="p-3 rounded-2xl bg-blue-600/10 border border-blue-500/25 text-[12px] text-blue-200 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                  <span>Ejecutando orden con Boost6 Voice AI...</span>
                </div>
              )}

              <div ref={feedEndRef} />
            </div>

            {/* Mic error banner */}
            {micError && (
              <div className="mx-3.5 mb-2 px-3 py-2 rounded-xl bg-amber-500/15 border border-amber-500/30 text-[11.5px] text-amber-200 flex items-center justify-between gap-2">
                <span className="flex items-center gap-1.5">
                  <MicOff className="w-3.5 h-3.5 shrink-0" />
                  <span>{micError}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setMicError(null)}
                  className="text-amber-300 hover:text-white cursor-pointer"
                >
                  ×
                </button>
              </div>
            )}

            {/* Bottom Input & Voice Bar */}
            <div className="p-3 border-t border-white/[0.08] bg-black/45 space-y-2.5">
              <form onSubmit={handleSubmitText} className="flex items-center gap-2">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  disabled={isProcessing || isRecording}
                  placeholder="Habla o escribe cualquier comando..."
                  className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-zinc-900 border border-white/10 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500 disabled:opacity-50"
                />

                <motion.button
                  type="submit"
                  whileTap={{ scale: 0.94 }}
                  transition={SNAPPY_SPRING}
                  disabled={!inputText.trim() || isProcessing || isRecording}
                  aria-label="Enviar comando"
                  className="p-2.5 rounded-2xl bg-zinc-800 hover:bg-blue-600 text-zinc-200 hover:text-white border border-white/10 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                >
                  <Send className="w-4 h-4" />
                </motion.button>

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SNAPPY_SPRING}
                  disabled={isProcessing}
                  onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                  aria-label={isRecording ? 'Detener y enviar voz' : 'Hablar por micrófono'}
                  className={`px-3.5 py-2.5 rounded-2xl font-semibold text-[12.5px] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-lg ${
                    isRecording
                      ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30'
                      : 'bg-blue-600 hover:bg-blue-500 text-white shadow-blue-600/25'
                  } disabled:opacity-45`}
                >
                  {isRecording ? (
                    <>
                      <Square className="w-3.5 h-3.5 fill-current" />
                      <span>Enviar</span>
                    </>
                  ) : (
                    <>
                      <Mic className="w-4 h-4" />
                      <span>Hablar</span>
                    </>
                  )}
                </motion.button>
              </form>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
