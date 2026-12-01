import { inject, injectable } from 'inversify';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import dayjs from 'dayjs';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { globalOptions } from '@/globals.js';
import { DefaultNewsSettings } from '@tunarr/types';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';
import { buildNewsAss } from './NewsAssBuilder.js';
import { NewsHeadlineService, type NewsArticle } from './NewsHeadlineService.js';

const execFileAsync = promisify(execFile);
const logger = LoggerFactory.child({ className: 'NewsBulletinService' });

type Ledger = {
  lastRunAt?: string;
  lastCreated?: boolean;
  lastSkipReason?: string;
  lastVideoPath?: string;
  lastNewStoryCount?: number;
  lastEncodedStoryCount?: number;
  keys: string[];
};

function newsRoot(): string { return path.join(globalOptions().databaseDirectory, 'news'); }
function bulletinsDir(): string { return path.join(newsRoot(), 'bulletins'); }
function ledgerPath(): string { return path.join(newsRoot(), 'ledger.json'); }

async function readLedger(): Promise<Ledger> {
  try { return { keys: [], ...JSON.parse(await fs.readFile(ledgerPath(), 'utf8')) }; }
  catch { return { keys: [] }; }
}
async function writeLedger(l: Ledger): Promise<void> {
  await fs.mkdir(newsRoot(), { recursive: true });
  await fs.writeFile(ledgerPath(), JSON.stringify(l, null, 2));
}

function storyKey(a: NewsArticle): string { return `${a.title}||${a.summary}`.toLowerCase().slice(0, 300); }

async function isPlayable(p?: string | null): Promise<boolean> {
  if (!p) return false;
  try { const st = await fs.stat(p); return st.isFile() && st.size > 10000; } catch { return false; }
}

@injectable()
export class NewsBulletinService {
  private running = false;

  constructor(
    @inject(KEYS.SettingsDB) private settingsDB: ISettingsDB,
    @inject(NewsHeadlineService) private headlines: NewsHeadlineService,
  ) {}

  isRunningNow(): boolean { return this.running; }

  async resolvePlayableVideoPath(): Promise<string | null> {
    const ledger = await readLedger();
    if (await isPlayable(ledger.lastVideoPath)) return ledger.lastVideoPath!;
    try {
      const dir = bulletinsDir();
      const files = (await fs.readdir(dir)).filter((f) => f.endsWith('.mp4')).sort().reverse();
      for (const f of files) {
        const p = path.join(dir, f);
        if (await isPlayable(p)) return p;
      }
    } catch {}
    return null;
  }

  async run(opts?: { scheduled?: boolean; required?: boolean }): Promise<{ created: boolean; skipped: boolean; reason?: string; path?: string; newStoryCount: number }> {
    if (this.running) return { created: false, skipped: true, reason: 'Already running', newStoryCount: 0 };
    this.running = true;
    try {
      return await this.runCore(opts);
    } finally {
      this.running = false;
    }
  }

  private async runCore(opts?: { scheduled?: boolean; required?: boolean }): Promise<{ created: boolean; skipped: boolean; reason?: string; path?: string; newStoryCount: number }> {
    const sys = this.settingsDB.systemSettings() as any;
    const settings = { ...DefaultNewsSettings, ...(sys.news ?? {}) };
    const ledger = await readLedger();
    const ranAt = new Date().toISOString();

    if (opts?.scheduled && !settings.bulletinEnabled) {
      ledger.lastRunAt = ranAt; ledger.lastCreated = false; ledger.lastSkipReason = 'Bulletin videos are turned off.'; ledger.lastNewStoryCount = 0;
      await writeLedger(ledger);
      return { created: false, skipped: true, reason: ledger.lastSkipReason, newStoryCount: 0 };
    }

    const articles = await this.headlines.get(true);
    const seen = new Set(ledger.keys ?? []);
    const newStories = articles.filter((a) => !seen.has(storyKey(a)));
    const max = Math.max(1, Number(settings.articleCount ?? 8));
    let encoded = newStories.slice(0, max);
    if (encoded.length === 0 && opts?.required) encoded = articles.slice(0, max);

    if (encoded.length === 0) {
      ledger.lastRunAt = ranAt; ledger.lastCreated = false; ledger.lastSkipReason = 'No new stories.'; ledger.lastNewStoryCount = 0;
      await writeLedger(ledger);
      return { created: false, skipped: true, reason: ledger.lastSkipReason, newStoryCount: 0 };
    }

    const min = Math.max(1, Number(settings.minimumNewStories ?? 1));
    if (!opts?.required && newStories.length < min) {
      const reason = `Only ${newStories.length} new stories (minimum ${min}).`;
      ledger.lastRunAt = ranAt; ledger.lastCreated = false; ledger.lastSkipReason = reason; ledger.lastNewStoryCount = newStories.length;
      await writeLedger(ledger);
      return { created: false, skipped: true, reason, newStoryCount: newStories.length };
    }

    await fs.mkdir(bulletinsDir(), { recursive: true });
    const stamp = dayjs().format('YYYYMMDD-HHmmss');
    const outPath = path.join(bulletinsDir(), `news-${stamp}.mp4`);
    const assPath = path.join(bulletinsDir(), `news-${stamp}.ass`);
    const header = settings.header?.trim() || 'FlowWire News';
    const { ass, totalSeconds } = buildNewsAss({ width: 1280, height: 720, header, articles: encoded, secondsPerStory: 12 });
    await fs.writeFile(assPath, ass, 'utf8');

    const ffmpegSettings = this.settingsDB.ffmpegSettings() as any;
    const ffmpegPath = ffmpegSettings.ffmpegExecutablePath ?? ffmpegSettings.ffmpegPath ?? 'ffmpeg';

    try {
      await execFileAsync(ffmpegPath, [
        '-hide_banner', '-loglevel', 'warning', '-y',
        '-f', 'lavfi', '-i', 'color=c=0x101010:s=1280x720:r=30',
        '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
        '-vf', `ass=${assPath.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'")}`,
        '-t', String(Math.ceil(totalSeconds)),
        '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
        '-shortest',
        outPath,
      ], { timeout: 180000 });
    } catch (e) {
      const reason = `FFmpeg failed to create news video: ${e instanceof Error ? e.message : String(e)}`;
      logger.warn(e, 'News bulletin render failed');
      ledger.lastRunAt = ranAt; ledger.lastCreated = false; ledger.lastSkipReason = reason; ledger.lastNewStoryCount = newStories.length;
      await writeLedger(ledger);
      await fs.rm(assPath, { force: true }).catch(() => {});
      return { created: false, skipped: true, reason, newStoryCount: newStories.length };
    }

    for (const a of encoded) {
      const k = storyKey(a);
      if (!seen.has(k)) ledger.keys.push(k);
    }
    ledger.keys = ledger.keys.slice(-2000);
    ledger.lastRunAt = ranAt;
    ledger.lastCreated = true;
    ledger.lastSkipReason = undefined;
    ledger.lastVideoPath = outPath;
    ledger.lastNewStoryCount = newStories.length;
    ledger.lastEncodedStoryCount = encoded.length;
    await writeLedger(ledger);
    await fs.rm(assPath, { force: true }).catch(() => {});

    // keep last 2 mp4s
    try {
      const files = (await fs.readdir(bulletinsDir())).filter((f) => f.endsWith('.mp4')).sort().reverse();
      for (const f of files.slice(2)) await fs.rm(path.join(bulletinsDir(), f), { force: true }).catch(() => {});
    } catch {}

    logger.info({ outPath, encoded: encoded.length }, 'Created news bulletin video');
    return { created: true, skipped: false, path: outPath, newStoryCount: newStories.length };
  }
}
