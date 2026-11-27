import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Brain,
  CheckCircle2,
  ExternalLink,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  Send,
  Sparkles,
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
  AssistantMemoryCategory,
  AssistantMemoryItem,
  AssistantVoiceName,
  VoiceActionBadge,
  VoiceChatMessage,
  VoiceExternalLink,
  VoiceImageAttachment
} from '../types/voiceAssistant';
import {
  deleteMemoryRemote,
  getOrCreateClientId,
  loadLocalMemories,
  saveLocalMemories,
  syncMemoriesWithServer
} from '../services/memoryStore';
import { LiveSessionState, LiveVoiceSession } from '../services/liveVoiceClient';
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

function nowTimeStr(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}:${String(d.getSeconds()).padStart(2, '0')}`;
}

function appendTranscriptFragment(prev: string, fragment: string): string {
  const clean = fragment;
  if (!clean) return prev;
  if (!prev) return clean.trimStart();
  const needsSpace =
    !/\s$/.test(prev) && !/^\s/.test(clean) && !/^[.,!?;:)\]]/.test(clean);
  return needsSpace ? `${prev} ${clean}` : `${prev}${clean}`;
}

const MEMORY_CATEGORY_META: Record<
  AssistantMemoryCategory,
  { label: string; badgeClass: string }
> = {
  identity: {
    label: 'Identidad',
    badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-500/35'
  },
  preference: {
    label: 'Preferencia',
    badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-500/35'
  },
  habit: {
    label: 'Hábito',
    badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/35'
  },
  device_context: {
    label: 'Equipo',
    badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/35'
  },
  correction: {
    label: 'Aprendizaje',
    badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-500/35'
  },
  fact: {
    label: 'Dato',
    badgeClass: 'bg-indigo-500/20 text-indigo-300 border-indigo-500/35'
  }
};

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
      text: '¡Hola! Soy Boost6 Voice AI. Pulsa "En vivo" para iniciar una conversación continua en tiempo real en cualquier idioma.',
      timestamp: nowTimeStr()
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [voiceMuted, setVoiceMuted] = useState(false);
  const [voiceName, setVoiceName] = useState<AssistantVoiceName>('Kore');
  const [micError, setMicError] = useState<string | null>(null);

  // Adaptive Memory & Continuous Learning State
  const clientIdRef = useRef<string>(getOrCreateClientId());
  const [memories, setMemories] = useState<AssistantMemoryItem[]>(() => loadLocalMemories());
  const memoriesRef = useRef<AssistantMemoryItem[]>(memories);
  memoriesRef.current = memories;
  const [showMemories, setShowMemories] = useState(false);

  // Real-Time Gemini Live State
  const [liveActive, setLiveActive] = useState(false);
  const [liveState, setLiveState] = useState<LiveSessionState>('closed');
  const [liveMicMuted, setLiveMicMuted] = useState(false);
  const [liveUserDraft, setLiveUserDraft] = useState('');
  const [liveAssistantDraft, setLiveAssistantDraft] = useState('');
  const [livePendingBadges, setLivePendingBadges] = useState<VoiceActionBadge[]>([]);
  const [livePendingLinks, setLivePendingLinks] = useState<VoiceExternalLink[]>([]);
  const [livePendingImages, setLivePendingImages] = useState<VoiceImageAttachment[]>([]);
  const [previewImage, setPreviewImage] = useState<VoiceImageAttachment | null>(null);
  const [failedImageUrls, setFailedImageUrls] = useState<Record<string, boolean>>({});

  const feedEndRef = useRef<HTMLDivElement | null>(null);
  const liveSessionRef = useRef<LiveVoiceSession | null>(null);
  const liveUserDraftRef = useRef('');
  const liveAssistantDraftRef = useRef('');
  const liveBadgesRef = useRef<VoiceActionBadge[]>([]);
  const liveLinksRef = useRef<VoiceExternalLink[]>([]);
  const liveImagesRef = useRef<VoiceImageAttachment[]>([]);
  const executeFnRef = useRef(executeFunctionCall);
  executeFnRef.current = executeFunctionCall;
  const getContextRef = useRef(getContextSnapshot);
  getContextRef.current = getContextSnapshot;

  const applyServerMemories = useCallback((next: AssistantMemoryItem[]) => {
    memoriesRef.current = next;
    setMemories(next);
    saveLocalMemories(next);
  }, []);

  useEffect(() => {
    let active = true;
    void syncMemoriesWithServer(clientIdRef.current, memoriesRef.current).then((merged) => {
      if (active) {
        memoriesRef.current = merged;
        setMemories(merged);
      }
    });
    return () => {
      active = false;
    };
  }, []);

  const handleDeleteMemory = async (memoryId: string) => {
    const previous = memoriesRef.current;
    const optimistic =
      memoryId === 'all' ? [] : previous.filter((item) => item.id !== memoryId);
    applyServerMemories(optimistic);
    const synced = await deleteMemoryRemote(clientIdRef.current, memoryId);
    if (synced) {
      applyServerMemories(synced);
    }
  };

  useEffect(() => {
    feedEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, liveUserDraft, liveAssistantDraft, livePendingBadges, livePendingImages]);

  const commitLiveUserDraft = useCallback(() => {
    const txt = liveUserDraftRef.current.trim();
    if (!txt) return;
    liveUserDraftRef.current = '';
    setLiveUserDraft('');
    setMessages((prev) => [
      ...prev,
      {
        id: `lu-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'user',
        text: txt,
        timestamp: nowTimeStr()
      }
    ]);
  }, []);

  const commitLiveAssistantDraft = useCallback(() => {
    const txt = liveAssistantDraftRef.current.trim();
    const badges = [...liveBadgesRef.current];
    const links = [...liveLinksRef.current];
    const images = [...liveImagesRef.current];
    if (!txt && badges.length === 0 && links.length === 0 && images.length === 0) return;

    liveAssistantDraftRef.current = '';
    liveBadgesRef.current = [];
    liveLinksRef.current = [];
    liveImagesRef.current = [];
    setLiveAssistantDraft('');
    setLivePendingBadges([]);
    setLivePendingLinks([]);
    setLivePendingImages([]);

    setMessages((prev) => [
      ...prev,
      {
        id: `la-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'assistant',
        text: txt || (images.length > 0 ? 'Aquí tienes las imágenes encontradas:' : 'Acción ejecutada en tiempo real.'),
        timestamp: nowTimeStr(),
        actions: badges.length > 0 ? badges : undefined,
        externalLinks: links.length > 0 ? links : undefined,
        images: images.length > 0 ? images : undefined
      }
    ]);
  }, []);

  const stopPlayback = useCallback(() => {
    liveSessionRef.current?.stopOutputPlayback();
    setIsSpeaking(false);
  }, []);

  const stopLiveConversation = useCallback(() => {
    if (liveSessionRef.current) {
      const s = liveSessionRef.current;
      liveSessionRef.current = null;
      s.close();
    }
    commitLiveUserDraft();
    commitLiveAssistantDraft();
    setLiveActive(false);
    setLiveState('closed');
    setLiveMicMuted(false);
    setIsSpeaking(false);
  }, [commitLiveAssistantDraft, commitLiveUserDraft]);

  useEffect(() => {
    return () => {
      stopLiveConversation();
    };
  }, [stopLiveConversation]);

  const startLiveConversation = async () => {
    if (liveActive) return;
    stopPlayback();
    setMicError(null);

    const session = new LiveVoiceSession({
      onStateChange: (nextState) => {
        setLiveState(nextState);
        setIsSpeaking(nextState === 'speaking');
      },
      onInputTranscript: (delta) => {
        if (
          liveAssistantDraftRef.current.trim() ||
          liveBadgesRef.current.length > 0 ||
          liveLinksRef.current.length > 0 ||
          liveImagesRef.current.length > 0
        ) {
          commitLiveAssistantDraft();
        }
        const merged = appendTranscriptFragment(liveUserDraftRef.current, delta);
        liveUserDraftRef.current = merged;
        setLiveUserDraft(merged);
      },
      onOutputTranscript: (delta) => {
        if (liveUserDraftRef.current.trim()) {
          commitLiveUserDraft();
        }
        const merged = appendTranscriptFragment(liveAssistantDraftRef.current, delta);
        liveAssistantDraftRef.current = merged;
        setLiveAssistantDraft(merged);
      },
      onInterrupted: () => {
        commitLiveAssistantDraft();
      },
      onTurnComplete: () => {
        commitLiveUserDraft();
        commitLiveAssistantDraft();
      },
      onToolCalls: async (calls) => {
        if (liveUserDraftRef.current.trim()) {
          commitLiveUserDraft();
        }
        const responses: AssistantFunctionResponseItem[] = [];
        for (const call of calls) {
          try {
            const res = await executeFnRef.current(call);
            if (res.badges && res.badges.length > 0) {
              liveBadgesRef.current = [...liveBadgesRef.current, ...res.badges];
              setLivePendingBadges([...liveBadgesRef.current]);
            }
            if (res.externalLinks && res.externalLinks.length > 0) {
              for (const link of res.externalLinks) {
                if (!liveLinksRef.current.some((x) => x.url === link.url)) {
                  liveLinksRef.current = [...liveLinksRef.current, link];
                }
              }
              setLivePendingLinks([...liveLinksRef.current]);
            }
            responses.push({
              id: call.id,
              name: call.name,
              response: res.response
            });
          } catch (err) {
            responses.push({
              id: call.id,
              name: call.name,
              response: {
                ok: false,
                error: err instanceof Error ? err.message : 'Error ejecutando acción'
              }
            });
          }
        }
        liveSessionRef.current?.sendToolResponses(responses);
      },
      onGroundingLinks: (links) => {
        for (const link of links) {
          if (!liveLinksRef.current.some((x) => x.url === link.url)) {
            liveLinksRef.current = [...liveLinksRef.current, link];
          }
        }
        setLivePendingLinks([...liveLinksRef.current]);
      },
      onImages: (imgs) => {
        if (liveUserDraftRef.current.trim()) {
          commitLiveUserDraft();
        }
        for (const img of imgs) {
          if (img?.url && !liveImagesRef.current.some((x) => x.url === img.url)) {
            liveImagesRef.current = [...liveImagesRef.current, img];
          }
        }
        setLivePendingImages([...liveImagesRef.current]);
      },
      onMemoryUpdated: (ev) => {
        applyServerMemories(ev.memories);
        const badge: VoiceActionBadge = {
          id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          label: ev.label,
          status: ev.action === 'forgotten' ? 'warning' : 'ok',
          scope: 'in-app'
        };
        liveBadgesRef.current = [...liveBadgesRef.current, badge];
        setLivePendingBadges([...liveBadgesRef.current]);
      },
      onWarning: (msg) => {
        setMicError(msg);
      },
      onError: (msg) => {
        setMicError(msg);
      },
      onClose: () => {
        liveSessionRef.current = null;
        commitLiveUserDraft();
        commitLiveAssistantDraft();
        setLiveActive(false);
        setLiveState('closed');
        setLiveMicMuted(false);
        setIsSpeaking(false);
      }
    });

    session.setSpeakerMuted(voiceMuted);
    liveSessionRef.current = session;
    setLiveActive(true);
    setLiveMicMuted(false);

    try {
      await session.start(
        voiceName,
        getContextRef.current(),
        clientIdRef.current,
        memoriesRef.current
      );
    } catch (err) {
      session.close();
      liveSessionRef.current = null;
      setLiveActive(false);
      setLiveState('closed');
      setMicError(
        err instanceof Error && err.message
          ? err.message
          : 'No se pudo conectar la sesión de voz en vivo.'
      );
    }
  };

  const handleSubmitLiveText = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed || !liveActive || !liveSessionRef.current) return;
    setInputText('');

    commitLiveAssistantDraft();
    const sent = liveSessionRef.current.sendText(trimmed);
    if (sent) {
      setMessages((prev) => [
        ...prev,
        {
          id: `u-live-${Date.now()}`,
          role: 'user',
          text: trimmed,
          timestamp: nowTimeStr()
        }
      ]);
    }
  };

  const handleClearHistory = () => {
    stopPlayback();
    liveUserDraftRef.current = '';
    liveAssistantDraftRef.current = '';
    liveBadgesRef.current = [];
    liveLinksRef.current = [];
    liveImagesRef.current = [];
    setLiveUserDraft('');
    setLiveAssistantDraft('');
    setLivePendingBadges([]);
    setLivePendingLinks([]);
    setLivePendingImages([]);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: 'Historial reiniciado. Pulsa "En vivo" o sigue hablando cuando quieras.',
        timestamp: nowTimeStr()
      }
    ]);
  };

  const statusText = liveActive
    ? liveState === 'connecting'
      ? 'Conectando voz en tiempo real...'
      : liveState === 'speaking'
      ? 'Hablando en vivo (puedes interrumpir)'
      : liveState === 'thinking'
      ? 'Comprendiendo y ejecutando...'
      : liveMicMuted
      ? 'En vivo · Micrófono silenciado'
      : 'En vivo · Escuchando en tiempo real'
    : 'Voz En Vivo · Tiempo real';

  return (
    <>
      {/* Floating Live Voice AI Orb */}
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
              className={`group relative flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full text-white shadow-2xl border border-white/20 cursor-pointer transform-gpu ${
                liveActive
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-600/40'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/35'
              }`}
              aria-label="Abrir voz IA en vivo"
            >
              <span className="relative flex items-center justify-center w-6 h-6 rounded-full bg-white/15">
                <Phone className="w-3.5 h-3.5 text-white" />
                {(isSpeaking || liveActive) && (
                  <span className="absolute inset-0 rounded-full animate-ping bg-emerald-400/50" />
                )}
              </span>
              <span className="text-[13px] font-semibold tracking-tight whitespace-nowrap">
                {liveActive ? 'En Vivo' : 'Voz En Vivo'}
              </span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* Live Voice AI Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={CUPERTINO_SPRING}
            className="fixed bottom-4 right-4 z-50 w-[min(94vw,450px)] h-[min(84vh,660px)] rounded-3xl bg-[#0F1117]/95 backdrop-blur-2xl border border-white/15 shadow-2xl flex flex-col overflow-hidden transform-gpu"
          >
            {/* Header */}
            <div className="px-4 py-3.5 border-b border-white/[0.08] bg-white/[0.02] flex items-center justify-between gap-2">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-2xl flex items-center justify-center border shrink-0 transition-colors ${
                    liveActive
                      ? liveState === 'speaking'
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : 'bg-teal-500/20 border-teal-400/50 text-teal-300'
                      : 'bg-emerald-600/20 border-emerald-500/40 text-emerald-300'
                  }`}
                >
                  {liveActive ? (
                    <Phone className="w-4 h-4 animate-pulse" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[14.5px] font-bold text-white truncate">
                      Boost6 Voz En Vivo
                    </h2>
                    {liveActive && (
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-[9.5px] font-mono font-bold text-emerald-300 uppercase">
                        Live
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate">{statusText}</p>
                </div>
              </div>

              <div className="flex items-center gap-1.5 shrink-0">
                <select
                  aria-label="Voz del asistente"
                  value={voiceName}
                  disabled={liveActive}
                  onChange={(e) => setVoiceName(e.target.value as AssistantVoiceName)}
                  className="px-2 py-1 rounded-lg bg-zinc-900 border border-white/10 text-[11px] font-medium text-zinc-200 focus:outline-none focus:border-blue-500 cursor-pointer disabled:opacity-50"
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
                    const nextMuted = !voiceMuted;
                    if (nextMuted) stopPlayback();
                    liveSessionRef.current?.setSpeakerMuted(nextMuted);
                    setVoiceMuted(nextMuted);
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
                  onClick={() => setShowMemories((prev) => !prev)}
                  title="Ver memoria y aprendizaje de la IA"
                  className={`relative p-2 rounded-xl border transition-colors cursor-pointer ${
                    showMemories
                      ? 'bg-indigo-600/30 border-indigo-400/50 text-indigo-200'
                      : 'bg-zinc-900 hover:bg-zinc-800 border-white/10 text-zinc-300'
                  }`}
                >
                  <Brain className="w-3.5 h-3.5" />
                  {memories.length > 0 && (
                    <span className="absolute -top-1.5 -right-1.5 min-w-[16px] h-4 px-1 rounded-full bg-indigo-500 text-white text-[9.5px] font-mono font-bold flex items-center justify-center">
                      {memories.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleClearHistory}
                  title="Limpiar historial"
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

            {/* Adaptive Memory Inspector Panel */}
            <AnimatePresence>
              {showMemories && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  transition={FAST_EASE}
                  className="border-b border-white/10 bg-[#131722] overflow-hidden shrink-0"
                >
                  <div className="p-3.5 max-h-[260px] flex flex-col gap-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <h3 className="text-[12.5px] font-bold text-white flex items-center gap-1.5">
                          <Brain className="w-3.5 h-3.5 text-indigo-400 shrink-0" />
                          <span>Memoria y aprendizaje ({memories.length})</span>
                        </h3>
                        <p className="text-[10.5px] text-zinc-400 truncate">
                          Datos, hábitos y correcciones aprendidos en tiempo real.
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        {memories.length > 0 && (
                          <button
                            type="button"
                            onClick={() => void handleDeleteMemory('all')}
                            className="px-2 py-1 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/30 text-[10.5px] font-semibold text-rose-300 cursor-pointer transition-colors"
                          >
                            Borrar todo
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setShowMemories(false)}
                          className="px-2 py-1 rounded-lg bg-zinc-800 hover:bg-zinc-700 text-[10.5px] font-medium text-zinc-300 cursor-pointer"
                        >
                          Cerrar
                        </button>
                      </div>
                    </div>

                    {memories.length === 0 ? (
                      <div className="px-3 py-4 rounded-xl bg-black/30 border border-white/[0.06] text-[11.5px] text-zinc-400 text-center">
                        Aún no hay recuerdos guardados. Habla en vivo sobre tu nombre, tus apps o cómo prefieres que responda y lo aprenderé automáticamente.
                      </div>
                    ) : (
                      <div className="overflow-y-auto space-y-1.5 pr-1">
                        {memories.map((item) => {
                          const meta = MEMORY_CATEGORY_META[item.category] ?? MEMORY_CATEGORY_META.fact;
                          return (
                            <div
                              key={item.id}
                              className="flex items-start justify-between gap-2 p-2.5 rounded-xl bg-black/35 border border-white/[0.07]"
                            >
                              <div className="min-w-0 flex-1 space-y-1">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <span
                                    className={`px-1.5 py-0.5 rounded-md border text-[9.5px] font-semibold uppercase ${meta.badgeClass}`}
                                  >
                                    {meta.label}
                                  </span>
                                  {item.reinforcements > 1 && (
                                    <span className="px-1.5 py-0.5 rounded-md bg-white/10 text-[9.5px] font-mono text-zinc-300">
                                      x{item.reinforcements}
                                    </span>
                                  )}
                                  <span className="text-[10px] font-mono text-zinc-500 truncate">
                                    {item.key}
                                  </span>
                                </div>
                                <p className="text-[12px] text-zinc-100 leading-snug break-words">
                                  {item.content}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => void handleDeleteMemory(item.id)}
                                title="Olvidar este dato"
                                className="p-1.5 rounded-lg text-zinc-500 hover:text-rose-300 hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0"
                              >
                                <Trash2 className="w-3 h-3" />
                              </button>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Live Transcript Feed */}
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

                    {msg.images &&
                      msg.images.some((img) => !failedImageUrls[img.url]) && (
                        <div
                          className={`mt-2.5 grid gap-2 ${
                            msg.images.filter((img) => !failedImageUrls[img.url]).length === 1
                              ? 'grid-cols-1'
                              : 'grid-cols-2'
                          }`}
                        >
                          {msg.images
                            .filter((img) => !failedImageUrls[img.url])
                            .map((img) => (
                              <button
                                key={img.id || img.url}
                                type="button"
                                onClick={() => setPreviewImage(img)}
                                className="group relative overflow-hidden rounded-xl border border-white/15 bg-black/45 aspect-[4/3] w-full text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                              >
                                <img
                                  src={img.thumbnailUrl || img.url}
                                  alt={img.title}
                                  loading="lazy"
                                  referrerPolicy="no-referrer"
                                  onError={() =>
                                    setFailedImageUrls((prev) => ({
                                      ...prev,
                                      [img.url]: true
                                    }))
                                  }
                                  className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                                />
                                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 py-1.5">
                                  <p className="text-[10.5px] font-medium text-white line-clamp-1">
                                    {img.title}
                                  </p>
                                  {img.provider && (
                                    <span className="text-[9px] font-mono text-zinc-300 uppercase">
                                      {img.provider}
                                    </span>
                                  )}
                                </div>
                              </button>
                            ))}
                        </div>
                      )}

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

              {/* Real-time streaming user draft */}
              {liveUserDraft && (
                <div className="flex flex-col items-end">
                  <div className="max-w-[88%] rounded-2xl rounded-br-md px-3.5 py-2.5 text-[13px] leading-relaxed bg-blue-600/80 border border-blue-400/40 text-white">
                    <p>{liveUserDraft}</p>
                  </div>
                </div>
              )}

              {/* Real-time streaming assistant draft */}
              {(liveAssistantDraft ||
                livePendingBadges.length > 0 ||
                livePendingLinks.length > 0 ||
                livePendingImages.length > 0) && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[88%] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[13px] leading-relaxed bg-[#171A22] border border-emerald-500/35 text-zinc-100">
                    {liveAssistantDraft && <p>{liveAssistantDraft}</p>}
                    {livePendingImages.some((img) => !failedImageUrls[img.url]) && (
                      <div
                        className={`mt-2.5 grid gap-2 ${
                          livePendingImages.filter((img) => !failedImageUrls[img.url]).length === 1
                            ? 'grid-cols-1'
                            : 'grid-cols-2'
                        }`}
                      >
                        {livePendingImages
                          .filter((img) => !failedImageUrls[img.url])
                          .map((img) => (
                            <button
                              key={img.id || img.url}
                              type="button"
                              onClick={() => setPreviewImage(img)}
                              className="group relative overflow-hidden rounded-xl border border-white/15 bg-black/45 aspect-[4/3] w-full text-left cursor-pointer focus:outline-none focus:ring-2 focus:ring-blue-500"
                            >
                              <img
                                src={img.thumbnailUrl || img.url}
                                alt={img.title}
                                loading="lazy"
                                referrerPolicy="no-referrer"
                                onError={() =>
                                  setFailedImageUrls((prev) => ({
                                    ...prev,
                                    [img.url]: true
                                  }))
                                }
                                className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                              />
                              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 via-black/45 to-transparent px-2 py-1.5">
                                <p className="text-[10.5px] font-medium text-white line-clamp-1">
                                  {img.title}
                                </p>
                              </div>
                            </button>
                          ))}
                      </div>
                    )}
                    {livePendingBadges.length > 0 && (
                      <div className="mt-2 pt-2 border-t border-white/10 flex flex-wrap gap-1.5">
                        {livePendingBadges.map((act) => (
                          <span
                            key={act.id}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30"
                          >
                            <CheckCircle2 className="w-2.5 h-2.5 shrink-0" />
                            <span>{act.label}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {livePendingLinks.length > 0 && (
                      <div className="mt-2 space-y-1.5">
                        {livePendingLinks.map((link, idx) => (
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
                </div>
              )}

              {liveActive &&
                !liveUserDraft &&
                !liveAssistantDraft &&
                livePendingImages.length === 0 && (
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-[12px] text-emerald-200 flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
                  <span className="flex-1">
                    {liveState === 'connecting'
                      ? 'Abriendo canal de voz bidireccional...'
                      : liveMicMuted
                      ? 'Micrófono pausado. Actívalo o escribe dentro de la llamada.'
                      : 'Conversación en vivo lista. Háblame naturalmente en cualquier momento.'}
                  </span>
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

            {/* Pure Live Control Bar */}
            <div className="p-3 border-t border-white/[0.08] bg-black/45">
              {liveActive ? (
                <form onSubmit={handleSubmitLiveText} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Escribir dentro de la llamada..."
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-zinc-900 border border-white/10 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-emerald-500"
                  />

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.94 }}
                    transition={SNAPPY_SPRING}
                    disabled={!inputText.trim()}
                    aria-label="Enviar mensaje en llamada"
                    className="p-2.5 rounded-2xl bg-zinc-800 hover:bg-blue-600 text-zinc-200 hover:text-white border border-white/10 disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                  >
                    <Send className="w-4 h-4" />
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SNAPPY_SPRING}
                    onClick={() => {
                      const next = !liveMicMuted;
                      setLiveMicMuted(next);
                      liveSessionRef.current?.setMicMuted(next);
                    }}
                    aria-label={liveMicMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
                    title={liveMicMuted ? 'Activar micrófono' : 'Silenciar micrófono'}
                    className={`p-2.5 rounded-2xl border transition-colors cursor-pointer shrink-0 ${
                      liveMicMuted
                        ? 'bg-amber-500/25 border-amber-400/50 text-amber-200'
                        : 'bg-zinc-800 hover:bg-zinc-700 border-white/10 text-zinc-100'
                    }`}
                  >
                    {liveMicMuted ? (
                      <MicOff className="w-4 h-4" />
                    ) : (
                      <Mic className="w-4 h-4 text-emerald-400" />
                    )}
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SNAPPY_SPRING}
                    onClick={stopLiveConversation}
                    aria-label="Terminar conversación en vivo"
                    className="px-3.5 py-2.5 rounded-2xl font-semibold text-[12px] flex items-center gap-1.5 bg-rose-600 hover:bg-rose-500 text-white shadow-lg shadow-rose-600/30 transition-colors cursor-pointer shrink-0"
                  >
                    <PhoneOff className="w-3.5 h-3.5" />
                    <span>Colgar</span>
                  </motion.button>
                </form>
              ) : (
                <motion.button
                  type="button"
                  whileTap={{ scale: 0.97 }}
                  transition={SNAPPY_SPRING}
                  onClick={startLiveConversation}
                  aria-label="Iniciar conversación en vivo"
                  className="w-full py-3 rounded-2xl font-semibold text-[13.5px] flex items-center justify-center gap-2 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/25 transition-colors cursor-pointer"
                >
                  <Phone className="w-4 h-4" />
                  <span>Iniciar En vivo</span>
                </motion.button>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Image Preview Lightbox */}
      <AnimatePresence>
        {previewImage && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setPreviewImage(null)}
            className="fixed inset-0 z-[70] bg-black/85 backdrop-blur-md flex items-center justify-center p-4"
          >
            <motion.div
              initial={{ scale: 0.94, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.94, opacity: 0 }}
              transition={FAST_EASE}
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-2xl w-full rounded-3xl bg-[#11151E] border border-white/15 p-3.5 shadow-2xl flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-white truncate">
                    {previewImage.title}
                  </p>
                  {previewImage.provider && (
                    <p className="text-[10.5px] font-mono text-zinc-400 uppercase">
                      {previewImage.provider}
                    </p>
                  )}
                </div>
                <div className="flex items-center gap-2 shrink-0">
                  <a
                    href={previewImage.sourceUrl || previewImage.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-500 text-[12px] font-semibold text-white transition-colors"
                  >
                    <span>Abrir original</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                  <button
                    type="button"
                    onClick={() => setPreviewImage(null)}
                    aria-label="Cerrar imagen"
                    className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              <div className="relative rounded-2xl overflow-hidden bg-black/60 border border-white/10 flex items-center justify-center max-h-[72vh]">
                <img
                  src={previewImage.url}
                  alt={previewImage.title}
                  referrerPolicy="no-referrer"
                  className="max-h-[70vh] w-auto max-w-full object-contain"
                />
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
};
