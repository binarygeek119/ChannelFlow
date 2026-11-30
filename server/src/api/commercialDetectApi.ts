import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { detectCommercials } from '@/services/commercialDetect/CommercialSpotDetector.js';
import { defaultCommercialBreakScanSettings } from '@/services/commercialDetect/types.js';
import * as FfmpegTools from '@/services/commercialDetect/FfmpegTools.js';

export const commercialDetectApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.post(
    '/commercial-detect/scan',
    {
      schema: {
        tags: ['CommercialDetect'],
        body: z.object({
          path: z.string(),
          writeChapters: z.boolean().optional(),
          settings: z
            .object({
              silenceDb: z.number().optional(),
              silenceMinSeconds: z.number().optional(),
              blackPixThreshold: z.number().optional(),
              blackPictureRatio: z.number().optional(),
              blackMinFrames: z.number().optional(),
              confidencePercent: z.number().optional(),
              minGapSeconds: z.number().optional(),
            })
            .optional(),
        }),
      },
    },
    async (req, res) => {
      const ffmpeg = req.serverCtx.settings.ffmpegSettings();
      const ffmpegPath = (ffmpeg as any).ffmpegExecutablePath ?? (ffmpeg as any).ffmpegPath ?? 'ffmpeg';
      const ffprobePath = (ffmpeg as any).ffprobeExecutablePath ?? (ffmpeg as any).ffprobePath ?? undefined;
      const settings = { ...defaultCommercialBreakScanSettings(), ...(req.body.settings ?? {}), scanEnabled: true, writeChaptersToFiles: !!req.body.writeChapters };

      const result = await detectCommercials({
        videoPath: req.body.path,
        ffmpegPath,
        ffprobePath,
        settings,
      });

      if (req.body.writeChapters && result.accepted.length > 0 && FfmpegTools.supportsChapterRewrite(req.body.path)) {
        const canWrite = await FfmpegTools.canWriteInPlace(req.body.path);
        if (canWrite) {
          const chapters = [
            ...result.probe.chapters.filter((c) => !/^break(?:\s+\d+)?$/i.test(c.name.trim())),
            ...result.accepted.map((a) => ({ startSeconds: a.atSeconds, endSeconds: a.atSeconds, name: a.name })),
          ];
          await FfmpegTools.writeChaptersAsync(ffmpegPath, req.body.path, chapters);
        }
      }

      return res.send({
        disposition: result.disposition,
        durationSeconds: result.probe.durationSeconds,
        expectedCount: result.expectedCount,
        usedBlackOnlyRetry: result.usedBlackOnlyRetry,
        accepted: result.accepted.map((c) => ({ name: c.name, atSeconds: c.atSeconds, confidence: c.confidence })),
        candidates: result.candidates.map((c) => ({ atSeconds: c.atSeconds, confidence: c.confidence, inEligibleWindow: c.inEligibleWindow, meetsThreshold: c.meetsThreshold, accepted: c.accepted, name: c.name })),
      });
    },
  );
};
