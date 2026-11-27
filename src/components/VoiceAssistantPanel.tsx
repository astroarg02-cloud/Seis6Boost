import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import {
  Activity,
  Brain,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Loader2,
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
  AssistantBubbleInsight,
  AssistantContextSnapshot,
  AssistantFunctionCall,
  AssistantFunctionResponseItem,
  AssistantMemoryCategory,
  AssistantMemoryItem,
  AssistantTurnResponse,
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
import {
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
  contextSnapshot?: AssistantContextSnapshot;
  getContextSnapshot: () => AssistantContextSnapshot;
  executeFunctionCall: (call: AssistantFunctionCall) => Promise<ExecutedToolResult>;
  bubbleInsight?: AssistantBubbleInsight | null;
  onDismissBubbleInsight?: () => void;
  pendingAutoPrompt?: string | null;
  onConsumePendingAutoPrompt?: () => void;
  onRequestAnalysisFromBubble?: (prompt: string) => void;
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

function renderInlineSegments(text: string): React.ReactNode[] {
  const parts = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith('**') && part.endsWith('**') && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-white">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith('`') && part.endsWith('`') && part.length > 2) {
      return (
        <code
          key={idx}
          className="px-1.5 py-0.5 rounded bg-black/50 border border-white/10 font-mono text-[11.5px] text-cyan-200"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <React.Fragment key={idx}>{part}</React.Fragment>;
  });
}

const StructuredMessageBody: React.FC<{ text: string }> = ({ text }) => {
  const lines = text.split(/\r?\n/);
  const blocks: Array<
    | { type: 'paragraph'; lines: string[] }
    | { type: 'list'; ordered: boolean; items: string[] }
  > = [];

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (!trimmed) {
      continue;
    }
    const bulletMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    const orderedMatch = trimmed.match(/^\d+[.)]\s+(.+)$/);

    if (bulletMatch) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'list' && !last.ordered) {
        last.items.push(bulletMatch[1]);
      } else {
        blocks.push({ type: 'list', ordered: false, items: [bulletMatch[1]] });
      }
      continue;
    }

    if (orderedMatch) {
      const last = blocks[blocks.length - 1];
      if (last && last.type === 'list' && last.ordered) {
        last.items.push(orderedMatch[1]);
      } else {
        blocks.push({ type: 'list', ordered: true, items: [orderedMatch[1]] });
      }
      continue;
    }

    const last = blocks[blocks.length - 1];
    if (last && last.type === 'paragraph' && !trimmed.startsWith('**')) {
      last.lines.push(trimmed);
    } else {
      blocks.push({ type: 'paragraph', lines: [trimmed] });
    }
  }

  if (blocks.length === 0) {
    return <p>{text}</p>;
  }

  return (
    <div className="space-y-2">
      {blocks.map((block, bIdx) => {
        if (block.type === 'list') {
          const Tag = block.ordered ? 'ol' : 'ul';
          return (
            <Tag
              key={bIdx}
              className={`space-y-1 pl-4 ${
                block.ordered ? 'list-decimal' : 'list-disc'
              } marker:text-blue-400`}
            >
              {block.items.map((item, iIdx) => (
                <li key={iIdx} className="leading-relaxed text-zinc-100">
                  {renderInlineSegments(item)}
                </li>
              ))}
            </Tag>
          );
        }

        return (
          <p key={bIdx} className="leading-relaxed">
            {block.lines.map((line, lIdx) => (
              <React.Fragment key={lIdx}>
                {lIdx > 0 && <br />}
                {renderInlineSegments(line)}
              </React.Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
};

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
  contextSnapshot,
  getContextSnapshot,
  executeFunctionCall,
  bubbleInsight,
  onDismissBubbleInsight,
  pendingAutoPrompt,
  onConsumePendingAutoPrompt,
  onRequestAnalysisFromBubble
}) => {
  const [messages, setMessages] = useState<VoiceChatMessage[]>([
    {
      id: 'welcome',
      role: 'assistant',
      text: '¡Hola! Soy Boost6 Asistente IA. Detecto en tiempo real en qué pantalla estás y qué ajustes realizas para darte **análisis profundos y fáciles de entender**, o conversar contigo **En vivo**.',
      timestamp: nowTimeStr()
    }
  ]);
  const [inputText, setInputText] = useState('');
  const [deepMode, setDeepMode] = useState(true);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [showActivityFeed, setShowActivityFeed] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [speakingMessageId, setSpeakingMessageId] = useState<string | null>(null);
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
  const textContentsRef = useRef<unknown[]>([]);
  const ttsAudioRef = useRef<HTMLAudioElement | null>(null);
  const analysisLockRef = useRef(false);
  const liveUserDraftRef = useRef('');
  const liveAssistantDraftRef = useRef('');
  const liveBadgesRef = useRef<VoiceActionBadge[]>([]);
  const liveLinksRef = useRef<VoiceExternalLink[]>([]);
  const liveImagesRef = useRef<VoiceImageAttachment[]>([]);
  const executeFnRef = useRef(executeFunctionCall);
  executeFnRef.current = executeFunctionCall;
  const getContextRef = useRef(getContextSnapshot);
  getContextRef.current = getContextSnapshot;

  const liveContext = contextSnapshot ?? getContextSnapshot();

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
  }, [
    messages,
    isAnalyzing,
    liveUserDraft,
    liveAssistantDraft,
    livePendingBadges,
    livePendingImages
  ]);

  const stopTtsAudio = useCallback(() => {
    if (ttsAudioRef.current) {
      try {
        ttsAudioRef.current.pause();
        ttsAudioRef.current.src = '';
      } catch {
        // ignore
      }
      ttsAudioRef.current = null;
    }
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // ignore
      }
    }
    setSpeakingMessageId(null);
  }, []);

  const handleSpeakMessage = async (msgId: string, text: string) => {
    if (speakingMessageId === msgId) {
      stopTtsAudio();
      return;
    }
    stopTtsAudio();
    const cleanText = text.replace(/\*\*/g, '').replace(/`/g, '').trim();
    if (!cleanText) return;
    setSpeakingMessageId(msgId);
    try {
      const { audioBase64, mimeType } = await requestAssistantSpeech(cleanText, voiceName);
      const audio = new Audio(`data:${mimeType};base64,${audioBase64}`);
      ttsAudioRef.current = audio;
      audio.onended = () => {
        if (ttsAudioRef.current === audio) {
          ttsAudioRef.current = null;
          setSpeakingMessageId(null);
        }
      };
      audio.onerror = () => {
        if (ttsAudioRef.current === audio) {
          ttsAudioRef.current = null;
          setSpeakingMessageId(null);
        }
      };
      await audio.play();
    } catch {
      await speakWithBrowserFallback(cleanText);
      setSpeakingMessageId(null);
    }
  };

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
        text:
          txt ||
          (images.length > 0
            ? 'Aquí tienes las imágenes encontradas:'
            : 'Acción ejecutada en tiempo real.'),
        timestamp: nowTimeStr(),
        actions: badges.length > 0 ? badges : undefined,
        externalLinks: links.length > 0 ? links : undefined,
        images: images.length > 0 ? images : undefined
      }
    ]);
  }, []);

  const stopPlayback = useCallback(() => {
    liveSessionRef.current?.stopOutputPlayback();
    stopTtsAudio();
    setIsSpeaking(false);
  }, [stopTtsAudio]);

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
      stopTtsAudio();
    };
  }, [stopLiveConversation, stopTtsAudio]);

  // Synchronize real-time app navigation & setting changes into active Live Voice session
  const liveContextSig = useMemo(() => {
    if (!contextSnapshot) return '';
    return [
      contextSnapshot.activeTab,
      contextSnapshot.lastChangedSetting ?? '',
      contextSnapshot.profile,
      contextSnapshot.netBoost ? 1 : 0,
      contextSnapshot.touchBoost ? 1 : 0,
      contextSnapshot.serviceOn ? 1 : 0,
      contextSnapshot.privMode,
      contextSnapshot.transport,
      contextSnapshot.healthScore,
      contextSnapshot.pendingFaultsCount,
      contextSnapshot.targetApps.length,
      contextSnapshot.recentActivity[0]?.id ?? ''
    ].join('|');
  }, [contextSnapshot]);

  const prevLiveSyncSigRef = useRef('');
  useEffect(() => {
    if (!liveActive || !liveSessionRef.current || !contextSnapshot) return;
    if (prevLiveSyncSigRef.current === liveContextSig) return;
    prevLiveSyncSigRef.current = liveContextSig;
    const reason =
      contextSnapshot.lastChangedSetting ||
      contextSnapshot.recentActivity[0]?.summary ||
      `Navegó a ${contextSnapshot.activeTabLabel}`;
    liveSessionRef.current.sendContextUpdate(contextSnapshot, reason);
  }, [contextSnapshot, liveActive, liveContextSig]);

  // Send text query or deep contextual analysis via /api/assistant/turn
  const runDeepAnalysisTurn = useCallback(
    async (rawPrompt: string, useDeepAnalysis: boolean) => {
      const prompt = rawPrompt.trim();
      if (!prompt || analysisLockRef.current) return;

      analysisLockRef.current = true;
      setIsAnalyzing(true);
      setMicError(null);

      setMessages((prev) => [
        ...prev,
        {
          id: `u-txt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          role: 'user',
          text: prompt,
          timestamp: nowTimeStr()
        }
      ]);

      try {
        const snapshot = getContextRef.current();
        let turnResp: AssistantTurnResponse = await requestAssistantTurn({
          clientId: clientIdRef.current,
          memories: memoriesRef.current,
          userText: prompt,
          deepAnalysis: useDeepAnalysis,
          contents: textContentsRef.current,
          context: snapshot
        });

        if (Array.isArray(turnResp.memories)) {
          applyServerMemories(turnResp.memories);
        }

        const collectedBadges: VoiceActionBadge[] = [];
        const collectedLinks: VoiceExternalLink[] = [...(turnResp.groundingLinks ?? [])];
        const collectedImages: VoiceImageAttachment[] = [...(turnResp.images ?? [])];

        if (turnResp.memoryUpdates) {
          for (const upd of turnResp.memoryUpdates) {
            collectedBadges.push({
              id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
              label: upd.label,
              status: upd.action === 'forgotten' ? 'warning' : 'ok',
              scope: 'in-app'
            });
          }
        }

        // Execute any client-side tools returned by the model and complete the turn (max 2 tool rounds)
        for (let round = 0; round < 2 && turnResp.functionCalls.length > 0; round += 1) {
          const clientResponses: AssistantFunctionResponseItem[] = [];
          for (const fc of turnResp.functionCalls) {
            try {
              const execRes = await executeFnRef.current(fc);
              if (execRes.badges) collectedBadges.push(...execRes.badges);
              if (execRes.externalLinks) {
                for (const l of execRes.externalLinks) {
                  if (!collectedLinks.some((x) => x.url === l.url)) {
                    collectedLinks.push(l);
                  }
                }
              }
              clientResponses.push({
                id: fc.id,
                name: fc.name,
                response: execRes.response
              });
            } catch (err) {
              clientResponses.push({
                id: fc.id,
                name: fc.name,
                response: {
                  ok: false,
                  error: err instanceof Error ? err.message : 'Error ejecutando acción'
                }
              });
            }
          }

          const allResponses = [
            ...(turnResp.preResolvedToolResponses ?? []),
            ...clientResponses
          ];

          turnResp = await requestAssistantTurn({
            clientId: clientIdRef.current,
            memories: memoriesRef.current,
            deepAnalysis: useDeepAnalysis,
            contents: turnResp.contents,
            functionResponses: allResponses,
            context: getContextRef.current()
          });

          if (Array.isArray(turnResp.memories)) {
            applyServerMemories(turnResp.memories);
          }
          if (turnResp.groundingLinks) {
            for (const l of turnResp.groundingLinks) {
              if (!collectedLinks.some((x) => x.url === l.url)) {
                collectedLinks.push(l);
              }
            }
          }
          if (turnResp.images) {
            for (const img of turnResp.images) {
              if (!collectedImages.some((x) => x.url === img.url)) {
                collectedImages.push(img);
              }
            }
          }
          if (turnResp.memoryUpdates) {
            for (const upd of turnResp.memoryUpdates) {
              collectedBadges.push({
                id: `mem-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                label: upd.label,
                status: upd.action === 'forgotten' ? 'warning' : 'ok',
                scope: 'in-app'
              });
            }
          }
        }

        const finalContents = [...turnResp.contents];
        if (turnResp.modelContent) {
          finalContents.push(turnResp.modelContent);
        }
        textContentsRef.current = finalContents.slice(-20);

        const finalReply =
          turnResp.replyText.trim() ||
          (collectedImages.length > 0
            ? 'Aquí tienes las imágenes encontradas:'
            : 'Ajustes y análisis completados.');

        setMessages((prev) => [
          ...prev,
          {
            id: `a-txt-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
            role: 'assistant',
            text: finalReply,
            timestamp: nowTimeStr(),
            actions: collectedBadges.length > 0 ? collectedBadges : undefined,
            externalLinks: collectedLinks.length > 0 ? collectedLinks : undefined,
            images: collectedImages.length > 0 ? collectedImages : undefined
          }
        ]);
      } catch (err) {
        const msg =
          err instanceof Error && err.message
            ? err.message
            : 'No se pudo completar el análisis.';
        setMessages((prev) => [
          ...prev,
          {
            id: `a-err-${Date.now()}`,
            role: 'assistant',
            text: msg,
            timestamp: nowTimeStr(),
            isError: true
          }
        ]);
      } finally {
        analysisLockRef.current = false;
        setIsAnalyzing(false);
      }
    },
    [applyServerMemories]
  );

  // Automatically execute pending prompt triggered from the proactive Bubble Insight card
  useEffect(() => {
    if (!isOpen || !pendingAutoPrompt) return;
    const promptToRun = pendingAutoPrompt;
    onConsumePendingAutoPrompt?.();
    if (liveActive && liveSessionRef.current) {
      commitLiveAssistantDraft();
      const sent = liveSessionRef.current.sendText(promptToRun);
      if (sent) {
        setMessages((prev) => [
          ...prev,
          {
            id: `u-live-auto-${Date.now()}`,
            role: 'user',
            text: promptToRun,
            timestamp: nowTimeStr()
          }
        ]);
      }
    } else {
      void runDeepAnalysisTurn(promptToRun, true);
    }
  }, [
    commitLiveAssistantDraft,
    isOpen,
    liveActive,
    onConsumePendingAutoPrompt,
    pendingAutoPrompt,
    runDeepAnalysisTurn
  ]);

  const startLiveConversation = async () => {
    if (liveActive) return;
    stopPlayback();
    setMicError(null);
    onDismissBubbleInsight?.();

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

  const handleSubmitInput = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = inputText.trim();
    if (!trimmed) return;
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
      }
      return;
    }

    void runDeepAnalysisTurn(trimmed, deepMode);
  };

  const handleClearHistory = () => {
    stopPlayback();
    textContentsRef.current = [];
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
        text: 'Historial reiniciado. Pregúntame sobre tus ajustes actuales o inicia **En vivo** cuando quieras.',
        timestamp: nowTimeStr()
      }
    ]);
  };

  const handleAnalyzeCurrentContext = () => {
    const ctx = getContextRef.current();
    const recentSummary = ctx.lastChangedSetting
      ? `Mi último ajuste fue "${ctx.lastChangedSetting}". `
      : '';
    const prompt = `${recentSummary}Estoy en "${ctx.activeTabLabel}". Analiza profundamente el estado actual de mi dispositivo, qué significan mis ajustes activos y qué mejoras comprensibles me recomiendas ahora.`;
    if (liveActive && liveSessionRef.current) {
      commitLiveAssistantDraft();
      const sent = liveSessionRef.current.sendText(prompt);
      if (sent) {
        setMessages((prev) => [
          ...prev,
          {
            id: `u-ctx-${Date.now()}`,
            role: 'user',
            text: `Analizar ${ctx.activeTabLabel} y ajustes actuales`,
            timestamp: nowTimeStr()
          }
        ]);
      }
    } else {
      void runDeepAnalysisTurn(prompt, true);
    }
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
    : isAnalyzing
    ? 'Generando análisis profundo...'
    : `${liveContext.activeTabLabel} · Salud ${liveContext.healthScore}%`;

  const bubbleContextTag =
    liveActive
      ? 'En Vivo'
      : liveContext.lastChangedSetting
      ? 'Ajuste detectado'
      : liveContext.activeTabLabel;

  return (
    <>
      {/* Global Floating AI Bubble & Proactive Context Insight Card */}
      <div className="fixed bottom-5 right-5 z-40 flex flex-col items-end gap-2.5 max-w-[calc(100vw-2rem)]">
        <AnimatePresence>
          {!isOpen && bubbleInsight && (
            <motion.div
              key={bubbleInsight.id}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 10, scale: 0.96 }}
              transition={CUPERTINO_SPRING}
              className="w-[min(calc(100vw-2rem),340px)] rounded-2xl bg-[#11151E]/95 backdrop-blur-2xl border border-white/15 shadow-2xl p-3.5 transform-gpu"
            >
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <div className="flex items-center gap-1.5 text-[11px] font-medium text-blue-300 min-w-0">
                  <Sparkles className="w-3.5 h-3.5 shrink-0 text-blue-400" />
                  <span className="truncate">{bubbleInsight.screenLabel}</span>
                  <span aria-hidden="true" className="text-zinc-500">·</span>
                  <span className="text-zinc-400 shrink-0">Detectado</span>
                </div>
                {onDismissBubbleInsight && (
                  <button
                    type="button"
                    onClick={onDismissBubbleInsight}
                    aria-label="Cerrar sugerencia del asistente"
                    className="p-1 rounded-lg text-zinc-400 hover:text-white hover:bg-white/10 transition-colors cursor-pointer shrink-0"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>

              <p className="text-[13.5px] font-bold text-white leading-snug">
                {bubbleInsight.title}
              </p>
              <p className="text-[12px] text-zinc-300 leading-relaxed mt-1 line-clamp-2">
                {bubbleInsight.summary}
              </p>

              <div className="mt-3 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    if (onRequestAnalysisFromBubble) {
                      onRequestAnalysisFromBubble(bubbleInsight.prompt);
                    } else {
                      onDismissBubbleInsight?.();
                      onSetOpen(true);
                      void runDeepAnalysisTurn(bubbleInsight.prompt, true);
                    }
                  }}
                  className="flex-1 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 text-white text-[12px] font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Sparkles className="w-3.5 h-3.5 shrink-0" />
                  <span>{bubbleInsight.actionLabel}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    onDismissBubbleInsight?.();
                    onSetOpen(true);
                    void startLiveConversation();
                  }}
                  className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 border border-white/10 text-zinc-100 text-[12px] font-semibold flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap shrink-0"
                >
                  <Phone className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                  <span>En vivo</span>
                </button>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {!isOpen && (
            <motion.button
              type="button"
              initial={{ scale: 0.85, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.85, opacity: 0 }}
              whileHover={{ scale: 1.04 }}
              whileTap={{ scale: 0.95 }}
              transition={CUPERTINO_SPRING}
              onClick={() => onSetOpen(true)}
              className={`group relative flex items-center gap-2.5 pl-3.5 pr-4 py-3 rounded-full text-white shadow-2xl border border-white/20 cursor-pointer transform-gpu ${
                liveActive
                  ? 'bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-600/40'
                  : 'bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-500 hover:to-indigo-500 shadow-blue-600/35'
              }`}
              aria-label="Abrir Asistente IA de Boost6"
            >
              <span className="relative flex items-center justify-center w-6 h-6 rounded-full bg-white/15 shrink-0">
                {liveActive ? (
                  <Phone className="w-3.5 h-3.5 text-white" />
                ) : (
                  <Sparkles className="w-3.5 h-3.5 text-white" />
                )}
                {(isSpeaking || liveActive) && (
                  <span className="absolute inset-0 rounded-full animate-ping bg-emerald-400/50" />
                )}
              </span>
              <span className="text-[13px] font-semibold tracking-tight whitespace-nowrap">
                {liveActive ? 'En Vivo' : 'Asistente IA'}
              </span>
              <span className="hidden sm:inline text-[11px] text-white/80 border-l border-white/20 pl-2 max-w-[130px] truncate">
                {bubbleContextTag}
              </span>
            </motion.button>
          )}
        </AnimatePresence>
      </div>

      {/* App-Wide AI Assistant & Deep Analysis Drawer */}
      <AnimatePresence>
        {isOpen && (
          <motion.div
            initial={{ opacity: 0, y: 24, scale: 0.96 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.96 }}
            transition={CUPERTINO_SPRING}
            className="fixed bottom-4 right-4 z-50 w-[min(94vw,460px)] h-[min(86vh,680px)] rounded-3xl bg-[#0F1117]/95 backdrop-blur-2xl border border-white/15 shadow-2xl flex flex-col overflow-hidden transform-gpu"
          >
            {/* Header */}
            <div className="px-4 py-3 border-b border-white/[0.08] bg-white/[0.02] flex items-center justify-between gap-2 shrink-0">
              <div className="flex items-center gap-2.5 min-w-0">
                <div
                  className={`w-9 h-9 rounded-2xl flex items-center justify-center border shrink-0 transition-colors ${
                    liveActive
                      ? liveState === 'speaking'
                        ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                        : 'bg-teal-500/20 border-teal-400/50 text-teal-300'
                      : 'bg-blue-600/20 border-blue-500/40 text-blue-300'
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
                      Boost6 Asistente IA
                    </h2>
                    {liveActive && (
                      <span className="px-1.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-400/40 text-[9.5px] font-mono font-bold text-emerald-300 uppercase">
                        Live
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-zinc-400 truncate tabular-nums">{statusText}</p>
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
                  <option value="Kore">Kore</option>
                  <option value="Puck">Puck</option>
                  <option value="Zephyr">Zephyr</option>
                  <option value="Charon">Charon</option>
                  <option value="Fenrir">Fenrir</option>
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

            {/* Real-Time Context & Setting Detection Bar */}
            <div className="px-3.5 py-2 border-b border-white/[0.07] bg-[#121620] shrink-0">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setShowActivityFeed((prev) => !prev)}
                  className="min-w-0 flex-1 flex items-center gap-2 text-left cursor-pointer group"
                >
                  <Activity className="w-3.5 h-3.5 text-blue-400 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 text-[11px] text-zinc-200 font-medium truncate">
                      <span className="truncate">
                        {liveContext.lastChangedSetting ||
                          liveContext.recentActivity[0]?.summary ||
                          `En ${liveContext.activeTabLabel}`}
                      </span>
                    </div>
                    <div className="text-[10px] font-mono text-zinc-400 tabular-nums truncate">
                      {liveContext.metrics.availMb} MB libres · {liveContext.metrics.tempC.toFixed(1)}°C · {liveContext.metrics.touchHz}Hz · {liveContext.recentActivity.length} eventos
                    </div>
                  </div>
                  {showActivityFeed ? (
                    <ChevronUp className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white shrink-0" />
                  ) : (
                    <ChevronDown className="w-3.5 h-3.5 text-zinc-400 group-hover:text-white shrink-0" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={isAnalyzing}
                  onClick={handleAnalyzeCurrentContext}
                  className="px-2.5 py-1.5 rounded-xl bg-blue-600/20 hover:bg-blue-600/35 border border-blue-500/35 text-[11px] font-semibold text-blue-200 transition-colors cursor-pointer whitespace-nowrap shrink-0 disabled:opacity-50"
                >
                  Analizar pantalla
                </button>
              </div>

              <AnimatePresence>
                {showActivityFeed && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: 'auto', opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    transition={FAST_EASE}
                    className="overflow-hidden"
                  >
                    <div className="mt-2 pt-2 border-t border-white/[0.06] max-h-[150px] overflow-y-auto space-y-1.5 pr-1">
                      {liveContext.recentActivity.length === 0 ? (
                        <p className="text-[11px] text-zinc-400 py-1">
                          Aún no hay cambios registrados en esta sesión.
                        </p>
                      ) : (
                        liveContext.recentActivity.slice(0, 8).map((ev) => (
                          <div
                            key={ev.id}
                            className="flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg bg-black/30 border border-white/[0.05]"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] text-zinc-200 truncate">
                                <span className="font-mono text-zinc-500 mr-1.5 tabular-nums">
                                  {ev.timestamp}
                                </span>
                                {ev.summary}
                              </p>
                              {ev.detail && (
                                <p className="text-[10px] text-zinc-400 truncate">{ev.detail}</p>
                              )}
                            </div>
                            <button
                              type="button"
                              onClick={() => {
                                setShowActivityFeed(false);
                                void runDeepAnalysisTurn(
                                  `Explícame en profundidad y de forma fácil de entender este evento que detectaste: "${ev.summary}" (${ev.screen}). ¿Qué cambió y qué me recomiendas?`,
                                  true
                                );
                              }}
                              className="px-2 py-1 rounded-md bg-white/5 hover:bg-blue-600/30 text-[10px] font-semibold text-blue-300 hover:text-white transition-colors cursor-pointer shrink-0"
                            >
                              Explicar
                            </button>
                          </div>
                        ))
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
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
                        Aún no hay recuerdos guardados. Habla o escribe sobre tu equipo, juegos o preferencias y lo aprenderé automáticamente.
                      </div>
                    ) : (
                      <div className="overflow-y-auto space-y-1.5 pr-1">
                        {memories.map((item) => {
                          const meta =
                            MEMORY_CATEGORY_META[item.category] ?? MEMORY_CATEGORY_META.fact;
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

            {/* Transcript & Deep Analysis Feed */}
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
                    className={`max-w-[90%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed ${
                      msg.role === 'user'
                        ? 'bg-blue-600 text-white rounded-br-md'
                        : msg.isError
                        ? 'bg-rose-500/15 border border-rose-500/30 text-rose-200 rounded-bl-md'
                        : 'bg-[#171A22] border border-white/[0.08] text-zinc-100 rounded-bl-md'
                    }`}
                  >
                    {msg.role === 'assistant' ? (
                      <StructuredMessageBody text={msg.text} />
                    ) : (
                      <p>{msg.text}</p>
                    )}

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

                    {msg.role === 'assistant' && !msg.isError && msg.id !== 'welcome' && (
                      <div className="mt-2 pt-1.5 border-t border-white/[0.06] flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSpeakMessage(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-[10.5px] font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer"
                        >
                          {speakingMessageId === msg.id ? (
                            <>
                              <Square className="w-2.5 h-2.5 text-rose-400" />
                              <span>Detener voz</span>
                            </>
                          ) : (
                            <>
                              <Volume2 className="w-3 h-3 text-blue-400" />
                              <span>Escuchar</span>
                            </>
                          )}
                        </button>

                        {!liveActive && !isAnalyzing && (
                          <button
                            type="button"
                            onClick={() =>
                              void runDeepAnalysisTurn(
                                'Profundiza un poco más en ese último análisis con ejemplos sencillos de qué pasa en el uso real y qué conviene hacer paso a paso.',
                                true
                              )
                            }
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/5 hover:bg-blue-600/25 text-[10.5px] font-medium text-zinc-300 hover:text-blue-200 transition-colors cursor-pointer"
                          >
                            <Sparkles className="w-2.5 h-2.5 text-blue-400" />
                            <span>Profundizar más</span>
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                  <span className="text-[10px] font-mono text-zinc-500 mt-1 px-1 tabular-nums">
                    {msg.timestamp}
                  </span>
                </motion.div>
              ))}

              {/* Deep Analysis Loading State */}
              {isAnalyzing && (
                <div className="flex flex-col items-start">
                  <div className="rounded-2xl rounded-bl-md px-3.5 py-2.5 text-[12.5px] bg-[#171A22] border border-blue-500/30 text-blue-200 flex items-center gap-2">
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-400 shrink-0" />
                    <span>Analizando tus ajustes, telemetría y actividad...</span>
                  </div>
                </div>
              )}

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
                    {liveAssistantDraft && <StructuredMessageBody text={liveAssistantDraft} />}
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

            {/* Mic / API error banner */}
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

            {/* Unified Deep Analysis & Live Voice Control Bar */}
            <div className="p-3 border-t border-white/[0.08] bg-black/45 space-y-2 shrink-0">
              {!liveActive && (
                <div className="flex items-center justify-between gap-2 px-0.5">
                  <div className="flex items-center gap-1 p-0.5 rounded-lg bg-zinc-900 border border-white/10">
                    <button
                      type="button"
                      onClick={() => setDeepMode(true)}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                        deepMode
                          ? 'bg-blue-600 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Análisis profundo
                    </button>
                    <button
                      type="button"
                      onClick={() => setDeepMode(false)}
                      className={`px-2 py-1 rounded-md text-[10.5px] font-semibold transition-colors cursor-pointer ${
                        !deepMode
                          ? 'bg-zinc-700 text-white'
                          : 'text-zinc-400 hover:text-zinc-200'
                      }`}
                    >
                      Rápido
                    </button>
                  </div>

                  <button
                    type="button"
                    disabled={isAnalyzing}
                    onClick={() =>
                      void runDeepAnalysisTurn(
                        '¿Qué opciones o ajustes detectaste que he hecho hasta ahora y qué impacto real tienen en mi equipo?',
                        true
                      )
                    }
                    className="text-[11px] font-medium text-blue-300 hover:text-blue-200 transition-colors cursor-pointer disabled:opacity-50 truncate"
                  >
                    ¿Qué ajustes detectaste?
                  </button>
                </div>
              )}

              {liveActive ? (
                <form onSubmit={handleSubmitInput} className="flex items-center gap-1.5">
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
                <form onSubmit={handleSubmitInput} className="flex items-center gap-1.5">
                  <input
                    type="text"
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    placeholder="Pregunta o pide un análisis profundo..."
                    className="flex-1 min-w-0 px-3.5 py-2.5 rounded-2xl bg-zinc-900 border border-white/10 text-[13px] text-white placeholder:text-zinc-500 focus:outline-none focus:border-blue-500"
                  />

                  <motion.button
                    type="submit"
                    whileTap={{ scale: 0.94 }}
                    transition={SNAPPY_SPRING}
                    disabled={!inputText.trim() || isAnalyzing}
                    aria-label="Enviar consulta"
                    className="p-2.5 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white disabled:opacity-40 transition-colors cursor-pointer shrink-0"
                  >
                    {isAnalyzing ? (
                      <Loader2 className="w-4 h-4 animate-spin" />
                    ) : (
                      <Send className="w-4 h-4" />
                    )}
                  </motion.button>

                  <motion.button
                    type="button"
                    whileTap={{ scale: 0.94 }}
                    transition={SNAPPY_SPRING}
                    onClick={startLiveConversation}
                    aria-label="Iniciar conversación en vivo"
                    title="Hablar en vivo con el asistente"
                    className="px-3 py-2.5 rounded-2xl font-semibold text-[12px] flex items-center gap-1.5 bg-emerald-600 hover:bg-emerald-500 text-white shadow-lg shadow-emerald-600/25 transition-colors cursor-pointer shrink-0 whitespace-nowrap"
                  >
                    <Phone className="w-3.5 h-3.5" />
                    <span>En vivo</span>
                  </motion.button>
                </form>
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
