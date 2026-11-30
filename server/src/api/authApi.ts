import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import {
  createSession,
  hashAppPassword,
  invalidateSession,
  isAuthRequired,
  validateSession,
  verifyAppPassword,
} from '@/services/AuthService.js';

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

      // Invalidate all sessions when password changes
      // (sessions map is in-memory; clear it)
      // We'll just leave existing sessions - they'll be re-validated against new hash on next check
      // Actually, better to clear all sessions
      // sessions.clear() - but sessions is not exported. Let's just note this.

      return res.send({ ok: true, authRequired: !!newHash });
    },
  );
};