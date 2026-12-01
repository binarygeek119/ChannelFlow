import { inject, injectable } from 'inversify';
import { XMLParser } from 'fast-xml-parser';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { DefaultNewsSettings } from '@tunarr/types';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';

export type NewsArticle = { title: string; summary: string; feedName?: string; imageUrl?: string };

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
function asArray<T>(v: T | T[] | undefined): T[] { if (v === undefined) return []; return Array.isArray(v) ? v : [v]; }
function clean(s: unknown): string { return String(s ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim(); }

@injectable()
export class NewsHeadlineService {
  private logger = LoggerFactory.child({ className: 'NewsHeadlineService' });
  private cache: NewsArticle[] = [];
  private fetchedAt = 0;

  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {}

  getCached(): NewsArticle[] { return this.cache; }

  async get(force = false): Promise<NewsArticle[]> {
    if (!force && this.cache.length > 0 && Date.now() - this.fetchedAt < 2 * 60_000) return this.cache;
    return this.refresh();
  }

  async refresh(): Promise<NewsArticle[]> {
    const sys = this.settingsDB.systemSettings() as any;
    const settings = { ...DefaultNewsSettings, ...(sys.news ?? {}) };
    const feeds = (settings.feeds ?? []).filter((f: any) => f?.enabled && f?.url);
    const limit = Math.max(1, Number(settings.articleCount ?? 8));
    const articles: NewsArticle[] = [];

    for (const feed of feeds) {
      try {
        const res = await fetch(feed.url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        const parsed = parser.parse(xml) as any;
        const channel = parsed?.rss?.channel ?? parsed?.feed;
        let items: any[] = [];
        if (Array.isArray(channel)) items = channel.flatMap((c) => asArray(c?.item ?? c?.entry));
        else items = asArray(channel?.item ?? channel?.entry);
        for (const item of items) {
          const title = clean(item?.title?.['#text'] ?? item?.title);
          if (!title) continue;
          const summary = clean(item?.description?.['#text'] ?? item?.description ?? item?.summary?.['#text'] ?? item?.summary ?? item?.content?.['#text'] ?? item?.content);
          articles.push({ title, summary, feedName: feed.name ?? undefined });
          if (articles.length >= limit) break;
        }
      } catch (e) {
        this.logger.warn(e, 'Failed to load RSS feed %s', feed.url);
      }
      if (articles.length >= limit) break;
    }

    this.cache = articles;
    this.fetchedAt = Date.now();
    return articles;
  }
}
