import { AssistantMemoryItem } from '../types/voiceAssistant';

const CLIENT_ID_KEY = 'boost6_ai_client_id';
const MEMORIES_KEY = 'boost6_ai_memories_v1';

export function getOrCreateClientId(): string {
  try {
    const existing = localStorage.getItem(CLIENT_ID_KEY);
    if (existing && /^[a-zA-Z0-9_-]{6,64}$/.test(existing)) {
      return existing;
    }
    const generated = `web_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`;
    localStorage.setItem(CLIENT_ID_KEY, generated);
    return generated;
  } catch {
    return 'default_web';
  }
}

export function loadLocalMemories(): AssistantMemoryItem[] {
  try {
    const raw = localStorage.getItem(MEMORIES_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (item): item is AssistantMemoryItem =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.key === 'string' &&
        typeof item.content === 'string'
    );
  } catch {
    return [];
  }
}

export function saveLocalMemories(memories: AssistantMemoryItem[]): void {
  try {
    localStorage.setItem(MEMORIES_KEY, JSON.stringify(memories.slice(0, 120)));
  } catch {
    // Ignore storage errors
  }
}

export function mergeMemories(
  a: AssistantMemoryItem[],
  b: AssistantMemoryItem[]
): AssistantMemoryItem[] {
  const byKey = new Map<string, AssistantMemoryItem>();
  for (const item of [...a, ...b]) {
    const normKey = (item.key || item.id).trim().toLowerCase();
    const prev = byKey.get(normKey);
    if (!prev) {
      byKey.set(normKey, item);
      continue;
    }
    const prevTs = Date.parse(prev.updatedAt) || 0;
    const curTs = Date.parse(item.updatedAt) || 0;
    const winner = curTs >= prevTs ? item : prev;
    byKey.set(normKey, {
      ...winner,
      reinforcements: Math.max(prev.reinforcements || 1, item.reinforcements || 1)
    });
  }
  return Array.from(byKey.values())
    .sort((x, y) => (Date.parse(y.updatedAt) || 0) - (Date.parse(x.updatedAt) || 0))
    .slice(0, 120);
}

export async function syncMemoriesWithServer(
  clientId: string,
  localMemories: AssistantMemoryItem[]
): Promise<AssistantMemoryItem[]> {
  try {
    const res = await fetch('/api/assistant/memories', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ clientId, memories: localMemories })
    });
    if (!res.ok) return localMemories;
    const data = (await res.json()) as { memories?: AssistantMemoryItem[] };
    if (Array.isArray(data.memories)) {
      const merged = mergeMemories(localMemories, data.memories);
      saveLocalMemories(merged);
      return merged;
    }
  } catch {
    // Offline fallback stays local
  }
  return localMemories;
}

export async function deleteMemoryRemote(
  clientId: string,
  memoryId: string
): Promise<AssistantMemoryItem[] | null> {
  try {
    const res = await fetch(
      `/api/assistant/memories/${encodeURIComponent(memoryId)}?clientId=${encodeURIComponent(clientId)}`,
      { method: 'DELETE' }
    );
    if (!res.ok) return null;
    const data = (await res.json()) as { memories?: AssistantMemoryItem[] };
    if (Array.isArray(data.memories)) {
      saveLocalMemories(data.memories);
      return data.memories;
    }
  } catch {
    // ignore
  }
  return null;
}
