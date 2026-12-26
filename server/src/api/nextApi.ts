import { randomUUID } from 'node:crypto';
import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { isNextEnabled, writeNextConfiguration, clearNextConfiguration } from '@/services/NextTranscodingService.js';
import { serverOptions } from '@/globals.js';

const NextSettingsBody = z.object({
  enabled: z.boolean().optional(),
  baseUrl: z.string().nullish(),
  resolverBaseUrl: z.string().nullish(),
  resolverToken: z.string().nullish(),
  nextConfigFolder: z.string().optional(),
  hlsOutputFolder: z.string().optional(),
});

export const nextSettingsApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get('/next', { schema: { tags: ['Next'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings();
    return res.send(sys.nextTranscoding);
  });

  fastify.put(
    '/next',
    { schema: { tags: ['Next'], body: NextSettingsBody } },
    async (req, res) => {
      await req.serverCtx.settings.directUpdate((file) => {
        const current = (file.system.nextTranscoding ?? {}) as any;
        file.system.nextTranscoding = { ...current, ...req.body } as any;
        if (!file.system.nextTranscoding.resolverToken?.trim()) {
          file.system.nextTranscoding.resolverToken = randomUUID().replace(/-/g, '');
        }
        return file;
      });

      const sys = req.serverCtx.settings.systemSettings();
      const next = sys.nextTranscoding;
      if (isNextEnabled(next)) {
        await writeNextConfiguration({
          settingsDb: req.serverCtx.settings,
          channelDb: req.serverCtx.channelDB,
        }).catch(() => {});
      } else if (!next?.enabled) {
        await clearNextConfiguration().catch(() => {});
      }

      return res.send(req.serverCtx.settings.systemSettings().nextTranscoding);
    },
  );

  fastify.post('/next/regenerate', { schema: { tags: ['Next'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings();
    if (!isNextEnabled(sys.nextTranscoding)) {
      return res.status(400).send({ error: 'Next transcoding is not enabled/configured' });
    }
    await writeNextConfiguration({
      settingsDb: req.serverCtx.settings,
      channelDb: req.serverCtx.channelDB,
    });
    return res.send({ ok: true });
  });
};

function isValidInternalToken(req: any, expected: string | undefined | null): boolean {
  if (!expected) return false;
  const provided = (req.query?.token ?? '').toString();
  return provided.length > 0 && provided === expected;
}

export const nextIptvApi: RouterPluginAsyncCallback = async (fastify) => {
  // Dynamic resolver endpoint called by ErsatzTV-next
  fastify.get('/iptv/next/resolve/:channelId', { schema: { tags: ['Next'] } }, async (req, res) => {
    const { channelId } = req.params as { channelId: string };
    const sys = req.serverCtx.settings.systemSettings();
    const next = sys.nextTranscoding;
    if (!isNextEnabled(next)) return res.status(404).send();

    if (!isValidInternalToken(req, next?.resolverToken)) {
      return res.status(401).send();
    }

    const channel = await req.serverCtx.channelDB.getChannel(channelId).catch(() => null);
    if (!channel) return res.status(404).send();

    const nowHeader = req.headers['x-etv-now'];
    const untilHeader = req.headers['x-etv-until'];
    const now = nowHeader ? new Date(String(nowHeader)) : new Date();
    const until = untilHeader ? new Date(String(untilHeader)) : new Date(now.getTime() + 24 * 60 * 60 * 1000);
    const start = isNaN(now.getTime()) ? new Date() : now;
    const finish = isNaN(until.getTime()) ? new Date(start.getTime() + 3600000) : until;

    const resolverBase = next!.resolverBaseUrl!.replace(/\/+$/, '');
    const token = next!.resolverToken!;
    const sourceUri =
      `${resolverBase}/iptv/next/source/${channel.uuid}?token=${encodeURIComponent(token)}`;

    // Return a live HTTP source - Tunarr renders the stream.
    const item = {
      id: `live-${channel.uuid}`,
      start: start.toISOString(),
      finish: finish.toISOString(),
      source: {
        source_type: 'http',
        uri: sourceUri,
        is_live: true,
      },
    };

    return res.type('application/json').send(item);
  });

  // Live MPEG-TS source consumed by next
  fastify.get('/iptv/next/source/:channelId', { schema: { tags: ['Next'] } }, async (req, res) => {
    const { channelId } = req.params as { channelId: string };
    const sys = req.serverCtx.settings.systemSettings();
    const next = sys.nextTranscoding;
    if (!isNextEnabled(next)) return res.status(404).send();
    if (!isValidInternalToken(req, next?.resolverToken)) return res.status(401).send();

    const channel = await req.serverCtx.channelDB.getChannel(channelId).catch(() => null);
    if (!channel) return res.status(404).send();

    if (req.method === 'HEAD') {
      return res.type('video/mp2t').status(200).send();
    }

    // Proxy to the local Tunarr MPEGTS stream
    const port = serverOptions().port;
    const localUrl = `http://127.0.0.1:${port}/stream/channels/${channel.uuid}.ts`;
    try {
      const upstream = await fetch(localUrl, {
        headers: { accept: 'video/mp2t' },
      });
      if (!upstream.ok || !upstream.body) {
        return res.status(502).send('Failed to connect to local stream');
      }
      res.raw.writeHead(200, {
        'content-type': 'video/mp2t',
        'cache-control': 'no-cache, no-store, must-revalidate',
        'x-accel-buffering': 'no',
      });
      const reader = upstream.body.getReader();
      const pump = async () => {
        try {
          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (!res.raw.write(value)) {
              await new Promise((r) => res.raw.once('drain', r));
            }
          }
        } catch {
          // client/upstream disconnected
        } finally {
          try { res.raw.end(); } catch {}
        }
      };
      req.raw.on('close', () => { void reader.cancel().catch(() => {}); });
      void pump();
      return res;
    } catch (e) {
      req.log.error(e, 'next source proxy failed');
      if (!res.sent) return res.status(502).send('Source proxy failed');
      return;
    }
  });

  // Proxy channel HLS playlist from next
  fastify.get('/iptv/next/channel/:number.m3u8', { schema: { tags: ['Next'] } }, async (req, res) => {
    const { number } = req.params as { number: string };
    const sys = req.serverCtx.settings.systemSettings();
    const next = sys.nextTranscoding;
    if (!isNextEnabled(next)) return res.status(404).send();

    const base = next!.baseUrl!.replace(/\/+$/, '');
    try {
      const upstream = await fetch(`${base}/channel/${encodeURIComponent(number)}.m3u8`);
      if (!upstream.ok) return res.status(upstream.status).send();
      let body = await upstream.text();
      // Rewrite session URLs to go through ChannelFlow
      const origin = `${req.protocol}://${req.host}`;
      body = body.replace(/https?:\/\/[^/"'\s]*\/session\//g, `${origin}/iptv/next/session/`);
      body = body.replace(/\/session\//g, `${origin}/iptv/next/session/`);
      return res.type('application/vnd.apple.mpegurl').send(body);
    } catch (e) {
      req.log.warn(e, 'next channel playlist proxy failed');
      return res.status(502).send();
    }
  });

  // Proxy HLS session files from next
  fastify.get('/iptv/next/session/:number/:path', { schema: { tags: ['Next'] } }, async (req, res) => {
    const params = req.params as { number: string; path: string };
    const file = params.path ?? '';
    const sys = req.serverCtx.settings.systemSettings();
    const next = sys.nextTranscoding;
    if (!isNextEnabled(next)) return res.status(404).send();

    const base = next!.baseUrl!.replace(/\/+$/, '');
    const url = `${base}/session/${encodeURIComponent(params.number)}/${file}`;
    try {
      const upstream = await fetch(url);
      if (!upstream.ok) return res.status(upstream.status).send();
      const ct = upstream.headers.get('content-type');
      if (ct) res.type(ct);
      if (!upstream.body) return res.status(502).send();
      const buf = Buffer.from(await upstream.arrayBuffer());
      return res.send(buf);
    } catch (e) {
      req.log.warn(e, 'next session proxy failed');
      if (!res.sent) return res.status(502).send();
    }
  });
};
