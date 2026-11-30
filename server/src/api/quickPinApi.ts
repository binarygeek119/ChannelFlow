import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import {
  DEFAULT_QUICK_PIN_SERVER,
  buildQuickPinPayload,
  deliverQuickPin,
  encryptQuickPinPayload,
  isPrimaryLocalRequest,
  isValidQuickPin,
} from '@/services/QuickPinService.js';

const QuickPinConfigResponseSchema = z.object({
  pinServerUrl: z.string(),
  localUrl: z.string(),
  publicUrl: z.string(),
});

const QuickPinPairRequestSchema = z.object({
  pin: z.string(),
});

export const quickPinApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get(
    '/quickpin',
    {
      schema: {
        tags: ['Quick Pin'],
        response: {
          200: QuickPinConfigResponseSchema,
        },
      },
    },
    async (req, res) => {
      const system = req.serverCtx.settings.systemSettings();
      const quickPin = system.quickPin ?? {
        pinServerUrl: DEFAULT_QUICK_PIN_SERVER,
        localUrl: '',
        publicUrl: '',
      };
      return res.send(quickPin);
    },
  );

  fastify.put(
    '/quickpin',
    {
      schema: {
        tags: ['Quick Pin'],
        body: QuickPinConfigResponseSchema.partial(),
        response: {
          200: QuickPinConfigResponseSchema,
        },
      },
    },
    async (req, res) => {
      await req.serverCtx.settings.directUpdate((file) => {
        file.system.quickPin = {
          pinServerUrl:
            req.body.pinServerUrl?.trim() ||
            file.system.quickPin?.pinServerUrl ||
            DEFAULT_QUICK_PIN_SERVER,
          localUrl:
            req.body.localUrl !== undefined
              ? req.body.localUrl.trim()
              : file.system.quickPin?.localUrl ?? '',
          publicUrl:
            req.body.publicUrl !== undefined
              ? req.body.publicUrl.trim()
              : file.system.quickPin?.publicUrl ?? '',
        };
        return file;
      });
      const system = req.serverCtx.settings.systemSettings();
      return res.send(
        system.quickPin ?? {
          pinServerUrl: DEFAULT_QUICK_PIN_SERVER,
          localUrl: '',
          publicUrl: '',
        },
      );
    },
  );

  fastify.post(
    '/quickpin/pair',
    {
      schema: {
        tags: ['Quick Pin'],
        body: QuickPinPairRequestSchema,
        response: {
          200: z.object({
            delivered: z.boolean(),
            server: z.string(),
          }),
          400: z.object({
            error: z.string(),
          }),
        },
      },
    },
    async (req, res) => {
      const pin = req.body.pin;
      if (!isValidQuickPin(pin)) {
        return res.status(400).send({ error: 'enter the 8-character PIN shown on the app' });
      }

      const system = req.serverCtx.settings.systemSettings();
      const quickPin = system.quickPin ?? {
        pinServerUrl: DEFAULT_QUICK_PIN_SERVER,
        localUrl: '',
        publicUrl: '',
      };

      if (!quickPin.localUrl.trim() && !quickPin.publicUrl.trim()) {
        return res.status(400).send({
          error: 'set a local or public URL in Quick Pin settings before pairing',
        });
      }

      const requestHost = req.headers.host;
      const primaryLocal = isPrimaryLocalRequest({
        requestHost: Array.isArray(requestHost) ? requestHost[0] : requestHost,
        localBaseUrl: quickPin.localUrl,
      });

      const payload = buildQuickPinPayload({
        localBaseUrl: quickPin.localUrl,
        publicBaseUrl: quickPin.publicUrl,
        primaryLocal,
      });
      const plaintext = Buffer.from(JSON.stringify(payload), 'utf8');
      const ciphertext = encryptQuickPinPayload(pin, plaintext);

      try {
        const delivered = await deliverQuickPin({
          server: quickPin.pinServerUrl || DEFAULT_QUICK_PIN_SERVER,
          pin,
          ciphertext,
        });
        return res.send({
          delivered,
          server: quickPin.pinServerUrl || DEFAULT_QUICK_PIN_SERVER,
        });
      } catch (e) {
        const message = e instanceof Error ? e.message : 'failed to deliver PIN';
        return res.status(400).send({ error: message });
      }
    },
  );
};
