import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { DefaultEmergencySettings, type EmergencySettings } from '@tunarr/types';

function normalize(s: any): EmergencySettings {
  const base: any = { ...DefaultEmergencySettings, ...(s ?? {}) };
  base.location = (base.location ?? '').trim();
  base.alertDisplay = ['off', 'cutin', 'ticker'].includes(base.alertDisplay) ? base.alertDisplay : 'off';
  base.source = ['auto', 'us', 'world'].includes(base.source) ? base.source : 'auto';
  base.cutinIntervalMinutes = Math.min(180, Math.max(1, Math.floor(Number(base.cutinIntervalMinutes) || 15)));
  base.cutinDurationSeconds = Math.min(120, Math.max(5, Math.floor(Number(base.cutinDurationSeconds) || 20)));
  return base;
}

async function geocode(query: string): Promise<{ name: string; latitude: number; longitude: number } | null> {
  const q = query.trim();
  const coord = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (coord) {
    return { name: q, latitude: parseFloat(coord[1]!), longitude: parseFloat(coord[2]!) };
  }
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return null;
  const data = await res.json() as any;
  const r = data?.results?.[0];
  if (!r) return null;
  return { name: r.name ?? q, latitude: r.latitude, longitude: r.longitude };
}

export const emergencyApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get('/emergency', { schema: { tags: ['Emergency'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings();
    return res.send({
      settings: normalize(sys.emergency),
      options: { alert_displays: ['off', 'cutin', 'ticker'] },
    });
  });

  fastify.put(
    '/emergency',
    {
      schema: {
        tags: ['Emergency'],
        body: z.object({
          alertDisplay: z.enum(['off', 'cutin', 'ticker']).optional(),
          cutinIntervalMinutes: z.number().optional(),
          cutinDurationSeconds: z.number().optional(),
          location: z.string().optional(),
          source: z.enum(['auto', 'us', 'world']).optional(),
        }),
      },
    },
    async (req, res) => {
      const body = req.body as any;
      if (body.alertDisplay === 'cutin') {
        const interval = body.cutinIntervalMinutes ?? 15;
        const dur = body.cutinDurationSeconds ?? 20;
        if (interval < 1 || interval > 180) return res.status(400).send({ error: 'cut-in interval must be between 1 and 180 minutes' });
        if (dur < 5 || dur > 120) return res.status(400).send({ error: 'cut-in duration must be between 5 and 120 seconds' });
      }
      await req.serverCtx.settings.directUpdate((file) => {
        const current = normalize(file.system.emergency);
        file.system.emergency = normalize({ ...current, ...body });
        return file;
      });
      const sys = req.serverCtx.settings.systemSettings();
      return res.send({ settings: normalize(sys.emergency) });
    },
  );

  fastify.get('/emergency/test', { schema: { tags: ['Emergency'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings();
    const s = normalize(sys.emergency);
    const kind = s.alertDisplay;
    const detail =
      kind === 'off'
        ? 'Alerts are off — no overlay will appear during programming.'
        : kind === 'cutin'
          ? `Alerts screen every ${s.cutinIntervalMinutes} minutes for ${s.cutinDurationSeconds} seconds; show audio ducks under the attention/end tones.`
          : 'Scrolling alert text overlays the bottom of the current program.';
    return res.send({ result: { ok: kind !== 'off', display: kind, detail } });
  });

  fastify.get('/emergency/alerts', { schema: { tags: ['Emergency'] } }, async (req, res) => {
    const sys = req.serverCtx.settings.systemSettings();
    const s = normalize(sys.emergency);
    const mode = s.alertDisplay;
    const next_cut_in_seconds = mode === 'cutin' ? s.cutinIntervalMinutes * 60 : 0;
    if (!s.location.trim()) {
      return res.send({ ok: false, mode, error: 'Set a location to fetch alerts.', alerts: [], next_cut_in_seconds, cutin_duration_seconds: s.cutinDurationSeconds });
    }
    const place = await geocode(s.location).catch(() => null);
    if (!place) {
      return res.send({ ok: false, mode, error: `could not find ${s.location}`, alerts: [], next_cut_in_seconds, cutin_duration_seconds: s.cutinDurationSeconds });
    }
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code,wind_speed_10m&alerts=true&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`;
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
      if (!r.ok) throw new Error(`weather service answered ${r.status}`);
      const body = await r.json() as any;
      const alerts = (body?.alerts?.alert ?? []).map((a: any) => ({
        event: a?.event, headline: a?.headline, description: a?.description,
        severity: a?.severity, urgency: a?.urgency, starts_at: a?.start, ends_at: a?.end,
      }));
      return res.send({
        ok: true, mode, location: place, alerts, count: alerts.length,
        next_cut_in_seconds, cutin_duration_seconds: s.cutinDurationSeconds, current: body?.current,
      });
    } catch (e) {
      return res.send({ ok: false, mode, error: 'could not reach the weather service: ' + (e instanceof Error ? e.message : String(e)), alerts: [], next_cut_in_seconds, cutin_duration_seconds: s.cutinDurationSeconds });
    }
  });
};
