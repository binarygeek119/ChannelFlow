import { injectable } from 'inversify';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';

const logger = LoggerFactory.child({ className: 'WeatherStarStreamService' });

export function isWeatherStarChannel(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('weatherstar') || n.includes('weather star');
}

export function weatherStarVariant(name: string): 'ws3kp' | 'ws4kp' {
  const n = name.toLowerCase();
  return n.includes('3000') || n.includes('ws3') ? 'ws3kp' : 'ws4kp';
}

type HlsEntry = { dir: string; playlistPath: string; process: ChildProcessByStdio<null, Readable, Readable>; lastAccess: number };

@injectable()
export class WeatherStarStreamService {
  private hlsStreams = new Map<string, HlsEntry>();

  createMpegTsStream(opts: {
    ffmpegPath: string;
    channelName: string;
    width?: number;
    height?: number;
  }): ChildProcessByStdio<null, Readable, Readable> {
    const w = opts.width ?? 1280;
    const h = opts.height ?? 720;
    const variant = weatherStarVariant(opts.channelName);
    const label = variant === 'ws3kp' ? 'WeatherStar 3000+' : 'WeatherStar 4000+';
    const safeLabel = label.replace(/:/g, '\\:').replace(/'/g, "\\'");
    const safeName = opts.channelName.replace(/:/g, '\\:').replace(/'/g, "\\'");
    // Native placeholder stream: branded WeatherStar slide. Full ws3kp/ws4kp renderer to be layered in.
    const vf = [
      `drawtext=text='${safeLabel}':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=(h-text_h)/2-40`,
      `drawtext=text='${safeName}':fontcolor=0xcccccc:fontsize=28:x=(w-text_w)/2:y=(h-text_h)/2+20`,
      `drawtext=text='Live weather stream initializing...':fontcolor=0xaaaaaa:fontsize=24:x=(w-text_w)/2:y=(h-text_h)/2+70`,
    ].join(',');

    const args = [
      '-hide_banner', '-loglevel', 'warning',
      '-re',
      '-f', 'lavfi', '-i', `color=c=#0b1d3a:s=${w}x${h}:r=30`,
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
      '-vf', vf,
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p',
      '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
      '-f', 'mpegts', 'pipe:1',
    ];

    logger.info({ channelName: opts.channelName, variant }, 'Starting WeatherStar MPEGTS stream');
    return spawn(opts.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  }

  async getOrCreateHls(opts: {
    channelId: string;
    ffmpegPath: string;
    channelName: string;
    width?: number;
    height?: number;
  }): Promise<HlsEntry> {
    const existing = this.hlsStreams.get(opts.channelId);
    if (existing && existing.process.exitCode === null) {
      existing.lastAccess = Date.now();
      return existing;
    }
    if (existing) {
      this.hlsStreams.delete(opts.channelId);
      await fs.rm(existing.dir, { recursive: true, force: true }).catch(() => {});
    }

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'weatherstar-hls-'));
    const playlistPath = path.join(dir, 'index.m3u8');
    const segmentPath = path.join(dir, 'seg_%05d.ts');
    const w = opts.width ?? 1280;
    const h = opts.height ?? 720;
    const variant = weatherStarVariant(opts.channelName);
    const label = variant === 'ws3kp' ? 'WeatherStar 3000+' : 'WeatherStar 4000+';
    const safeLabel = label.replace(/:/g, '\\:').replace(/'/g, "\\'");
    const safeName = opts.channelName.replace(/:/g, '\\:').replace(/'/g, "\\'");
    const vf = [
      `drawtext=text='${safeLabel}':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=(h-text_h)/2-40`,
      `drawtext=text='${safeName}':fontcolor=0xcccccc:fontsize=28:x=(w-text_w)/2:y=(h-text_h)/2+20`,
      `drawtext=text='Live weather stream initializing...':fontcolor=0xaaaaaa:fontsize=24:x=(w-text_w)/2:y=(h-text_h)/2+70`,
    ].join(',');

    const args = [
      '-hide_banner', '-loglevel', 'warning',
      '-re',
      '-f', 'lavfi', '-i', `color=c=#0b1d3a:s=${w}x${h}:r=30`,
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
      '-vf', vf,
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p',
      '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
      '-f', 'hls',
      '-hls_time', '4',
      '-hls_list_size', '10',
      '-hls_flags', 'delete_segments+append_list+omit_endlist+program_date_time',
      '-hls_segment_filename', segmentPath,
      playlistPath,
    ];

    logger.info({ channelName: opts.channelName, variant, dir }, 'Starting WeatherStar HLS stream');
    const proc = spawn(opts.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    proc.on('exit', (code) => logger.info({ channelId: opts.channelId, code }, 'WeatherStar HLS ffmpeg exited'));
    const entry: HlsEntry = { dir, playlistPath, process: proc, lastAccess: Date.now() };
    this.hlsStreams.set(opts.channelId, entry);
    return entry;
  }

  getHlsDir(channelId: string): string | null {
    const entry = this.hlsStreams.get(channelId);
    if (!entry) return null;
    entry.lastAccess = Date.now();
    return entry.dir;
  }
}
