import { inject, injectable } from 'inversify';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import dayjs from 'dayjs';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { globalOptions } from '@/globals.js';
import { DefaultNewsSettings } from '@tunarr/types';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';
import { buildNewsAss, buildSimpleBeats, type NewsBeat } from './NewsAssBuilder.js';
import { NewsHeadlineService, type NewsArticle } from './NewsHeadlineService.js';
import { NewsShowWriter, NewsAnchorName } from './NewsShowWriter.js';
import { NewsTtsService } from './NewsTtsService.js';
import { MusicPackService } from '@/services/MusicPackService.js';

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
function assetsDir(): string {
  const here = path.dirname(new URL(import.meta.url).pathname);
  const candidates = [
    path.resolve(process.cwd(), 'server/assets/news'),
    path.resolve(process.cwd(), 'assets/news'),
    path.resolve(process.cwd(), '../server/assets/news'),
    path.resolve(here, '../../../assets/news'),
    path.resolve(here, '../../assets/news'),
  ];
  for (const c of candidates) {
    try { if (existsSync(c)) return c; } catch {}
  }
  // ESM-safe fallback
  return candidates[0]!;
}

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

async function downloadImage(url: string, dest: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000), headers: { 'user-agent': 'ChannelFlow-News/1.0' } });
    if (!res.ok) return false;
    const ct = res.headers.get('content-type') ?? '';
    if (ct && !ct.startsWith('image/')) return false;
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 1000) return false;
    await fs.writeFile(dest, buf);
    return true;
  } catch { return false; }
}

function ffEscapeFilterPath(p: string): string {
  return p.replace(/\\/g, '/').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

@injectable()
export class NewsBulletinService {
  private running = false;

  constructor(
    @inject(KEYS.SettingsDB) private settingsDB: ISettingsDB,
    @inject(NewsHeadlineService) private headlines: NewsHeadlineService,
    @inject(NewsShowWriter) private showWriter: NewsShowWriter,
    @inject(NewsTtsService) private tts: NewsTtsService,
    @inject(MusicPackService) private musicPacks: MusicPackService,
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
    try { return await this.runCore(opts); }
    finally { this.running = false; }
  }

  private getFfmpegPath(): string {
    const ffmpegSettings = this.settingsDB.ffmpegSettings() as any;
    return ffmpegSettings.ffmpegExecutablePath ?? ffmpegSettings.ffmpegPath ?? 'ffmpeg';
  }

  private async pickBackgroundMusic(): Promise<string | null> {
    try {
      const track = await this.musicPacks.pickActiveTrackPath().catch(() => null);
      if (track) return track;
      const dir = path.resolve(process.cwd(), 'web/public/audio/music');
      const files = (await fs.readdir(dir)).filter((f) => /\.(mp3|wav|m4a|aac)$/i.test(f));
      if (files.length === 0) return null;
      return path.join(dir, files[Math.floor(Math.random() * files.length)]!);
    } catch { return null; }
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
    const workDir = path.join(bulletinsDir(), `work-${stamp}-${randomUUID().slice(0, 8)}`);
    await fs.mkdir(workDir, { recursive: true });
    const outPath = path.join(bulletinsDir(), `news-${stamp}.mp4`);

    try {
      const header = settings.header?.trim() || 'FlowWire News';
      const show = await this.showWriter.rewrite(header, encoded, settings as any);
      const stories = show.stories.length > 0 ? show.stories : encoded;

      // Download images
      const imagePaths: Array<string | undefined> = [];
      for (let i = 0; i < stories.length; i++) {
        const url = stories[i]?.imageUrl;
        if (!url) { imagePaths.push(undefined); continue; }
        const ext = url.split('?')[0]?.match(/\.(jpg|jpeg|png|webp)$/i)?.[1]?.toLowerCase() ?? 'jpg';
        const dest = path.join(workDir, `img-${i}.${ext}`);
        imagePaths.push((await downloadImage(url, dest)) ? dest : undefined);
      }

      // Build script and TTS
      const scriptParts = [show.intro, ...stories.map((s) => `${s.title}. ${s.summary}`), show.outro].filter(Boolean);
      const script = scriptParts.join('\n\n');
      const speechPath = settings.ttsEnabled === false ? null : await this.tts.synthesize(script, workDir);
      const speechDur = speechPath ? await this.tts.probeDurationSeconds(speechPath) : 0;
      const perStory = speechDur > 0 ? Math.max(14, Math.min(28, (speechDur - 10) / Math.max(1, stories.length))) : 20;

      const ffmpeg = this.getFfmpegPath();
      const music = await this.pickBackgroundMusic();
      const introBumper = path.join(assetsDir(), 'FlowWire-intro.mp3');
      const outroBumper = path.join(assetsDir(), 'FlowWire-outro.mp3');
      const hasIntro = await isPlayableAudio(introBumper);
      const hasOutro = await isPlayableAudio(outroBumper);
      const hasMusic = music ? await isPlayableAudio(music) : false;
      const hasSpeech = speechPath ? await isPlayableAudio(speechPath) : false;

      // Bumpers are separate segments; keep main as story content.
      const { beats, totalSeconds, storyWindowStart, storyWindowEnd } = buildSimpleBeats(stories, {
        intro: show.intro,
        outro: show.outro,
        secondsPerStory: perStory,
        introSeconds: 0,
        outroSeconds: 0,
      });
      let storyIdx = 0;
      for (const b of beats) {
        if (b.anchor) continue;
        b.imagePath = imagePaths[storyIdx];
        storyIdx++;
      }

      const assPath = path.join(workDir, 'news.ass');
      await fs.writeFile(
        assPath,
        buildNewsAss({
          width: 1280,
          height: 720,
          beats,
          totalSeconds,
          presenter: NewsAnchorName,
          presenterStartSeconds: storyWindowStart,
          presenterEndSeconds: storyWindowEnd,
        }),
        'utf8',
      );

      const mainPath = path.join(workDir, 'main.mp4');
      await this.renderMain({
        ffmpeg,
        outPath: mainPath,
        assPath,
        totalSeconds,
        beats,
        music: hasMusic ? music! : null,
        speech: hasSpeech ? speechPath! : null,
        storyWindowStart,
        storyWindowEnd,
      });

      // Concat intro/main/outro if bumpers exist
      const segments: string[] = [];
      if (hasIntro) segments.push(await this.renderBumper(ffmpeg, workDir, introBumper, 'intro.mp4', header));
      segments.push(mainPath);
      if (hasOutro) segments.push(await this.renderBumper(ffmpeg, workDir, outroBumper, 'outro.mp4', header));
      if (segments.length === 1) {
        await fs.copyFile(mainPath, outPath);
      } else {
        const concatList = path.join(workDir, 'concat.txt');
        await fs.writeFile(concatList, segments.map((s) => `file '${s.replace(/'/g, "'\\''")}'`).join('\n'));
        await execFileAsync(ffmpeg, ['-hide_banner', '-loglevel', 'warning', '-y', '-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', outPath], { timeout: 300000 });
      }

      for (const a of stories) { const k = storyKey(a); if (!seen.has(k)) ledger.keys.push(k); }
      ledger.keys = ledger.keys.slice(-2000);
      ledger.lastRunAt = ranAt; ledger.lastCreated = true; ledger.lastSkipReason = undefined;
      ledger.lastVideoPath = outPath; ledger.lastNewStoryCount = newStories.length; ledger.lastEncodedStoryCount = stories.length;
      await writeLedger(ledger);

      try {
        const files = (await fs.readdir(bulletinsDir())).filter((f) => f.endsWith('.mp4')).sort().reverse();
        for (const f of files.slice(2)) await fs.rm(path.join(bulletinsDir(), f), { force: true }).catch(() => {});
      } catch {}

      logger.info({ outPath, encoded: stories.length }, 'Created news bulletin video');
      return { created: true, skipped: false, path: outPath, newStoryCount: newStories.length };
    } catch (e) {
      const reason = `News bulletin render failed: ${e instanceof Error ? e.message : String(e)}`;
      logger.warn(e, 'News bulletin render failed');
      ledger.lastRunAt = ranAt; ledger.lastCreated = false; ledger.lastSkipReason = reason; ledger.lastNewStoryCount = newStories.length;
      await writeLedger(ledger);
      return { created: false, skipped: true, reason, newStoryCount: newStories.length };
    } finally {
      await fs.rm(workDir, { recursive: true, force: true }).catch(() => {});
    }
  }

  private async renderMain(opts: {
    ffmpeg: string; outPath: string; assPath: string; totalSeconds: number;
    beats: NewsBeat[]; music: string | null; speech: string | null;
    storyWindowStart: number; storyWindowEnd: number;
  }): Promise<void> {
    const { ffmpeg, outPath, assPath, totalSeconds, beats, music, speech, storyWindowStart, storyWindowEnd } = opts;
    const W = 1280, H = 720;
    const args: string[] = ['-hide_banner', '-loglevel', 'warning', '-y'];
    args.push('-f', 'lavfi', '-i', `color=c=0x101010:s=${W}x${H}:r=30`);
    let inputIdx = 1;

    const storyBeats = beats.filter((b) => !b.anchor && b.imagePath);
    const imageInputs: Array<{ idx: number; beat: NewsBeat }> = [];
    for (const b of storyBeats) {
      args.push('-loop', '1', '-framerate', '30', '-t', String(Math.max(1, b.end - b.start + 1)), '-i', b.imagePath!);
      imageInputs.push({ idx: inputIdx++, beat: b });
      if (imageInputs.length >= 12) break;
    }

    let speechIdx = -1;
    let musicIdx = -1;
    if (speech) { args.push('-i', speech); speechIdx = inputIdx++; }
    if (music) { args.push('-stream_loop', '-1', '-i', music); musicIdx = inputIdx++; }
    if (speechIdx < 0 && musicIdx < 0) { args.push('-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'); musicIdx = inputIdx++; }

    // Optional overlay assets
    const asset = (name: string) => path.join(assetsDir(), name);
    const headlineBar = await isPlayable(asset('headline_bar.png')) ? asset('headline_bar.png') : null;
    const storyBar = await isPlayable(asset('story_bar.png')) ? asset('story_bar.png') : null;
    const mapMute = await isPlayable(asset('map_mute.png')) ? asset('map_mute.png') : null;
    const mapImg = await isPlayable(asset('map.png')) ? asset('map.png') : null;
    const anchorImg = await isPlayable(asset('Catherine_Wolfe.jpg')) ? asset('Catherine_Wolfe.jpg') : null;
    const extraInputs: Record<string, number> = {};
    for (const [key, pth] of [['headline', headlineBar], ['story', storyBar], ['mapmute', mapMute], ['map', mapImg], ['anchor', anchorImg]] as const) {
      if (!pth) continue;
      args.push('-loop', '1', '-framerate', '30', '-t', String(Math.ceil(totalSeconds)), '-i', pth);
      extraInputs[key] = inputIdx++;
    }

    const enable = `gte(t\,${storyWindowStart.toFixed(3)})*lt(t\,${storyWindowEnd.toFixed(3)})`;
    const filters: string[] = [];
    filters.push('[0:v]format=yuv420p[base]');
    let vcur = '[base]';
    if (extraInputs.mapmute != null) {
      filters.push(`[${extraInputs.mapmute}:v]scale=${W}:${H},format=rgba[mapmute]`);
      filters.push(`${vcur}[mapmute]overlay=0:0[vmap]`);
      vcur = '[vmap]';
    }
    if (extraInputs.map != null) {
      filters.push(`[${extraInputs.map}:v]scale=420:-1,format=rgba[mapimg]`);
      filters.push(`${vcur}[mapimg]overlay=W-w-40:H-h-100:enable='${enable}'[vmap2]`);
      vcur = '[vmap2]';
    }

    let prev = vcur;
    const imgW = Math.max(240, Math.floor(W * 0.78));
    const imgH = Math.max(180, Math.floor(H * 0.62));
    const imgX = Math.max(0, Math.floor((W - imgW) / 2));
    const imgY = Math.max(24, Math.floor(H * 0.08));
    imageInputs.forEach((im, n) => {
      const next = n === imageInputs.length - 1 ? '[vimg]' : `[vo${n}]`;
      const start = im.beat.start.toFixed(3);
      const end = im.beat.end.toFixed(3);
      filters.push(`[${im.idx}:v]scale=${imgW}:${imgH}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${imgW}:${imgH}:(ow-iw)/2:(oh-ih)/2:0x101010,setsar=1,format=yuv420p[im${n}]`);
      filters.push(`${prev}[im${n}]overlay=${imgX}:${imgY}:enable='between(t\\,${start}\\,${end})'${next}`);
      prev = next;
    });
    if (imageInputs.length === 0) {
      filters.push(`${vcur}copy[vimg]`);
    }

    const assEsc = ffEscapeFilterPath(assPath);
    let vafter = '[vimg]';
    if (extraInputs.anchor != null) {
      // Anchor portrait on right side during story window
      filters.push(`[${extraInputs.anchor}:v]scale=300:300:force_original_aspect_ratio=increase,crop=300:300,format=rgba[anchor]`);
      filters.push(`${vafter}[anchor]overlay=W-w-40:120:enable='${enable}'[vanchor]`);
      vafter = '[vanchor]';
    }
    // Bars: prefer PNG overlays if available, else drawbox
    let barFilter = '';
    if (extraInputs.headline != null) {
      filters.push(`[${extraInputs.headline}:v]scale=${W}:${H},format=rgba[hbar]`);
      barFilter += `${vafter}[hbar]overlay=0:0:enable='${enable}'[vbar1]`;
      vafter = '[vbar1]';
    } else {
      barFilter += `${vafter}drawbox=x=0:y=ih-176:w=iw:h=80:color=0xe11d48@0.92:t=fill:enable='${enable}'[vbar1]`;
      vafter = '[vbar1]';
    }
    filters.push(barFilter);
    if (extraInputs.story != null) {
      filters.push(`[${extraInputs.story}:v]scale=${W}:${H},format=rgba[sbar]`);
      filters.push(`${vafter}[sbar]overlay=0:0:enable='${enable}'[vbar2]`);
      vafter = '[vbar2]';
    } else {
      filters.push(`${vafter}drawbox=x=0:y=ih-88:w=iw:h=88:color=0x111827@0.94:t=fill:enable='${enable}'[vbar2]`);
      vafter = '[vbar2]';
    }
    filters.push(`${vafter}ass='${assEsc}'[vout]`);

    const af: string[] = [];
    const aout = 'aout';
    const dur = Math.max(1, totalSeconds);
    if (speechIdx >= 0 && musicIdx >= 0) {
      af.push(`[${musicIdx}:a]volume=0.18,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${dur},asetpts=N/SR/TB[bg]`);
      af.push(`[${speechIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${dur},atrim=0:${dur},asetpts=N/SR/TB[sp]`);
      af.push(`[bg][sp]amix=inputs=2:duration=first:dropout_transition=2[${aout}]`);
    } else if (speechIdx >= 0) {
      af.push(`[${speechIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,apad=whole_dur=${dur},atrim=0:${dur},asetpts=N/SR/TB[${aout}]`);
    } else {
      af.push(`[${musicIdx}:a]volume=0.35,aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${dur},asetpts=N/SR/TB[${aout}]`);
    }

    args.push('-filter_complex', [...filters, ...af].join(';'));
    args.push('-map', '[vout]', '-map', `[${aout}]`);
    args.push('-t', String(Math.ceil(dur)));
    args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-g', '30');
    args.push('-c:a', 'aac', '-b:a', '128k', '-ac', '2', '-ar', '48000');
    args.push(outPath);
    await execFileAsync(ffmpeg, args, { timeout: 300000, maxBuffer: 10 * 1024 * 1024 });
  }

  private async renderBumper(ffmpeg: string, workDir: string, audioPath: string, name: string, header: string): Promise<string> {
    const out = path.join(workDir, name);
    const dur = await this.tts.probeDurationSeconds(audioPath).catch(() => 0);
    const seconds = Math.max(3, Math.min(15, Math.ceil(dur || 5)));
    const logoPath = path.join(assetsDir(), 'FlowWire.png');
    const hasLogo = await isPlayable(logoPath);
    const args: string[] = ['-hide_banner', '-loglevel', 'warning', '-y',
      '-f', 'lavfi', '-i', 'color=c=0x101010:s=1280x720:r=30'];
    let idx = 1;
    let logoIdx = -1;
    if (hasLogo) { args.push('-loop', '1', '-framerate', '30', '-t', String(seconds), '-i', logoPath); logoIdx = idx++; }
    args.push('-i', audioPath);
    const audioIdx = idx++;
    const filters: string[] = [];
    if (logoIdx >= 0) {
      filters.push('[0:v]format=yuv420p[vbase]');
      filters.push(`[${logoIdx}:v]scale=920:520:force_original_aspect_ratio=decrease:flags=lanczos,format=rgba[logo]`);
      filters.push('[vbase][logo]overlay=(W-w)/2:(H-h)/2[v]');
    } else {
      const safeHeader = header.replace(/:/g, '\\:').replace(/'/g, "\\'");
      filters.push(`[0:v]format=yuv420p,drawtext=text='${safeHeader}':fontcolor=white:fontsize=56:x=(w-text_w)/2:y=(h-text_h)/2[v]`);
    }
    filters.push(`[${audioIdx}:a]aformat=sample_fmts=fltp:sample_rates=48000:channel_layouts=stereo,atrim=0:${seconds},asetpts=N/SR/TB[a]`);
    args.push('-filter_complex', filters.join(';'), '-map', '[v]', '-map', '[a]', '-t', String(seconds),
      '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-ar', '48000', out);
    await execFileAsync(ffmpeg, args, { timeout: 120000 });
    return out;
  }
}

async function isPlayableAudio(p: string): Promise<boolean> {
  try { const st = await fs.stat(p); return st.isFile() && st.size > 1000; } catch { return false; }
}
