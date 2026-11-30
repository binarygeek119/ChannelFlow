import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { XMLParser } from 'fast-xml-parser';
import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { DefaultNewsSettings, type NewsSettings } from '@tunarr/types';

const execFileAsync = promisify(execFile);
const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });

async function fetchText(url: string): Promise<string> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return await res.text();
  } catch {
    const { stdout } = await execFileAsync('curl', ['-fsS', '--max-time', '15', url]);
    return stdout;
  }
}

function asArray<T>(v: T | T[] | undefined): T[] {
  if (v === undefined) return [];
  return Array.isArray(v) ? v : [v];
}

function extractHeadlines(xml: string, limit: number) {
  const parsed = parser.parse(xml) as any;
  const channel = parsed?.rss?.channel ?? parsed?.feed;
  let items: any[] = [];
  if (Array.isArray(channel)) {
    items = channel.flatMap((c) => asArray(c?.item ?? c?.entry));
  } else {
    items = asArray(channel?.item ?? channel?.entry);
  }
  return items.slice(0, limit).map((item) => ({
    title: String(item?.title?.['#text'] ?? item?.title ?? ''),
    link:
      typeof item?.link === 'string'
        ? item.link
        : String(item?.link?.['@_href'] ?? item?.link?.['#text'] ?? ''),
    description: String(item?.description?.['#text'] ?? item?.description ?? item?.summary?.['#text'] ?? item?.summary ?? ''),
  }));
}

function normalizeNews(s: any): NewsSettings {
  const raw = s ?? {};
  // Back-compat: feeds as string[]
  let feeds = raw.feeds ?? DefaultNewsSettings.feeds;
  if (Array.isArray(feeds) && feeds.length > 0 && typeof feeds[0] === 'string') {
    feeds = feeds.map((u: string) => ({ url: String(u), enabled: true }));
  }
  const base: NewsSettings = { ...DefaultNewsSettings, ...raw, feeds };
  base.header = base.header?.trim() || 'FlowWire News';
  base.feeds = (base.feeds ?? []).map((f: any) => ({ url: String(f?.url ?? '').trim(), enabled: f?.enabled !== false })).filter((f: any) => f.url);
  base.refreshMinutes = Math.max(1, Math.floor(Number(base.refreshMinutes) || 10));
  base.articleCount = Math.max(1, Math.floor(Number(base.articleCount) || 8));
  base.ttsVoice = base.ttsVoice?.trim() || 'en-US';
  base.ttsEngine = base.ttsEngine === 'google' ? 'google' : 'ai';
  base.anchorIntro = base.anchorIntro ?? '';
  base.anchorOutro = base.anchorOutro ?? '';
  base.use24Hour = !!base.use24Hour;
  base.ttsEnabled = base.ttsEnabled !== false;
  base.aiRewrite = !!base.aiRewrite;
  base.showHeader = base.showHeader !== false;
  base.headlinesOnly = !!base.headlinesOnly;
  base.noMusic = !!base.noMusic;
  base.bulletinEnabled = base.bulletinEnabled !== false;
  base.minimumNewStories = Math.max(1, Math.floor(Number(base.minimumNewStories) || 1));
  base.bulletinTimes = base.bulletinTimes?.trim() || '6,10,14,18,20,22';
  base.bulletinMarks = Array.isArray(base.bulletinMarks) ? base.bulletinMarks : [];
  return base;
}

export const newsApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get('/news', { schema: { tags: ['News'] } }, async (req, res) => {
    const system = req.serverCtx.settings.systemSettings();
    const settings = normalizeNews(system.news as Partial<NewsSettings> | undefined);
    return res.send({ settings });
  });

  fastify.put(
    '/news',
    {
      schema: {
        tags: ['News'],
        body: z.object({
          header: z.string().optional(),
          feeds: z.array(z.any()).optional(),
          refreshMinutes: z.number().optional(),
          articleCount: z.number().optional(),
          ttsVoice: z.string().optional(),
          ttsEngine: z.string().optional(),
          anchorIntro: z.string().optional(),
          anchorOutro: z.string().optional(),
          use24Hour: z.boolean().optional(),
          ttsEnabled: z.boolean().optional(),
          aiRewrite: z.boolean().optional(),
          showHeader: z.boolean().optional(),
          headlinesOnly: z.boolean().optional(),
          noMusic: z.boolean().optional(),
          bulletinEnabled: z.boolean().optional(),
          minimumNewStories: z.number().optional(),
          bulletinTimes: z.string().optional(),
          bulletinMarks: z.array(z.string()).optional(),
        }),
      },
    },
    async (req, res) => {
      await req.serverCtx.settings.directUpdate((file) => {
        const current = normalizeNews(file.system.news as Partial<NewsSettings> | undefined);
        file.system.news = normalizeNews({ ...current, ...req.body });
        return file;
      });
      const system = req.serverCtx.settings.systemSettings();
      return res.send({ settings: normalizeNews(system.news as Partial<NewsSettings> | undefined) });
    },
  );

  fastify.get('/news/headlines', { schema: { tags: ['News'] } }, async (req, res) => {
    const system = req.serverCtx.settings.systemSettings();
    const settings = normalizeNews(system.news as Partial<NewsSettings> | undefined);
    const headlines: Array<{ title: string; link: string; description: string; feed: string }> = [];
    for (const feed of settings.feeds.filter((f) => f.enabled).slice(0, 10)) {
      try {
        const xml = await fetchText(feed.url);
        for (const h of extractHeadlines(xml, settings.articleCount)) {
          headlines.push({ ...h, feed: feed.url });
        }
      } catch {
        // skip bad feeds
      }
    }
    return res.send({ headlines, count: headlines.length });
  });

  fastify.post(
    '/news/fetch-feed',
    {
      schema: {
        tags: ['News'],
        body: z.object({ url: z.string() }),
      },
    },
    async (req, res) => {
      const url = req.body.url?.trim();
      if (!url) return res.status(400).send({ error: 'url required' });
      try {
        const xml = await fetchText(url);
        const items = extractHeadlines(xml, 10);
        return res.send({ ok: true, count: items.length, items });
      } catch (e) {
        const message = e instanceof Error ? e.message : 'failed to fetch feed';
        return res.status(400).send({ error: message });
      }
    },
  );
};
