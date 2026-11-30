import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import {
  DefaultCommercialBrainzSettings,
  type CommercialBrainzSettings,
} from '@tunarr/types';

function normalize(s: any): CommercialBrainzSettings {
  const base: any = { ...DefaultCommercialBrainzSettings, ...(s ?? {}) };
  base.baseUrl = (base.baseUrl || 'https://commercialbrainz.org').trim().replace(/\/+$/, '');
  base.maxSyncResults = Math.min(500, Math.max(1, Math.floor(base.maxSyncResults || 500)));
  base.apiToken = base.apiToken ?? '';
  return base;
}

export const commercialBrainzApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get('/commercialbrainz', { schema: { tags: ['CommercialBrainz'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings();
    return res.send({ settings: normalize(sys.commercialBrainz) });
  });

  fastify.put(
    '/commercialbrainz',
    {
      schema: {
        tags: ['CommercialBrainz'],
        body: z.object({
          enabled: z.boolean().optional(),
          baseUrl: z.string().optional(),
          apiToken: z.string().optional(),
          maxSyncResults: z.number().optional(),
          minYear: z.number().int().nullish(),
          maxYear: z.number().int().nullish(),
          decades: z.array(z.number().int()).optional(),
          brands: z.array(z.string()).optional(),
          tags: z.array(z.string()).optional(),
          excludeTags: z.array(z.string()).optional(),
          genres: z.array(z.string()).optional(),
          networks: z.array(z.string()).optional(),
          channelNames: z.array(z.string()).optional(),
          allowSpoof: z.boolean().optional(),
          allowFake: z.boolean().optional(),
          allowReal: z.boolean().optional(),
          allowAiEnhanced: z.boolean().optional(),
          allowLateNight: z.boolean().optional(),
          allowAdultRated: z.boolean().optional(),
          allowBanned: z.boolean().optional(),
        }),
      },
    },
    async (req, res) => {
      await req.serverCtx.settings.directUpdate((file) => {
        const current = normalize(file.system.commercialBrainz);
        file.system.commercialBrainz = normalize({ ...current, ...(req.body as any) });
        return file;
      });
      const sys = req.serverCtx.settings.systemSettings();
      return res.send({ settings: normalize(sys.commercialBrainz) });
    },
  );

  fastify.get('/commercialbrainz/test', { schema: { tags: ['CommercialBrainz'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings();
    const s = normalize(sys.commercialBrainz);
    if (!s.enabled) {
      return res.send({ result: { ok: false, code: 'disabled', detail: 'CommercialBrainz is disabled.' } });
    }
    try {
      const url = `${s.baseUrl}/api/v1/browse/videos?limit=1`;
      const headers: Record<string, string> = {
        'user-agent': 'ChannelFlow/3.0.0 (https://github.com/binarygeek119/ChannelFlow)',
        accept: 'application/json',
      };
      if (s.apiToken?.trim()) {
        headers.authorization = `Bearer ${s.apiToken.trim()}`;
      }
      const r = await fetch(url, { headers, signal: AbortSignal.timeout(15000) });
      if (r.ok) {
        return res.send({ result: { ok: true, code: 'ok', detail: 'Reachable, token accepted' } });
      }
      if (r.status === 401 || r.status === 403) {
        const text = await r.text();
        return res.send({ result: { ok: false, code: 'auth_failed', detail: text } });
      }
      return res.send({ result: { ok: false, code: 'bad_url', detail: `Unexpected response (${r.status})` } });
    } catch (e) {
      return res.send({
        result: {
          ok: false,
          code: 'unreachable',
          detail: 'Could not reach the server: ' + (e instanceof Error ? e.message : String(e)),
        },
      });
    }
  });
};
