import {
  AssistantContextSnapshot,
  AssistantFunctionResponseItem,
  AssistantTurnResponse,
  AssistantVoiceName
} from '../types/voiceAssistant';

export function sanitizeExternalUrl(rawUrl: string): string | null {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
    return null;
  } catch {
    return null;
  }
}

export function buildSafeExternalUrl(actionType: string, target: string): string | null {
  const cleanTarget = target.trim();
  if (!cleanTarget) return null;

  if (actionType === 'search_web') {
    return `https://www.google.com/search?q=${encodeURIComponent(cleanTarget)}`;
  }

  if (actionType === 'open_url') {
    const withScheme =
      cleanTarget.startsWith('http://') || cleanTarget.startsWith('https://')
        ? cleanTarget
        : `https://${cleanTarget}`;
    return sanitizeExternalUrl(withScheme);
  }

  return null;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const commaIdx = result.indexOf(',');
      resolve(commaIdx >= 0 ? result.slice(commaIdx + 1) : result);
    };
    reader.onerror = () => reject(new Error('No se pudo leer el audio grabado.'));
    reader.readAsDataURL(blob);
  });
}

export async function requestAssistantTurn(payload: {
  userText?: string;
  audioBase64?: string;
  audioMimeType?: string;
  contents: unknown[];
  functionResponses?: AssistantFunctionResponseItem[];
  context: AssistantContextSnapshot;
}): Promise<AssistantTurnResponse> {
  const res = await fetch('/api/assistant/turn', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  });

  const data = (await res.json().catch(() => ({}))) as Partial<AssistantTurnResponse> & {
    error?: string;
  };

  if (!res.ok) {
    throw new Error(data.error || `Error del asistente (${res.status})`);
  }

  return {
    transcript: data.transcript ?? payload.userText ?? '',
    replyText: data.replyText ?? '',
    functionCalls: Array.isArray(data.functionCalls) ? data.functionCalls : [],
    modelContent: data.modelContent ?? null,
    contents: Array.isArray(data.contents) ? data.contents : []
  };
}

export async function requestAssistantSpeech(
  text: string,
  voiceName: AssistantVoiceName = 'Kore'
): Promise<{ audioBase64: string; mimeType: string }> {
  const res = await fetch('/api/assistant/tts', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, voiceName })
  });

  const data = (await res.json().catch(() => ({}))) as {
    audioBase64?: string;
    mimeType?: string;
    error?: string;
  };

  if (!res.ok || !data.audioBase64) {
    throw new Error(data.error || 'No se pudo sintetizar la voz.');
  }

  return {
    audioBase64: data.audioBase64,
    mimeType: data.mimeType || 'audio/wav'
  };
}

export function speakWithBrowserFallback(text: string): Promise<void> {
  return new Promise((resolve) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      resolve();
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      utterance.lang = 'es-ES';
      utterance.rate = 1.05;
      utterance.onend = () => resolve();
      utterance.onerror = () => resolve();
      window.speechSynthesis.speak(utterance);
    } catch {
      resolve();
    }
  });
}
