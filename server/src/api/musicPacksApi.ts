import { z } from 'zod/v4';
import { container } from '@/container.js';
import { MusicPackService } from '@/services/MusicPackService.js';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';

export const musicPacksApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get(
    '/music-packs',
    { schema: { tags: ['MusicPacks'] } },
    async (_req, res) => {
      const svc = container.get(MusicPackService);
      return res.send({ packs: await svc.listPacks() });
    },
  );

  fastify.post(
    '/music-packs/:id/download',
    {
      schema: {
        tags: ['MusicPacks'],
        params: z.object({ id: z.string() }),
      },
    },
    async (req, res) => {
      const svc = container.get(MusicPackService);
      try {
        await svc.download(req.params.id);
        return res.send({ packs: await svc.listPacks() });
      } catch (e) {
        return res.status(400).send({ error: e instanceof Error ? e.message : String(e) });
      }
    },
  );

  fastify.delete(
    '/music-packs/:id',
    {
      schema: {
        tags: ['MusicPacks'],
        params: z.object({ id: z.string() }),
      },
    },
    async (req, res) => {
      const svc = container.get(MusicPackService);
      try {
        await svc.delete(req.params.id);
        return res.send({ packs: await svc.listPacks() });
      } catch (e) {
        return res.status(400).send({ error: e instanceof Error ? e.message : String(e) });
      }
    },
  );
};
