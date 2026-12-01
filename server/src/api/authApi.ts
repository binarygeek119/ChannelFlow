import fs from 'node:fs/promises';
import path from 'node:path';
import crypto from 'node:crypto';
import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { globalOptions } from '@/globals.js';
import {
  clearAllSessions,
  createSession,
  hashAppPassword,
  invalidateSession,
  isAuthRequired,
  validateSession,
  verifyAppPassword,
} from '@/services/AuthService.js';

const RESET_PIN_FILE = 'app-password-reset.txt';

function resetPinPath() {
  return path.join(globalOptions().databaseDirectory, RESET_PIN_FILE);
}

function generatePin(): string {
  return crypto.randomInt(100000, 1000000).toString();
}

function safeEqual(a: string, b: string): boolean {
  const aBuf = Buffer.from(a);
  const bBuf = Buffer.from(b);
  if (aBuf.length !== bBuf.length) return false;
  return crypto.timingSafeEqual(aBuf, bBuf);
}

export const authApi: RouterPluginAsyncCallback = async (fastify) => {
  // Status
  fastify.get('/auth/status', { schema: { tags: ['Auth'] } }, async (req, res) => {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '';
    const settings = req.serverCtx.settings.systemSettings();
    const required = isAuthRequired((settings as any).appAuth?.passwordHash);
    const authenticated = required ? validateSession(token) : true;
    return res.send({ authRequired: required, authenticated });
  });

  // Login
  fastify.post(
    '/auth/login',
    {
      schema: {
        tags: ['Auth'],
        body: z.object({ password: z.string() }),
      },
    },
    async (req, res) => {
      const settings = req.serverCtx.settings.systemSettings();
      const hash = (settings as any).appAuth?.passwordHash ?? '';
      if (!hash) {
        return res.status(400).send({ error: 'No app password is set' });
      }
      const { password } = req.body as { password: string };
      if (!verifyAppPassword(password, hash)) {
        return res.status(401).send({ error: 'Invalid password' });
      }
      const token = createSession((settings as any).appAuth?.sessionExpiryHours ?? 24);
      return res.send({ token });
    },
  );

  // Logout
  fastify.post('/auth/logout', { schema: { tags: ['Auth'] } }, async (req, res) => {
    const token = req.headers.authorization?.replace(/^Bearer\s+/i, '') ?? '';
    invalidateSession(token);
    return res.send({ ok: true });
  });

  // Set/change/remove password
  fastify.put(
    '/auth/password',
    {
      schema: {
        tags: ['Auth'],
        body: z.object({
          currentPassword: z.string().optional(),
          newPassword: z.string(),
        }),
      },
    },
    async (req, res) => {
      const { currentPassword, newPassword } = req.body as { currentPassword?: string; newPassword: string };
      const settings = req.serverCtx.settings.systemSettings();
      const currentHash = (settings as any).appAuth?.passwordHash ?? '';

      // If password is already set, require current password
      if (currentHash) {
        if (!currentPassword || !verifyAppPassword(currentPassword, currentHash)) {
          return res.status(401).send({ error: 'Current password is incorrect' });
        }
      }

      const newHash = newPassword.trim() ? hashAppPassword(newPassword) : '';
      await req.serverCtx.settings.directUpdate((file: any) => {
        if (!file.system.appAuth) {
          file.system.appAuth = { passwordHash: '', sessionExpiryHours: 24 };
        }
        file.system.appAuth.passwordHash = newHash;
        return file;
      });

      // Invalidate all sessions when password changes or is removed.
      clearAllSessions();

      return res.send({ ok: true, authRequired: !!newHash });
    },
  );

  // Generate a local reset PIN file. Never returns the PIN.
  fastify.post(
    '/auth/password/reset-file',
    {
      schema: {
        tags: ['Auth'],
        response: {
          200: z.object({ ok: z.boolean(), path: z.string() }),
        },
      },
    },
    async (_req, res) => {
      const pin = generatePin();
      const filePath = resetPinPath();
      await fs.mkdir(path.dirname(filePath), { recursive: true });
      await fs.writeFile(filePath, `${pin}\n`, { mode: 0o600 });
      try {
        await fs.chmod(filePath, 0o600);
      } catch {
        // Best-effort on platforms/filesystems that don't support chmod.
      }
      return res.send({ ok: true, path: filePath });
    },
  );

  // Reset password using local PIN file. Removes password on success.
  fastify.post(
    '/auth/password/reset',
    {
      schema: {
        tags: ['Auth'],
        body: z.object({ pin: z.string() }),
        response: {
          200: z.object({ ok: z.boolean(), authRequired: z.boolean() }),
          400: z.object({ error: z.string() }),
          401: z.object({ error: z.string() }),
        },
      },
    },
    async (req, res) => {
      const { pin } = req.body as { pin: string };
      const filePath = resetPinPath();
      let storedPin: string;
      try {
        storedPin = (await fs.readFile(filePath, 'utf8')).trim();
      } catch {
        return res.status(400).send({
          error:
            'No reset PIN file found. Generate one from App Password settings while signed in.',
        });
      }

      if (!storedPin || !safeEqual(pin.trim(), storedPin)) {
        return res.status(401).send({ error: 'Invalid reset PIN' });
      }

      await req.serverCtx.settings.directUpdate((file: any) => {
        if (!file.system.appAuth) {
          file.system.appAuth = { passwordHash: '', sessionExpiryHours: 24 };
        }
        file.system.appAuth.passwordHash = '';
        return file;
      });

      clearAllSessions();
      try {
        await fs.unlink(filePath);
      } catch {
        // Best-effort cleanup.
      }

      return res.send({ ok: true, authRequired: false });
    },
  );
};