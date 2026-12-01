import type { AiProviderSettings } from '@tunarr/types';
import { DefaultAiSettings } from '@tunarr/types';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';

export function getEnabledAiProviders(settingsDB: ISettingsDB): AiProviderSettings[] {
  const sys = settingsDB.systemSettings() as any;
  const ai = { ...DefaultAiSettings, ...(sys.ai ?? {}) };
  return (ai.providers ?? [])
    .filter((p: AiProviderSettings) => p.enabled)
    .sort((a: AiProviderSettings, b: AiProviderSettings) => (a.priority ?? 0) - (b.priority ?? 0));
}

export async function aiChat(settingsDB: ISettingsDB, messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>, opts?: { maxTokens?: number; temperature?: number }): Promise<string | null> {
  const providers = getEnabledAiProviders(settingsDB);
  for (const p of providers) {
    try {
      const baseUrl = (p.baseUrl ?? '').trim().replace(/\/+$/, '');
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (p.apiKey && !p.ollama) headers.authorization = `Bearer ${p.apiKey}`;
      const res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        body: JSON.stringify({
          model: p.model,
          messages,
          max_tokens: opts?.maxTokens ?? 700,
          temperature: opts?.temperature ?? p.temperature ?? 0.7,
        }),
        signal: AbortSignal.timeout(30000),
      });
      if (!res.ok) continue;
      const data = await res.json() as any;
      const text = data?.choices?.[0]?.message?.content;
      if (typeof text === 'string' && text.trim()) return text.trim();
    } catch {
      // try next provider
    }
  }
  return null;
}
