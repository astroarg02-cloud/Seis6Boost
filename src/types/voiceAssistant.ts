import { CpuProfile, PrivMode, TransportMode } from './opticboost';

export type AssistantVoiceName = 'Kore' | 'Puck' | 'Zephyr' | 'Charon' | 'Fenrir';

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

export interface VoiceChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: string;
  actions?: VoiceActionBadge[];
  externalLinks?: VoiceExternalLink[];
  isError?: boolean;
}

export interface AssistantContextSnapshot {
  activeTab: string;
  isPhoneFrame: boolean;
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
  healthScore: number;
  pendingFaultsCount: number;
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
  groundingLinks?: VoiceExternalLink[];
  modelContent: unknown;
  contents: unknown[];
}
