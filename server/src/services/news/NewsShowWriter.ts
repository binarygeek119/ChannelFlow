import { inject, injectable } from 'inversify';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';
import { aiChat } from './NewsAiHelper.js';
import type { NewsArticle } from './NewsHeadlineService.js';

export const NewsAnchorName = 'Catherine Wolfe';
export const NewsShowName = 'FlowWire News';

export type NewsShowCopy = {
  stories: NewsArticle[];
  intro: string;
  outro: string;
};

function resolveShowName(header?: string | null): string {
  const value = (header ?? '').trim();
  if (!value) return NewsShowName;
  const compact = value.replace(/[\s-]+/g, '').toLowerCase();
  if (compact.includes('fintv') || compact.includes('channelflow') || value.toLowerCase() === 'flowwire') return NewsShowName;
  return value;
}

function defaultIntro(showName: string): string {
  return `I'm ${NewsAnchorName}. You're watching ${showName}.`;
}
function defaultOutro(showName: string): string {
  return `I'm ${NewsAnchorName}. Stay with ${showName}.`;
}

function sanitizeSpokenBrand(text: string, showName: string): string {
  const cleaned = text
    .replace(/fin\s*tv(\s+news)?/gi, showName)
    .replace(/channel\s*flow(\s+news)?/gi, showName)
    .trim();
  return cleaned || defaultIntro(showName);
}

function matchImage(title: string, originals: NewsArticle[], used: Set<number>): string | undefined {
  const needle = title.toLowerCase();
  for (let i = 0; i < originals.length; i++) {
    if (used.has(i) || !originals[i]?.imageUrl) continue;
    const hay = originals[i]!.title.toLowerCase();
    if (hay.includes(needle) || needle.includes(hay)) { used.add(i); return originals[i]!.imageUrl; }
  }
  for (let i = 0; i < originals.length; i++) {
    if (used.has(i) || !originals[i]?.imageUrl) continue;
    used.add(i); return originals[i]!.imageUrl;
  }
  return undefined;
}

@injectable()
export class NewsShowWriter {
  private logger = LoggerFactory.child({ className: 'NewsShowWriter' });
  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {}

  async rewrite(header: string, articles: NewsArticle[], settings: { articleCount?: number; aiRewrite?: boolean }): Promise<NewsShowCopy> {
    const showName = resolveShowName(header);
    if (articles.length === 0 || settings.aiRewrite === false) {
      return { stories: articles, intro: defaultIntro(showName), outro: defaultOutro(showName) };
    }

    const cap = Math.max(1, Math.min(settings.articleCount ?? 8, 20));
    const bundle = articles.map((a, i) => `${i + 1}. ${a.title}${a.feedName ? ` (${a.feedName})` : ''}\n${a.summary ?? ''}`).join('\n\n');

    const system = `You are ${NewsAnchorName}, the lead news anchor for ${showName}.
Write a newscast that YOU present on air in first person as ${NewsAnchorName}.
Combine RSS headlines into one short show. Drop duplicate or near-duplicate stories about the same event.
Do not invent facts, names, numbers, or quotes not in sources. Merge overlapping items.
The on-air show name is "${showName}". Never say FinTV, FinTV News, ChannelFlow, or ChannelFlow News.
intro must name yourself as ${NewsAnchorName} and "${showName}".
outro must sign off as ${NewsAnchorName} from "${showName}".
Each story summary is what you read on camera: 2-4 spoken sentences, professional TV news delivery. Do not repeat "I'm ${NewsAnchorName}" in every story.
title is the on-screen graphic headline.
Reply with JSON only: {"intro":"spoken open","outro":"spoken sign-off","stories":[{"title":"on-screen headline","summary":"spoken copy"}]}`;

    const user = `Show name: ${showName}\nAnchor: ${NewsAnchorName}\nKeep at most ${cap} unique stories.\nWrite in the same language as sources.\n\nSources:\n${bundle}`;

    const raw = await aiChat(this.settingsDB, [{ role: 'system', content: system }, { role: 'user', content: user }], { maxTokens: 1200, temperature: 0.5 });
    if (!raw) {
      this.logger.info('News AI rewrite unavailable; using original RSS items');
      return { stories: articles.slice(0, cap), intro: defaultIntro(showName), outro: defaultOutro(showName) };
    }

    try {
      const jsonText = raw.replace(/^```json\s*/i, '').replace(/```$/i, '').trim();
      const parsed = JSON.parse(jsonText) as any;
      const used = new Set<number>();
      const stories: NewsArticle[] = [];
      for (const row of (Array.isArray(parsed?.stories) ? parsed.stories : [])) {
        const title = typeof row?.title === 'string' ? row.title.trim() : '';
        const summary = typeof row?.summary === 'string' ? row.summary.trim() : '';
        if (!title) continue;
        stories.push({ title, summary, feedName: 'News', imageUrl: matchImage(title, articles, used) });
        if (stories.length >= cap) break;
      }
      if (stories.length === 0) throw new Error('no stories');
      const intro = sanitizeSpokenBrand(typeof parsed?.intro === 'string' && parsed.intro.trim() ? parsed.intro.trim() : defaultIntro(showName), showName);
      const outro = sanitizeSpokenBrand(typeof parsed?.outro === 'string' && parsed.outro.trim() ? parsed.outro.trim() : defaultOutro(showName), showName);
      this.logger.info({ kept: stories.length, source: articles.length }, 'News AI rewrite produced show copy');
      return { stories, intro, outro };
    } catch (e) {
      this.logger.warn(e, 'News AI rewrite parse failed; using original RSS items');
      return { stories: articles.slice(0, cap), intro: defaultIntro(showName), outro: defaultOutro(showName) };
    }
  }
}
