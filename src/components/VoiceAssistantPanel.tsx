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
  AssistantMemoryCategory,
  AssistantMemoryItem,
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
      text: '¡Hola! Soy Boost6 Voice AI. Activa "En vivo" para conversar en tiempo real sin pausas en cualquier idioma, o escríbeme lo que necesites.',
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

  const geminiHistoryRef = useRef<unknown[]>([]);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const speechRecRef = useRef<{ stop?: () => void; abort?: () => void } | null>(null);
  const liveCaptionRef = useRef('');
  const currentAudioRef = useRef<HTMLAudioElement | null>(null);
  const feedEndRef = useRef<HTMLDivElement | null>(null);

  const liveSessionRef = useRef<LiveVoiceSession | null>(null);
  const liveUserDraftRef = useRef('');
  const liveAssistantDraftRef = useRef('');
  const liveBadgesRef = useRef<VoiceActionBadge[]>([]);
  const liveLinksRef = useRef<VoiceExternalLink[]>([]);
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
  }, [messages, isProcessing, liveCaption, liveUserDraft, liveAssistantDraft, livePendingBadges]);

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
    if (!txt && badges.length === 0 && links.length === 0) return;

    liveAssistantDraftRef.current = '';
    liveBadgesRef.current = [];
    liveLinksRef.current = [];
    setLiveAssistantDraft('');
    setLivePendingBadges([]);
    setLivePendingLinks([]);

    setMessages((prev) => [
      ...prev,
      {
        id: `la-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        role: 'assistant',
        text: txt || 'Acción ejecutada en tiempo real.',
        timestamp: nowTimeStr(),
        actions: badges.length > 0 ? badges : undefined,
        externalLinks: links.length > 0 ? links : undefined
      }
    ]);
  }, []);

  const stopPlayback = useCallback(() => {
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
    liveSessionRef.current?.stopOutputPlayback();
    setIsSpeaking(false);
  }, []);

  const cleanupRecording = useCallback(() => {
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
      stopPlayback();
      cleanupRecording();
    };
  }, [cleanupRecording, stopLiveConversation, stopPlayback]);

  const startLiveConversation = async () => {
    if (liveActive || isProcessing) return;
    if (isRecording) stopVoiceRecording();
    stopPlayback();
    setMicError(null);

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
      setMicError('Tu navegador no permite micrófono en tiempo real. Usa el campo de texto abajo.');
      return;
    }

    const session = new LiveVoiceSession({
      onStateChange: (nextState) => {
        setLiveState(nextState);
        setIsSpeaking(nextState === 'speaking');
      },
      onInputTranscript: (delta) => {
        // If AI had an active draft before user started speaking again, commit AI turn first
        if (liveAssistantDraftRef.current.trim() || liveBadgesRef.current.length > 0) {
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
    } catch {
      session.close();
      liveSessionRef.current = null;
      setLiveActive(false);
      setLiveState('closed');
      setMicError('Permiso de micrófono requerido para conversar en tiempo real.');
    }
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
        clientId: clientIdRef.current,
        memories: memoriesRef.current,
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

      const consumeMemoryState = (t: typeof turn) => {
        if (Array.isArray(t.memories)) {
          applyServerMemories(t.memories);
        }
        if (Array.isArray(t.memoryUpdates)) {
          for (const upd of t.memoryUpdates) {
            collectedBadges.push({
              id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              label: upd.label,
              status: upd.action === 'forgotten' ? 'warning' : 'ok',
              scope: 'in-app'
            });
          }
        }
      };

      consumeMemoryState(turn);

      let safetyLoop = 0;

      while (turn.functionCalls.length > 0 && safetyLoop < 4) {
        safetyLoop += 1;
        const functionResponses: AssistantFunctionResponseItem[] = [
          ...(turn.preResolvedToolResponses ?? [])
        ];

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
          clientId: clientIdRef.current,
          memories: memoriesRef.current,
          contents: geminiHistoryRef.current,
          functionResponses,
          context: getContextSnapshot()
        });
        geminiHistoryRef.current = turn.contents;
        consumeMemoryState(turn);
      }

      if (turn.groundingLinks && turn.groundingLinks.length > 0) {
        for (const gLink of turn.groundingLinks) {
          if (!collectedLinks.some((l) => l.url === gLink.url)) {
            collectedLinks.push(gLink);
          }
        }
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
    if (isProcessing || isRecording || liveActive) return;
    setMicError(null);
    stopPlayback();
    setLiveCaption('');
    liveCaptionRef.current = '';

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
        rec.lang =
          typeof navigator !== 'undefined' && navigator.language
            ? navigator.language
            : 'es-ES';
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
          // MediaRecorder fallback remains active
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

    if (liveActive && liveSessionRef.current) {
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
        return;
      }
    }

    void runAssistantConversation({ userText: trimmed });
  };

  const handleClearHistory = () => {
    stopPlayback();
    geminiHistoryRef.current = [];
    liveUserDraftRef.current = '';
    liveAssistantDraftRef.current = '';
    liveBadgesRef.current = [];
    liveLinksRef.current = [];
    setLiveUserDraft('');
    setLiveAssistantDraft('');
    setLivePendingBadges([]);
    setLivePendingLinks([]);
    setMessages([
      {
        id: `welcome-${Date.now()}`,
        role: 'assistant',
        text: 'Conversación reiniciada. ¿Qué quieres hacer o sobre qué conversamos?',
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
    : isRecording
    ? 'Escuchando en cualquier idioma...'
    : isProcessing
    ? 'Analizando y ejecutando...'
    : isSpeaking
    ? 'Hablando respuesta...'
    : 'Tiempo real · Cualquier idioma y tarea';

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
              className={`group relative flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full text-white shadow-2xl border border-white/20 cursor-pointer transform-gpu ${
                liveActive
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-600/40'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/35'
              }`}
              aria-label="Abrir asistente de voz IA"
            >
              <span className="relative flex items-center justify-center w-6 h-6 rounded-full bg-white/15">
                <Mic className="w-3.5 h-3.5 text-white" />
                {(isSpeaking || liveActive) && (
                  <span className="absolute inset-0 rounded-full animate-ping bg-emerald-400/50" />
                )}
              </span>
              <span className="text-[13px] font-semibold tracking-tight whitespace-nowrap">
                {liveActive ? 'En Vivo' : 'Voz IA'}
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
                      : isRecording
                      ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                      : isSpeaking
                      ? 'bg-emerald-500/20 border-emerald-500/40 text-emerald-300'
                      : 'bg-blue-600/20 border-blue-500/40 text-blue-300'
                  }`}
                >
                  {liveActive ? (
                    <Phone className="w-4 h-4 animate-pulse" />
                  ) : isRecording ? (
                    <Mic className="w-4 h-4 animate-pulse" />
                  ) : isSpeaking ? (
                    <Volume2 className="w-4 h-4 animate-pulse" />
                  ) : (
                    <Sparkles className="w-4 h-4" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="text-[14.5px] font-bold text-white truncate">
                      Boost6 Voice AI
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
                        Aún no hay recuerdos guardados. Cuéntame tu nombre, qué apps usas más o cómo prefieres que responda y lo aprenderé automáticamente.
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
              {(liveAssistantDraft || livePendingBadges.length > 0 || livePendingLinks.length > 0) && (
                <div className="flex flex-col items-start">
                  <div className="max-w-[88%] rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[13px] leading-relaxed bg-[#171A22] border border-emerald-500/35 text-zinc-100">
                    {liveAssistantDraft && <p>{liveAssistantDraft}</p>}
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

              {liveActive && !liveUserDraft && !liveAssistantDraft && (
                <div className="p-3 rounded-2xl bg-emerald-500/10 border border-emerald-500/30 text-[12px] text-emerald-200 flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-emerald-400 animate-ping shrink-0" />
                  <span className="flex-1">
                    {liveState === 'connecting'
                      ? 'Abriendo canal de voz bidireccional...'
                      : liveMicMuted
                      ? 'Micrófono pausado. Actívalo o escribe para continuar.'
                      : 'Conversación en vivo lista. Háblame naturalmente en cualquier momento.'}
                  </span>
                </div>
              )}

              {isRecording && (
                <div className="p-3 rounded-2xl bg-rose-500/10 border border-rose-500/30 text-[12.5px] text-rose-200 flex items-center gap-2.5">
                  <span className="w-2.5 h-2.5 rounded-full bg-rose-500 animate-ping shrink-0" />
                  <span className="flex-1">
                    {liveCaption ? `"${liveCaption}"` : 'Habla ahora... pulsa Enviar al terminar.'}
                  </span>
                </div>
              )}

              {isProcessing && (
                <div className="p-3 rounded-2xl bg-blue-600/10 border border-blue-500/25 text-[12px] text-blue-200 flex items-center gap-2">
                  <Sparkles className="w-4 h-4 animate-spin text-blue-400 shrink-0" />
                  <span>Comprendiendo y ejecutando con Boost6 Voice AI...</span>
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

            {/* Bottom Input & Real-Time Voice Bar */}
            <div className="p-3 border-t border-white/[0.08] bg-black/45 space-y-2">
              <form onSubmit={handleSubmitText} className="flex items-center gap-1.5">
                <input
                  type="text"
                  value={inputText}
                  onChange={(e) => setInputText(e.target.value)}
                  disabled={isProcessing || isRecording}
                  placeholder={
                    liveActive
                      ? 'O escribe dentro de la llamada...'
                      : 'Habla o escribe cualquier petición...'
                  }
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

                {liveActive ? (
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
                ) : (
                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.92 }}
                    transition={SNAPPY_SPRING}
                    disabled={isProcessing}
                    onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                    aria-label={isRecording ? 'Detener y enviar voz' : 'Nota de voz'}
                    title={isRecording ? 'Detener y enviar nota de voz' : 'Enviar nota de voz'}
                    className={`p-2.5 rounded-2xl border transition-colors cursor-pointer shrink-0 ${
                      isRecording
                        ? 'bg-rose-600 hover:bg-rose-500 border-rose-400 text-white'
                        : 'bg-zinc-800 hover:bg-zinc-700 border-white/10 text-zinc-200'
                    } disabled:opacity-45`}
                  >
                    {isRecording ? (
                      <Square className="w-4 h-4 fill-current" />
                    ) : (
                      <Mic className="w-4 h-4" />
                    )}
                  </motion.button>
                )}

                <motion.button
                  type="button"
                  whileTap={{ scale: 0.92 }}
                  transition={SNAPPY_SPRING}
                  disabled={isProcessing || isRecording}
                  onClick={liveActive ? stopLiveConversation : startLiveConversation}
                  aria-label={liveActive ? 'Terminar conversación en vivo' : 'Conversar en tiempo real'}
                  className={`px-3 py-2.5 rounded-2xl font-semibold text-[12px] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-lg ${
                    liveActive
                      ? 'bg-rose-600 hover:bg-rose-500 text-white shadow-rose-600/30'
                      : 'bg-emerald-600 hover:bg-emerald-500 text-white shadow-emerald-600/25'
                  } disabled:opacity-45`}
                >
                  {liveActive ? (
                    <>
                      <PhoneOff className="w-3.5 h-3.5" />
                      <span>Colgar</span>
                    </>
                  ) : (
                    <>
                      <Phone className="w-3.5 h-3.5" />
                      <span>En vivo</span>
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
