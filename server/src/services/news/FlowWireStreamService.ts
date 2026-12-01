import { injectable } from 'inversify';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';

const logger = LoggerFactory.child({ className: 'FlowWireStreamService' });

export function isFlowWireChannel(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('flowwire') || n.includes('flow wire');
}

type HlsEntry = { dir: string; playlistPath: string; process: ChildProcessByStdio<null, Readable, Readable>; lastAccess: number; videoPath: string };

@injectable()
export class FlowWireStreamService {
  private hlsStreams = new Map<string, HlsEntry>();

  createMpegTsLoop(opts: { ffmpegPath: string; videoPath: string }): ChildProcessByStdio<null, Readable, Readable> {
    const args = [
      '-hide_banner', '-loglevel', 'warning',
      '-stream_loop', '-1', '-re', '-i', opts.videoPath,
      '-c', 'copy',
      '-f', 'mpegts', 'pipe:1',
    ];
    logger.info({ videoPath: opts.videoPath }, 'Starting FlowWire MPEGTS loop');
    return spawn(opts.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  }

  createPlaceholderMpegTs(opts: { ffmpegPath: string; message: string }): ChildProcessByStdio<null, Readable, Readable> {
    const msg = opts.message.replace(/:/g, '\\:').replace(/'/g, "\\'");
    const args = [
      '-hide_banner', '-loglevel', 'warning', '-re',
      '-f', 'lavfi', '-i', 'color=c=0x101010:s=1280x720:r=30',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
      '-vf', `drawtext=text='FlowWire News':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=(h-text_h)/2-30,drawtext=text='${msg}':fontcolor=0xcccccc:fontsize=28:x=(w-text_w)/2:y=(h-text_h)/2+30`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p',
      '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
      '-f', 'mpegts', 'pipe:1',
    ];
    return spawn(opts.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
  }

  async getOrCreateHls(opts: { channelId: string; ffmpegPath: string; videoPath: string }): Promise<HlsEntry> {
    const existing = this.hlsStreams.get(opts.channelId);
    if (existing && existing.process.exitCode === null && existing.videoPath === opts.videoPath) {
      existing.lastAccess = Date.now();
      return existing;
    }
    if (existing) {
      this.hlsStreams.delete(opts.channelId);
      try { existing.process.kill('SIGKILL'); } catch {}
      await fs.rm(existing.dir, { recursive: true, force: true }).catch(() => {});
    }

    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flowwire-hls-'));
    const playlistPath = path.join(dir, 'index.m3u8');
    const segmentPath = path.join(dir, 'seg_%05d.ts');
    const args = [
      '-hide_banner', '-loglevel', 'warning',
      '-stream_loop', '-1', '-re', '-i', opts.videoPath,
      '-c', 'copy',
      '-f', 'hls',
      '-hls_time', '4',
      '-hls_list_size', '10',
      '-hls_flags', 'delete_segments+append_list+omit_endlist+program_date_time',
      '-hls_segment_filename', segmentPath,
      playlistPath,
    ];
    logger.info({ channelId: opts.channelId, videoPath: opts.videoPath }, 'Starting FlowWire HLS loop');
    const proc = spawn(opts.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    proc.on('exit', (code) => logger.info({ channelId: opts.channelId, code }, 'FlowWire HLS ffmpeg exited'));
    const entry: HlsEntry = { dir, playlistPath, process: proc, lastAccess: Date.now(), videoPath: opts.videoPath };
    this.hlsStreams.set(opts.channelId, entry);
    return entry;
  }

  async getOrCreatePlaceholderHls(opts: { channelId: string; ffmpegPath: string; message: string }): Promise<HlsEntry> {
    const key = opts.channelId + ':placeholder';
    const existing = this.hlsStreams.get(key);
    if (existing && existing.process.exitCode === null) {
      existing.lastAccess = Date.now();
      return existing;
    }
    if (existing) {
      this.hlsStreams.delete(key);
      try { existing.process.kill('SIGKILL'); } catch {}
      await fs.rm(existing.dir, { recursive: true, force: true }).catch(() => {});
    }
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'flowwire-hls-'));
    const playlistPath = path.join(dir, 'index.m3u8');
    const segmentPath = path.join(dir, 'seg_%05d.ts');
    const msg = opts.message.replace(/:/g, '\\:').replace(/'/g, "\\'");
    const args = [
      '-hide_banner', '-loglevel', 'warning', '-re',
      '-f', 'lavfi', '-i', 'color=c=0x101010:s=1280x720:r=30',
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
      '-vf', `drawtext=text='FlowWire News':fontcolor=white:fontsize=48:x=(w-text_w)/2:y=(h-text_h)/2-30,drawtext=text='${msg}':fontcolor=0xcccccc:fontsize=28:x=(w-text_w)/2:y=(h-text_h)/2+30`,
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p',
      '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
      '-f', 'hls',
      '-hls_time', '4', '-hls_list_size', '10',
      '-hls_flags', 'delete_segments+append_list+omit_endlist+program_date_time',
      '-hls_segment_filename', segmentPath,
      playlistPath,
    ];
    const proc = spawn(opts.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    const entry: HlsEntry = { dir, playlistPath, process: proc, lastAccess: Date.now(), videoPath: '' };
    this.hlsStreams.set(key, entry);
    return entry;
  }

  getHlsDir(channelId: string): string | null {
    const entry = this.hlsStreams.get(channelId) ?? this.hlsStreams.get(channelId + ':placeholder');
    if (!entry) return null;
    entry.lastAccess = Date.now();
    return entry.dir;
  }
}
