import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { z } from 'zod/v4';
import type { RouterPluginAsyncCallback } from '@/types/serverType.js';
import { DefaultWeatherSettings, type WeatherSettings } from '@tunarr/types';

const execFileAsync = promisify(execFile);

async function fetchJson<T>(url: string): Promise<T> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } catch {
    const { stdout } = await execFileAsync('curl', ['-fsS', '--max-time', '15', url]);
    return JSON.parse(stdout) as T;
  }
}

const WEATHER_SCREENS = [
  'hazards',
  'current',
  'latest_observations',
  'hourly',
  'hourly_graph',
  'travel',
  'regional',
  'local',
  'extended',
  'almanac',
  'spc_outlook',
  'radar',
] as const;

function normalizeWeatherSettings(s: Partial<WeatherSettings> | undefined): WeatherSettings {
  const base = { ...DefaultWeatherSettings, ...(s ?? {}) };
  base.screens = base.screens.filter((sc) => WEATHER_SCREENS.includes(sc as (typeof WEATHER_SCREENS)[number]));
  if (base.screens.length === 0) {
    base.screens = [...DefaultWeatherSettings.screens];
  }
  base.defaultLocation = base.defaultLocation.trim();
  if (!base.guideBuildTime.trim()) {
    base.guideBuildTime = '00:05';
  }
  return base;
}

async function geocodeLocation(loc: string): Promise<{ lat: number; lon: number } | null> {
  const parts = loc.split(',');
  if (parts.length === 2) {
    const lat = Number(parts[0]?.trim());
    const lon = Number(parts[1]?.trim());
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lon };
    }
  }

  const zip = loc.trim();
  if (/^\d{5}$/.test(zip)) {
    const zipData = await fetchJson<{ places?: Array<{ latitude?: string; longitude?: string }> }>(
      `https://api.zippopotam.us/us/${zip}`,
    ).catch(() => null);
    const place = zipData?.places?.[0];
    const lat = Number(place?.latitude);
    const lon = Number(place?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return { lat, lon };
    }
  }

  const geoUrl = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(loc)}&count=1`;
  const data = await fetchJson<{ results?: Array<{ latitude?: number; longitude?: number }> }>(geoUrl).catch(() => null);
  const r = data?.results?.[0];
  if (!r || typeof r.latitude !== 'number' || typeof r.longitude !== 'number') {
    return null;
  }
  return { lat: r.latitude, lon: r.longitude };
}

export const weatherApi: RouterPluginAsyncCallback = async (fastify) => {
  fastify.get(
    '/weather',
    {
      schema: {
        tags: ['Weather'],
      },
    },
    async (req, res) => {
      const system = req.serverCtx.settings.systemSettings();
      const settings = normalizeWeatherSettings(system.weather as Partial<WeatherSettings> | undefined);
      return res.send({ settings, screens: [...WEATHER_SCREENS] });
    },
  );

  fastify.put(
    '/weather',
    {
      schema: {
        tags: ['Weather'],
        body: z.object({
          weatherstarVariant: z.enum(['ws4kp']).optional(),
          source: z.enum(['auto', 'us', 'world']).optional(),
          defaultLocation: z.string().optional(),
          units: z.enum(['us', 'si']).optional(),
          autoWide169: z.boolean().optional(),
          screens: z.array(z.string()).optional(),
          guideEnabled: z.boolean().optional(),
          guideBuildTime: z.string().optional(),
          musicMode: z.enum(['none', 'musicPack', 'mediaSource']).optional(),
          musicPackId: z.string().optional(),
          musicMediaSourceId: z.string().optional(),
          musicLibraryId: z.string().optional(),
          musicPath: z.string().optional(),
        }),
      },
    },
    async (req, res) => {
      await req.serverCtx.settings.directUpdate((file) => {
        const current = normalizeWeatherSettings(file.system.weather as Partial<WeatherSettings> | undefined);
        file.system.weather = normalizeWeatherSettings({ ...current, ...req.body });
        return file;
      });
      const system = req.serverCtx.settings.systemSettings();
      return res.send({ settings: normalizeWeatherSettings(system.weather as Partial<WeatherSettings> | undefined) });
    },
  );

  fastify.get(
    '/weather/forecast',
    {
      schema: {
        tags: ['Weather'],
        querystring: z.object({
          location: z.string().optional(),
        }),
      },
    },
    async (req, res) => {
      const system = req.serverCtx.settings.systemSettings();
      const settings = normalizeWeatherSettings(system.weather as Partial<WeatherSettings> | undefined);
      const loc = (req.query.location ?? settings.defaultLocation).trim();
      if (!loc) {
        return res.status(400).send({ error: 'location required' });
      }

      try {
        const geo = await geocodeLocation(loc);
        if (!geo) {
          return res.status(400).send({ error: `could not find ${loc}` });
        }
        const tempUnit = settings.units === 'us' ? 'fahrenheit' : 'celsius';
        const windUnit = settings.units === 'us' ? 'mph' : 'kmh';
        const url = `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m&hourly=temperature_2m,weather_code,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=${tempUnit}&wind_speed_unit=${windUnit}&timezone=auto`;
        const forecast = await fetchJson<unknown>(url);
        return res.send({ location: loc, latitude: geo.lat, longitude: geo.lon, forecast });
      } catch (e) {
        const message = e instanceof Error ? e.message : 'failed to fetch forecast';
        req.log.error({ err: e }, 'Weather forecast fetch failed');
        return res.status(400).send({ error: message });
      }
    },
  );
};
