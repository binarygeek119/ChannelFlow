import { inject, injectable } from 'inversify';
import { isNonEmptyString } from '@tunarr/shared/util';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';
import { detectCommercials } from './commercialDetect/CommercialSpotDetector.js';
import { defaultCommercialBreakScanSettings } from './commercialDetect/types.js';
import * as FfmpegTools from './commercialDetect/FfmpegTools.js';
import { fileExists } from '@/util/fsUtil.js';

@injectable()
export class CommercialDetectService {
  private logger = LoggerFactory.child({ className: 'CommercialDetectService' });

  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {}

  async scanFileIfEnabled(
    filePath: string,
    mediaType: 'movie' | 'episode',
  ): Promise<void> {
    try {
      if (!isNonEmptyString(filePath)) return;
      const sys = this.settingsDB.systemSettings();
      const cfg = (sys as any).commercialDetect;
      if (!cfg?.enabled) return;
      if (mediaType === 'movie' && !cfg.applyToMovies) return;
      if (mediaType === 'episode' && !cfg.applyToTvShows) return;
      if (!(await fileExists(filePath))) return;

      const ffmpeg = this.settingsDB.ffmpegSettings() as any;
      const ffmpegPath = ffmpeg.ffmpegExecutablePath ?? ffmpeg.ffmpegPath ?? 'ffmpeg';
      const ffprobePath = ffmpeg.ffprobeExecutablePath ?? ffmpeg.ffprobePath ?? undefined;
      const settings = {
        ...defaultCommercialBreakScanSettings(),
        scanEnabled: true,
        writeChaptersToFiles: !!cfg.writeChaptersToFiles,
        silenceDb: Number(cfg.silenceDb),
        silenceMinSeconds: Number(cfg.silenceMinSeconds),
        blackPixThreshold: Number(cfg.blackPixThreshold),
        blackPictureRatio: Number(cfg.blackPictureRatio),
        blackMinFrames: Number(cfg.blackMinFrames),
        confidencePercent: Number(cfg.confidencePercent),
        minGapSeconds: Number(cfg.minGapSeconds),
      };

      this.logger.info('Scanning %s for commercial breaks (%s)', filePath, mediaType);
      const result = await detectCommercials({
        videoPath: filePath,
        ffmpegPath,
        ffprobePath,
        settings,
      });

      if (settings.writeChaptersToFiles && result.accepted.length > 0 && FfmpegTools.supportsChapterRewrite(filePath)) {
        const canWrite = await FfmpegTools.canWriteInPlace(filePath);
        if (canWrite) {
          const chapters = [
            ...result.probe.chapters.filter((c) => !/^break(?:\s+\d+)?$/i.test(c.name.trim())),
            ...result.accepted.map((a) => ({ startSeconds: a.atSeconds, endSeconds: a.atSeconds, name: a.name })),
          ];
          await FfmpegTools.writeChaptersAsync(ffmpegPath, filePath, chapters);
          this.logger.info('Wrote %d commercial break chapters to %s', result.accepted.length, filePath);
        }
      } else {
        this.logger.debug('Commercial detect for %s: %s (%d accepted)', filePath, result.disposition, result.accepted.length);
      }
    } catch (e) {
      this.logger.warn(e, 'Commercial detect failed for %s', filePath);
    }
  }
}
