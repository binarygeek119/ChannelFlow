import { spawn } from 'node:child_process';
import fs from 'node:fs/promises';
import path from 'node:path';
import { buildFfmetadata } from './ChapterFfmetadata.js';
import type { CommercialBreakScanSettings, FileChapter, MediaProbe, ScanProgress, TimeRange } from './types.js';
import { blackMinSeconds, clampScanSettings } from './types.js';

const blackRegex = /black_start:(?<start>[-+]?\d*\.?\d+)(?:\s+black_end:(?<end>[-+]?\d*\.?\d+))?/gi;
const silenceStartRegex = /silence_start:\s*(?<start>[-+]?\d*\.?\d+)/i;
const silenceEndRegex = /silence_end:\s*(?<end>[-+]?\d*\.?\d+)/i;

export function resolveFfprobe(ffmpegPath: string): string {
  const dir = path.dirname(ffmpegPath);
  if (dir) {
    const sibling = path.join(dir, process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe');
    return sibling;
  }
  return process.platform === 'win32' ? 'ffprobe.exe' : 'ffprobe';
}

export async function probeAsync(ffprobePath: string, videoPath: string, signal?: AbortSignal): Promise<MediaProbe> {
  const json = await runProcess(ffprobePath, ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', '-show_chapters', '-i', videoPath], {
    captureStdout: true, throwOnError: false, signal,
  });
  let duration = 0;
  let fps = 30;
  const chapters: FileChapter[] = [];
  try {
    const doc = JSON.parse(json || '{}');
    if (doc.format?.duration) duration = Number(doc.format.duration) || 0;
    if (Array.isArray(doc.streams)) {
      for (const s of doc.streams) {
        if (String(s.codec_type).toLowerCase() !== 'video') continue;
        fps = parseFrameRate(s.avg_frame_rate) ?? parseFrameRate(s.r_frame_rate) ?? fps;
        break;
      }
    }
    if (Array.isArray(doc.chapters)) {
      for (const c of doc.chapters) {
        const start = Number(c.start_time) || 0;
        const endRaw = Number(c.end_time);
        const end = Number.isFinite(endRaw) ? Math.max(start, endRaw) : start;
        const name = String(c.tags?.title ?? c.tags?.TITLE ?? '').trim();
        chapters.push({ startSeconds: start, endSeconds: end, name });
      }
    }
  } catch {}
  return { durationSeconds: duration, framesPerSecond: fps, chapters };
}

export async function detectAsync(opts: {
  ffmpegPath: string;
  videoPath: string;
  settings: CommercialBreakScanSettings;
  framesPerSecond: number;
  detectSilence: boolean;
  durationSeconds?: number;
  phase?: string;
  onProgress?: (p: ScanProgress) => void;
  signal?: AbortSignal;
}): Promise<{ black: TimeRange[]; silence: TimeRange[] }> {
  const settings = clampScanSettings(opts.settings);
  const blackMin = blackMinSeconds(settings, opts.framesPerSecond).toFixed(3).replace(/\.?0+$/, '');
  const pix = settings.blackPixThreshold.toFixed(3).replace(/\.?0+$/, '');
  const pic = settings.blackPictureRatio.toFixed(3).replace(/\.?0+$/, '');
  const vf = `blackdetect=d=${blackMin}:pix_th=${pix}:pic_th=${pic}`;
  const args: string[] = ['-hide_banner', '-nostats', '-progress', 'pipe:1', '-i', opts.videoPath];
  if (opts.detectSilence) {
    const noise = `${settings.silenceDb.toFixed(1).replace(/\.0$/, '')}dB`;
    const silenceMin = settings.silenceMinSeconds.toFixed(3).replace(/\.?0+$/, '');
    args.push('-vf', vf, '-af', `silencedetect=noise=${noise}:d=${silenceMin}`, '-f', 'null', '-');
  } else {
    args.push('-an', '-vf', vf, '-f', 'null', '-');
  }
  const durationSeconds = opts.durationSeconds ?? 0;
  const phase = opts.phase ?? '';
  const stderr = await runProcess(opts.ffmpegPath, args, {
    captureStdout: false, throwOnError: false, signal: opts.signal,
    onStdoutLine: (line) => reportFfmpegProgress(line, durationSeconds, phase, opts.onProgress),
  });
  opts.onProgress?.({ phase, fraction: 1, positionSeconds: durationSeconds, durationSeconds });
  return { black: parseBlack(stderr), silence: opts.detectSilence ? parseSilence(stderr) : [] };
}

export async function canWriteInPlace(videoPath: string): Promise<boolean> {
  try {
    const st = await fs.stat(videoPath);
    if (!st.isFile()) return false;
    const fh = await fs.open(videoPath, 'r+');
    await fh.close();
    return true;
  } catch { return false; }
}

export function supportsChapterRewrite(videoPath: string): boolean {
  const ext = path.extname(videoPath).toLowerCase();
  return ext === '.mkv' || ext === '.mp4' || ext === '.m4v';
}

export async function writeChaptersAsync(ffmpegPath: string, videoPath: string, chapters: FileChapter[], signal?: AbortSignal): Promise<void> {
  const dir = path.dirname(videoPath);
  const ext = path.extname(videoPath);
  const base = path.basename(videoPath, ext);
  const metaPath = path.join(dir, `${base}.channelflow-chapters.txt`);
  const tempPath = path.join(dir, `${base}.channelflow-tmp${ext}`);
  await fs.writeFile(metaPath, buildFfmetadata(chapters));
  try {
    await runProcess(ffmpegPath, ['-y', '-i', videoPath, '-i', metaPath, '-map_metadata', '1', '-map', '0', '-c', 'copy', tempPath], {
      captureStdout: false, throwOnError: true, signal,
    });
    await fs.rename(tempPath, videoPath);
  } finally {
    await fs.unlink(metaPath).catch(() => {});
    await fs.unlink(tempPath).catch(() => {});
  }
}

function parseBlack(log: string): TimeRange[] {
  const list: TimeRange[] = [];
  let m: RegExpExecArray | null;
  blackRegex.lastIndex = 0;
  while ((m = blackRegex.exec(log)) !== null) {
    const start = parseFloat(m.groups?.start ?? '');
    if (!Number.isFinite(start)) continue;
    let end = parseFloat(m.groups?.end ?? '');
    if (!Number.isFinite(end) || end < start) end = start;
    list.push({ startSeconds: start, endSeconds: end });
  }
  return list;
}

function parseSilence(log: string): TimeRange[] {
  const list: TimeRange[] = [];
  let open: number | null = null;
  for (const line of log.split('\n')) {
    const sm = line.match(silenceStartRegex);
    if (sm?.groups?.start) {
      const s = parseFloat(sm.groups.start);
      if (Number.isFinite(s)) open = s;
      continue;
    }
    const em = line.match(silenceEndRegex);
    if (em?.groups?.end && open !== null) {
      const e = parseFloat(em.groups.end);
      if (Number.isFinite(e)) { list.push({ startSeconds: open, endSeconds: Math.max(open, e) }); open = null; }
    }
  }
  return list;
}

function reportFfmpegProgress(line: string, durationSeconds: number, phase: string, onProgress?: (p: ScanProgress) => void) {
  if (!onProgress || !line) return;
  if (line.startsWith('out_time_us=')) {
    const raw = line.slice('out_time_us='.length).trim();
    if (raw === 'N/A') return;
    const us = Number(raw);
    if (!Number.isFinite(us) || us < 0) return;
    const position = us / 1_000_000;
    const fraction = durationSeconds > 0 ? Math.min(1, Math.max(0, position / durationSeconds)) : 0;
    onProgress({ phase, fraction, positionSeconds: position, durationSeconds });
    return;
  }
  if (line === 'progress=end') onProgress({ phase, fraction: 1, positionSeconds: durationSeconds, durationSeconds });
}

function parseFrameRate(value: unknown): number | null {
  if (typeof value !== 'string' || !value || value === '0/0') return null;
  const parts = value.split('/');
  if (parts.length === 2) {
    const num = Number(parts[0]); const den = Number(parts[1]);
    if (Number.isFinite(num) && Number.isFinite(den) && den !== 0) return num / den;
  }
  const fps = Number(value);
  return Number.isFinite(fps) ? fps : null;
}

async function runProcess(file: string, args: string[], opts: { captureStdout: boolean; throwOnError: boolean; signal?: AbortSignal; onStdoutLine?: (line: string) => void }): Promise<string> {
  return await new Promise<string>((resolve, reject) => {
    const child = spawn(file, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = ''; let stderr = '';
    child.stdout.on('data', (d) => {
      const text = d.toString();
      if (opts.captureStdout) stdout += text;
      for (const line of text.split(/\r?\n/)) if (line) opts.onStdoutLine?.(line);
    });
    child.stderr.on('data', (d) => { stderr += d.toString(); });
    child.on('error', reject);
    child.on('close', (code) => {
      const out = opts.captureStdout ? stdout : stderr;
      if (opts.throwOnError && code !== 0) {
        const trimmed = out.trim();
        reject(new Error(`ffmpeg exited ${code}${trimmed ? ': ' + trimmed.slice(-800) : ''}`));
        return;
      }
      resolve(out);
    });
    opts.signal?.addEventListener('abort', () => { try { child.kill('SIGKILL'); } catch {} }, { once: true });
  });
}
