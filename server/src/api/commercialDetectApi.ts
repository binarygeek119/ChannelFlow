import { z } from 'zod/v4';
import { DefaultCommercialDetectSettings } from '@tunarr/types';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { detectCommercials } from '@/services/commercialDetect/CommercialSpotDetector.js';
import { defaultCommercialBreakScanSettings } from '@/services/commercialDetect/types.js';
import * as FfmpegTools from '@/services/commercialDetect/FfmpegTools.js';

const CommercialDetectBody = z.object({
  enabled: z.boolean().optional(),
  writeChaptersToFiles: z.boolean().optional(),
  applyToMovies: z.boolean().optional(),
  applyToTvShows: z.boolean().optional(),
  silenceDb: z.number().optional(),
  silenceMinSeconds: z.number().optional(),
  blackPixThreshold: z.number().optional(),
  blackPictureRatio: z.number().optional(),
  blackMinFrames: z.number().int().optional(),
  confidencePercent: z.number().int().optional(),
  minGapSeconds: z.number().int().optional(),
});

function normalizeSettings(input: unknown) {
  const body = (input ?? {}) as Record<string, unknown>;
  return {
    ...DefaultCommercialDetectSettings,
    ...body,
    enabled: typeof body.enabled === 'boolean' ? body.enabled : DefaultCommercialDetectSettings.enabled,
    writeChaptersToFiles:
      typeof body.writeChaptersToFiles === 'boolean'
        ? body.writeChaptersToFiles
        : DefaultCommercialDetectSettings.writeChaptersToFiles,
    applyToMovies:
      typeof body.applyToMovies === 'boolean'
        ? body.applyToMovies
        : DefaultCommercialDetectSettings.applyToMovies,
    applyToTvShows:
      typeof body.applyToTvShows === 'boolean'
        ? body.applyToTvShows
        : DefaultCommercialDetectSettings.applyToTvShows,
  };
}

export const commercialDetectApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get(
    '/commercial-detect',
    { schema: { tags: ['CommercialDetect'] } },
    async (req, res) => {
      const sys = req.serverCtx.settings.systemSettings() as any;
      return res.send({ settings: normalizeSettings(sys.commercialDetect) });
    },
  );

  fastify.put(
    '/commercial-detect',
    { schema: { tags: ['CommercialDetect'], body: CommercialDetectBody } },
    async (req, res) => {
      const next = normalizeSettings(req.body);
      await req.serverCtx.settings.directUpdate((file: any) => {
        file.system.commercialDetect = next;
        return file;
      });
      return res.send({ settings: next });
    },
  );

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
