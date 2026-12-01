import { inject, injectable } from 'inversify';
import { XMLParser } from 'fast-xml-parser';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { DefaultNewsSettings } from '@tunarr/types';
import { InjectLogger } from '@/util/inject.js';
import type { Logger } from '@/util/logging/LoggerFactory.js';
import { SimpleTask } from './Task.js';
import { simpleTaskDef } from './TaskRegistry.ts';

const parser = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '@_' });
function asArray<T>(v: T | T[] | undefined): T[] { if (v === undefined) return []; return Array.isArray(v) ? v : [v]; }

function extractHeadlines(xml: string, limit: number) {
  const parsed = parser.parse(xml) as any;
  const channel = parsed?.rss?.channel ?? parsed?.feed;
  let items: any[] = [];
  if (Array.isArray(channel)) items = channel.flatMap((c) => asArray(c?.item ?? c?.entry));
  else items = asArray(channel?.item ?? channel?.entry);
  return items.slice(0, limit).map((item) => String(item?.title?.['#text'] ?? item?.title ?? '')).filter(Boolean);
}

@injectable()
@simpleTaskDef({
  description: 'Checks configured news feeds for new headlines',
})
export class NewsHeadlinesCheckTask extends SimpleTask {
  ID = NewsHeadlinesCheckTask.name;

  @InjectLogger() declare protected readonly logger: Logger;

  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {
    super();
    this.logLevel = 'info';
  }

  protected async runInternal(): Promise<void> {
    const sys = this.settingsDB.systemSettings() as any;
    const settings = { ...DefaultNewsSettings, ...(sys.news ?? {}) };
    const feeds = (settings.feeds ?? []).filter((f: any) => f?.enabled && f?.url);
    if (feeds.length === 0) {
      this.logger.info('No enabled news feeds configured');
      return;
    }
    let total = 0;
    for (const feed of feeds.slice(0, 10)) {
      try {
        const res = await fetch(feed.url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        const headlines = extractHeadlines(xml, settings.articleCount ?? 8);
        total += headlines.length;
        this.logger.info('News feed %s: %d headlines', feed.url, headlines.length);
      } catch (e) {
        this.logger.warn(e, 'Failed to fetch news feed %s', feed.url);
      }
    }
    this.logger.info('News headlines check complete: %d total headlines', total);
  }
}
