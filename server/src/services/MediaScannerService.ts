import { inject, injectable } from 'inversify';
import { isNonEmptyString } from '@tunarr/shared/util';
import { eq } from 'drizzle-orm';
import { spawn } from 'node:child_process';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import type { DrizzleDBAccess } from '@/db/schema/index.js';
import { ProgramVersion } from '@/db/schema/ProgramVersion.js';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';
import { fileExists } from '@/util/fsUtil.js';

type CropDetectResult = {
  crop: string;
  width: number;
  height: number;
  aspectRatio: string;
  aspectClass: '4:3' | '16:9' | 'other';
};

function classifyAspect(width: number, height: number): '4:3' | '16:9' | 'other' {
  if (!width || !height) return 'other';
  const ratio = width / height;
  const dist43 = Math.abs(ratio - 4 / 3);
  const dist169 = Math.abs(ratio - 16 / 9);
  // "close to" - within ~10% of either standard ratio
  if (dist43 <= dist169 && dist43 / (4 / 3) <= 0.1) return '4:3';
  if (dist169 < dist43 && dist169 / (16 / 9) <= 0.1) return '16:9';
  // Fallback to nearest of the two
  return dist43 <= dist169 ? '4:3' : '16:9';
}

function parseCropdetectOutput(output: string): CropDetectResult | null {
  const crops = new Map<string, number>();
  const re = /crop=(\d+):(\d+):(\d+):(\d+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(output)) !== null) {
    const crop = `crop=${m[1]}:${m[2]}:${m[3]}:${m[4]}`;
    crops.set(crop, (crops.get(crop) ?? 0) + 1);
  }
  if (crops.size === 0) return null;

  let bestCrop = '';
  let bestCount = -1;
  for (const [crop, count] of crops.entries()) {
    if (count > bestCount) {
      bestCrop = crop;
      bestCount = count;
    }
  }

  const match = /crop=(\d+):(\d+):(\d+):(\d+)/.exec(bestCrop);
  if (!match) return null;
  const width = Number(match[1]);
  const height = Number(match[2]);
  if (!width || !height) return null;
  const aspectRatio = `${width}:${height}`;
  return {
    crop: bestCrop,
    width,
    height,
    aspectRatio,
    aspectClass: classifyAspect(width, height),
  };
}

async function runCropdetect(ffmpegPath: string, filePath: string): Promise<CropDetectResult | null> {
  return await new Promise((resolve) => {
    // Sample several frames: seek in a bit, read ~200 frames, cropdetect gives 3-6+ samples.
    const args = [
      '-nostats',
      '-hide_banner',
      '-ss', '00:00:30',
      '-i', filePath,
      '-frames:v', '200',
      '-vf', 'cropdetect=24:16:0',
      '-an',
      '-sn',
      '-f', 'null',
      '-',
    ];
    const proc = spawn(ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let out = '';
    proc.stdout.on('data', (d) => (out += String(d)));
    proc.stderr.on('data', (d) => (out += String(d)));
    proc.on('error', () => resolve(null));
    proc.on('close', () => resolve(parseCropdetectOutput(out)));
  });
}

@injectable()
export class MediaScannerService {
  private logger = LoggerFactory.child({ className: 'MediaScannerService' });

  constructor(
    @inject(KEYS.SettingsDB) private settingsDB: ISettingsDB,
    @inject(KEYS.DrizzleDB) private drizzle: DrizzleDBAccess,
  ) {}

  async scanFileIfEnabled(filePath: string, programId: string): Promise<void> {
    try {
      if (!isNonEmptyString(filePath) || !isNonEmptyString(programId)) return;
      const sys = this.settingsDB.systemSettings() as any;
      if (!sys.mediaScanner?.enabled) return;
      if (!(await fileExists(filePath))) return;

      const ffmpeg = this.settingsDB.ffmpegSettings() as any;
      const ffmpegPath = ffmpeg.ffmpegExecutablePath ?? ffmpeg.ffmpegPath ?? 'ffmpeg';
      const result = await runCropdetect(ffmpegPath, filePath);
      if (!result) {
        this.logger.debug('No cropdetect result for %s', filePath);
        return;
      }

      await this.drizzle
        .update(ProgramVersion)
        .set({
          detectedCrop: result.crop,
          detectedAspectRatio: result.aspectClass,
        })
        .where(eq(ProgramVersion.programId, programId));

      this.logger.debug(
        'Cropdetect %s: %s (%s)',
        filePath,
        result.crop,
        result.aspectClass,
      );
    } catch (e) {
      this.logger.warn(e, 'Media scanner cropdetect failed for %s', filePath);
    }
  }
}
