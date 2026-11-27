import { CpuProfile, PrivMode, TransportMode } from './opticboost';

export type AssistantVoiceName = 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir';

export type AssistantMemoryCategory =
  | 'identity'
  | 'preference'
  | 'habit'
  | 'device_context'
  | 'correction'
  | 'fact';

export interface AssistantMemoryItem {
  id: string;
  category: AssistantMemoryCategory;
  key: string;
  content: string;
  reinforcements: number;
  updatedAt: string;
}

export interface MemoryUpdateEvent {
  action: 'learned' | 'improved' | 'forgotten';
  label: string;
  item?: AssistantMemoryItem;
  memories: AssistantMemoryItem[];
}

export interface AssistantFunctionCall {
  id?: string;
  name: string;
  args: Record<string, unknown>;
}

export interface AssistantFunctionResponseItem {
  id?: string;
  name: string;
  response: Record<string, unknown>;
}

export interface VoiceActionBadge {
  id: string;
  label: string;
  status: 'ok' | 'info' | 'warning' | 'error';
  scope: 'in-app' | 'device' | 'external';
}

export interface VoiceExternalLink {
  label: string;
  url: string;
}

export interface VoiceImageAttachment {
  id: string;
  url: string;
  thumbnailUrl?: string;
  title: string;
  sourceUrl?: string;
  provider?: string;
}

export interface VoiceChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actions?: VoiceActionBadge[];
  externalLinks?: VoiceExternalLink[];
  images?: VoiceImageAttachment[];
  isError?: boolean;
}

export type AssistantActivityKind =
  | 'app_enter'
  | 'navigation'
  | 'setting_change'
  | 'optimization'
  | 'diagnostic'
  | 'app_rule'
  | 'permission'
  | 'command';

export interface AssistantActivityEvent {
  id: string;
  timestamp: string;
  kind: AssistantActivityKind;
  screen: string;
  summary: string;
  detail?: string;
}

export interface AssistantBubbleInsight {
  id: string;
  kind: AssistantActivityKind;
  screenLabel: string;
  title: string;
  summary: string;
  actionLabel: string;
  prompt: string;
}

export interface AssistantContextSnapshot {
  activeTab: string;
  activeTabLabel: string;
  isPhoneFrame: boolean;
  sessionEnteredAt: string;
  isReturningVisit: boolean;
  visitCount: number;
  privMode: PrivMode;
  transport: TransportMode;
  device: {
    brand: string;
    model: string;
    soc: string;
    android: string;
  } | null;
  metrics: {
    availMb: number;
    totalMb: number;
    tempC: number;
    governor: string;
    touchHz: number;
    netLatencyMs: number;
    zramUsedMb: number;
  };
  profile: CpuProfile;
  netBoost: boolean;
  touchBoost: boolean;
  serviceOn: boolean;
  guardianConfig: {
    autoFixFaults: boolean;
    autoRamGuard: boolean;
    autoThermalGuard: boolean;
    notifyOptimizations: boolean;
  };
  guardianStats: {
    fixesCount: number;
    ramFreedTotalMb: number;
    thermalDropsCount: number;
    lastAction: string;
  };
  healthScore: number;
  pendingFaultsCount: number;
  lastChangedSetting: string | null;
  recentActivity: AssistantActivityEvent[];
  targetApps: Array<{
    label: string;
    packageName: string;
    mode: 'boost' | 'eco';
    enabled: boolean;
  }>;
}

export interface AssistantTurnResponse {
  transcript?: string;
  replyText: string;
  functionCalls: AssistantFunctionCall[];
  preResolvedToolResponses?: AssistantFunctionResponseItem[];
  memoryUpdates?: MemoryUpdateEvent[];
  memories?: AssistantMemoryItem[];
  groundingLinks?: VoiceExternalLink[];
  images?: VoiceImageAttachment[];
  modelContent: unknown;
  contents: unknown[];
}
