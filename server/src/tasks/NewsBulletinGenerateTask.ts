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

function parseBulletinHours(value: string | undefined): number[] {
  return (value ?? '')
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 23);
}

@injectable()
@simpleTaskDef({
  description: 'Generates news bulletin video at configured bulletin hours when enough new stories are available',
})
export class NewsBulletinGenerateTask extends SimpleTask {
  ID = NewsBulletinGenerateTask.name;

  @InjectLogger() declare protected readonly logger: Logger;

  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {
    super();
    this.logLevel = 'info';
  }

  protected async runInternal(): Promise<void> {
    const sys = this.settingsDB.systemSettings() as any;
    const settings = { ...DefaultNewsSettings, ...(sys.news ?? {}) };
    if (!settings.bulletinEnabled) {
      this.logger.info('News bulletin generation skipped: bulletin is disabled');
      return;
    }

    const hours = parseBulletinHours(settings.bulletinTimes);
    const currentHour = new Date().getHours();
    if (hours.length > 0 && !hours.includes(currentHour)) {
      this.logger.info('News bulletin generation skipped: current hour %d not in bulletin hours [%s]', currentHour, hours.join(','));
      return;
    }

    const feeds = (settings.feeds ?? []).filter((f: any) => f?.enabled && f?.url);
    if (feeds.length === 0) {
      this.logger.warn('News bulletin generation skipped: no enabled news feeds configured');
      return;
    }

    let totalHeadlines = 0;
    for (const feed of feeds.slice(0, 10)) {
      try {
        const res = await fetch(feed.url, { signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const xml = await res.text();
        totalHeadlines += extractHeadlines(xml, settings.articleCount ?? 8).length;
      } catch (e) {
        this.logger.warn(e, 'Failed to fetch news feed %s', feed.url);
      }
    }

    const minStories = Math.max(1, Number(settings.minimumNewStories ?? 1));
    if (totalHeadlines < minStories) {
      this.logger.info(
        'News bulletin generation skipped: %d stories available, minimum required is %d; waiting for next bulletin hour',
        totalHeadlines,
        minStories,
      );
      return;
    }

    this.logger.info(
      'News bulletin generation triggered: %d stories available (minimum %d). Video generation pipeline is not fully implemented in v4 yet.',
      totalHeadlines,
      minStories,
    );
  }
}
