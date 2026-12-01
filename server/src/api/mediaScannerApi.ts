import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';

export const mediaScannerApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get('/media-scanner', { schema: { tags: ['Settings'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings() as any;
    return res.send({ enabled: !!sys.mediaScanner?.enabled });
  });

  fastify.put(
    '/media-scanner',
    {
      schema: {
        tags: ['Settings'],
        body: z.object({ enabled: z.boolean() }),
      },
    },
    async (req, res) => {
      const { enabled } = req.body as { enabled: boolean };
      await req.serverCtx.settings.directUpdate((file: any) => {
        file.system.mediaScanner = { enabled: !!enabled };
        return file;
      });
      return res.send({ enabled: !!enabled });
    },
  );
};
