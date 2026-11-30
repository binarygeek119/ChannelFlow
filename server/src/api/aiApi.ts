import { randomUUID } from 'node:crypto';
import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { DefaultAiSettings, type AiProviderSettings } from '@tunarr/types';

function normalizeProvider(p: Partial<AiProviderSettings>): AiProviderSettings {
  return {
    id: p.id?.trim() || randomUUID(),
    name: p.name ?? '',
    baseUrl: (p.baseUrl ?? 'https://api.openai.com/v1').trim().replace(/\/+$/, ''),
    apiKey: p.apiKey ?? '',
    model: p.model ?? 'gpt-4o-mini',
    visionModel: p.visionModel ?? undefined,
    ttsModel: p.ttsModel ?? undefined,
    ttsVoice: p.ttsVoice ?? undefined,
    temperature: typeof p.temperature === 'number' ? p.temperature : 0.7,
    enabled: p.enabled !== false,
    priority: Number.isFinite(p.priority) ? Math.floor(p.priority as number) : 0,
    ollama: !!p.ollama,
  };
}

async function testProvider(provider: AiProviderSettings, override?: { baseUrl?: string; apiKey?: string; model?: string }) {
  const baseUrl = (override?.baseUrl ?? provider.baseUrl).trim().replace(/\/+$/, '');
  const apiKey = override?.apiKey ?? provider.apiKey;
  const model = override?.model ?? provider.model;
  const started = Date.now();
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (apiKey && !provider.ollama) headers.authorization = `Bearer ${apiKey}`;
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model,
        messages: [{ role: 'user', content: 'Say OK' }],
        max_tokens: 5,
      }),
      signal: AbortSignal.timeout(15000),
    });
    const ms = Date.now() - started;
    if (res.ok) return { ok: true, detail: `responded in ${ms}ms` };
    return { ok: false, detail: `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

export const aiApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get('/ai', { schema: { tags: ['AI'] } }, async (req, res) => {
    const system = req.serverCtx.settings.systemSettings();
    const ai = system.ai ?? DefaultAiSettings;
    const providers = (ai.providers ?? []).map(normalizeProvider);
    const enabled = providers.filter((p) => p.enabled).sort((a, b) => a.priority - b.priority);
    return res.send({ providers, chosen: enabled[0]?.id });
  });

  fastify.post('/ai/providers', { schema: { tags: ['AI'] } }, async (req, res) => {
    const body = normalizeProvider((req.body ?? {}) as Partial<AiProviderSettings>);
    await req.serverCtx.settings.directUpdate((file) => {
      const ai = file.system.ai ?? { providers: [] };
      ai.providers = [...(ai.providers ?? []), body];
      file.system.ai = ai;
      return file;
    });
    return res.status(201).send(body);
  });

  fastify.put('/ai/providers/:id', { schema: { tags: ['AI'], params: z.object({ id: z.string() }) } }, async (req, res) => {
    const id = req.params.id;
    const body = normalizeProvider({ ...(req.body as Partial<AiProviderSettings>), id });
    let found = false;
    await req.serverCtx.settings.directUpdate((file) => {
      const ai = file.system.ai ?? { providers: [] };
      ai.providers = (ai.providers ?? []).map((p) => {
        if (p.id === id) { found = true; return body; }
        return p;
      });
      file.system.ai = ai;
      return file;
    });
    if (!found) return res.status(404).send({ error: `no provider with id ${id}` });
    return res.send(body);
  });

  fastify.delete('/ai/providers/:id', { schema: { tags: ['AI'], params: z.object({ id: z.string() }) } }, async (req, res) => {
    const id = req.params.id;
    let found = false;
    await req.serverCtx.settings.directUpdate((file) => {
      const ai = file.system.ai ?? { providers: [] };
      const before = ai.providers?.length ?? 0;
      ai.providers = (ai.providers ?? []).filter((p) => p.id !== id);
      found = ai.providers.length !== before;
      file.system.ai = ai;
      return file;
    });
    if (!found) return res.status(404).send({ error: `no provider with id ${id}` });
    return res.status(204).send();
  });

  fastify.post('/ai/providers/:id/test', { schema: { tags: ['AI'], params: z.object({ id: z.string() }) } }, async (req, res) => {
    const id = req.params.id;
    const system = req.serverCtx.settings.systemSettings();
    const provider = (system.ai?.providers ?? []).map(normalizeProvider).find((p) => p.id === id);
    if (!provider) return res.status(404).send({ error: `no provider with id ${id}` });
    const body = (req.body ?? {}) as { base_url?: string; api_key?: string; model?: string };
    const report = await testProvider(provider, { baseUrl: body.base_url, apiKey: body.api_key, model: body.model });
    return res.send(report);
  });

  fastify.post('/ai/test', { schema: { tags: ['AI'] } }, async (req, res) => {
    const provider = normalizeProvider((req.body ?? {}) as Partial<AiProviderSettings>);
    const report = await testProvider(provider);
    return res.send(report);
  });

  fastify.post('/ai/test-all', { schema: { tags: ['AI'] } }, async (req, res) => {
    const system = req.serverCtx.settings.systemSettings();
    const enabled = (system.ai?.providers ?? []).map(normalizeProvider).filter((p) => p.enabled).sort((a, b) => a.priority - b.priority);
    const attempts: Array<{ id: string; name: string; ok: boolean; detail: string }> = [];
    let ok = false;
    let chosen: string | null = null;
    for (const p of enabled) {
      const report = await testProvider(p);
      attempts.push({ id: p.id, name: p.name, ok: report.ok, detail: report.detail });
      if (report.ok && !ok) { ok = true; chosen = p.name; }
    }
    return res.send({ ok, chosen, attempts });
  });

  fastify.post('/ai/models', { schema: { tags: ['AI'] } }, async (req, res) => {
    const body = (req.body ?? {}) as { base_url?: string; api_key?: string; ollama?: boolean };
    let baseUrl = (body.base_url ?? '').trim().replace(/\/+$/, '');
    const ollama = !!body.ollama;
    if (!baseUrl) baseUrl = ollama ? 'http://localhost:11434/v1' : 'https://api.openai.com/v1';
    try {
      const headers: Record<string, string> = {};
      if (body.api_key && !ollama) headers.authorization = `Bearer ${body.api_key}`;
      const r = await fetch(`${baseUrl}/models`, { headers, signal: AbortSignal.timeout(15000) });
      if (!r.ok) return res.status(400).send({ error: `provider answered ${r.status}` });
      const data = await r.json() as any;
      const arr = Array.isArray(data?.data) ? data.data : Array.isArray(data) ? data : [];
      const models = [...new Set(arr.map((x: any) => x?.id ?? x?.name ?? x).filter((x: any) => typeof x === 'string'))].sort();
      if (models.length === 0) return res.status(400).send({ error: 'provider returned no models' });
      const voices = ['alloy', 'echo', 'fable', 'onyx', 'nova', 'shimmer', 'ash', 'ballad', 'coral', 'sage', 'verse'];
      return res.send({ ok: true, base_url: baseUrl, models, voices });
    } catch (e) {
      return res.status(400).send({ error: `could not reach the provider: ${e instanceof Error ? e.message : String(e)}` });
    }
  });
};
