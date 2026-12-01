import { inject, injectable } from 'inversify';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import fs from 'node:fs/promises';
import path from 'node:path';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';
import { getEnabledAiProviders } from './NewsAiHelper.js';

const execFileAsync = promisify(execFile);
const logger = LoggerFactory.child({ className: 'NewsTtsService' });

function chunk(text: string, maxChars = 600): string[] {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) return [];
  const out: string[] = [];
  let remaining = clean;
  while (remaining.length > 0) {
    if (remaining.length <= maxChars) { out.push(remaining); break; }
    const window = remaining.slice(0, maxChars);
    let split = Math.max(window.lastIndexOf('. '), window.lastIndexOf('? '), window.lastIndexOf('! '), window.lastIndexOf(' '));
    if (split < 40) split = maxChars;
    out.push(remaining.slice(0, split).trim());
    remaining = remaining.slice(split).trim();
  }
  return out.filter(Boolean);
}

async function tryAiTts(settingsDB: ISettingsDB, text: string, outPath: string): Promise<boolean> {
  const providers = getEnabledAiProviders(settingsDB);
  for (const p of providers) {
    try {
      const baseUrl = (p.baseUrl ?? '').trim().replace(/\/+$/, '');
      const headers: Record<string, string> = { 'content-type': 'application/json' };
      if (p.apiKey && !p.ollama) headers.authorization = `Bearer ${p.apiKey}`;
      const model = p.ttsModel || 'tts-1';
      const voice = p.ttsVoice || 'alloy';
      const res = await fetch(`${baseUrl}/audio/speech`, {
        method: 'POST',
        headers,
        body: JSON.stringify({ model, voice, input: text.slice(0, 4096), format: 'mp3' }),
        signal: AbortSignal.timeout(45000),
      });
      if (!res.ok) continue;
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length < 1000) continue;
      await fs.writeFile(outPath, buf);
      return true;
    } catch {}
  }
  return false;
}

async function tryEspeak(text: string, outPath: string): Promise<boolean> {
  const wav = outPath.replace(/\.mp3$/i, '.wav');
  for (const bin of ['espeak-ng', 'espeak']) {
    try {
      await execFileAsync(bin, ['-v', 'en-us', '-s', '160', '-w', wav, text], { timeout: 120000 });
      await execFileAsync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '64k', outPath], { timeout: 120000 });
      await fs.rm(wav, { force: true }).catch(() => {});
      const st = await fs.stat(outPath).catch(() => null);
      if (st && st.size > 1000) return true;
    } catch {
      await fs.rm(wav, { force: true }).catch(() => {});
    }
  }
  return false;
}

@injectable()
export class NewsTtsService {
  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {}

  async synthesize(script: string, workDir: string): Promise<string | null> {
    const text = script.replace(/\s+/g, ' ').trim();
    if (!text) return null;
    await fs.mkdir(workDir, { recursive: true });
    const outPath = path.join(workDir, 'speech.mp3');

    // Try AI TTS in chunks and concat
    const parts: string[] = [];
    const chunksArr = chunk(text, 1200);
    let aiOk = true;
    for (let i = 0; i < chunksArr.length; i++) {
      const partPath = path.join(workDir, `speech-${i}.mp3`);
      const ok = await tryAiTts(this.settingsDB, chunksArr[i]!, partPath);
      if (!ok) { aiOk = false; break; }
      parts.push(partPath);
    }
    if (aiOk && parts.length > 0) {
      if (parts.length === 1) {
        await fs.copyFile(parts[0]!, outPath);
      } else {
        const listPath = path.join(workDir, 'speech-concat.txt');
        await fs.writeFile(listPath, parts.map((p) => `file '${p.replace(/'/g, "'\\''")}'`).join('\n'));
        await execFileAsync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-f', 'concat', '-safe', '0', '-i', listPath, '-c:a', 'libmp3lame', '-b:a', '64k', outPath], { timeout: 120000 });
      }
      for (const p of parts) await fs.rm(p, { force: true }).catch(() => {});
      return outPath;
    }
    for (const p of parts) await fs.rm(p, { force: true }).catch(() => {});

    // Fallback: espeak-ng
    if (await tryEspeak(text, outPath)) return outPath;

    logger.warn('No TTS engine available (AI /audio/speech or espeak-ng); news bulletin will be silent');
    return null;
  }

  async probeDurationSeconds(filePath: string): Promise<number> {
    try {
      const ffmpegSettings = this.settingsDB.ffmpegSettings() as any;
      const ffprobe = (ffmpegSettings.ffprobeExecutablePath ?? ffmpegSettings.ffprobePath ?? 'ffprobe') as string;
      const { stdout } = await execFileAsync(ffprobe, ['-v', 'error', '-show_entries', 'format=duration', '-of', 'default=noprint_wrappers=1:nokey=1', filePath], { timeout: 30000 });
      const v = parseFloat(stdout.trim());
      return Number.isFinite(v) ? v : 0;
    } catch {
      return 0;
    }
  }
}
