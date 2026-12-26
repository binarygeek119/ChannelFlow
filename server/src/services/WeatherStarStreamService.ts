import { inject, injectable } from 'inversify';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import { existsSync, statSync } from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import dayjs from 'dayjs';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { MusicPackService } from './MusicPackService.js';

const logger = LoggerFactory.child({ className: 'WeatherStarStreamService' });

export function isWeatherStarChannel(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('weatherstar') || n.includes('weather star');
}

export function weatherStarVariant(_name: string): 'ws4kp' {
  return 'ws4kp';
}

type WeatherData = {
  location: string;
  currentTemp?: number;
  currentCode?: number;
  humidity?: number;
  wind?: number;
  todayHigh?: number;
  todayLow?: number;
  hourly: Array<{ time: string; temp?: number; code?: number; precip?: number }>;
  daily: Array<{ date: string; max?: number; min?: number; code?: number }>;
};

type HlsEntry = {
  dir: string;
  playlistPath: string;
  process: ChildProcessByStdio<null, Readable, Readable>;
  lastAccess: number;
  refreshAt: number;
};

function escDrawtext(s: string): string {
  return s
    .replace(/\\/g, '\\\\')
    .replace(/:/g, '\\:')
    .replace(/'/g, "\\'")
    .replace(/%/g, '%%')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
}

function escFilterPath(p: string): string {
  return p.replace(/\\/g, '\\\\').replace(/:/g, '\\:').replace(/'/g, "\\'");
}

function resolveWs4kpAsset(...parts: string[]): string | null {
  const candidates = [
    path.resolve(process.cwd(), 'web/public/weatherstar/ws4kp/server', ...parts),
    path.resolve(process.cwd(), 'server/assets/weatherstar/ws4kp/server', ...parts),
    path.resolve(process.cwd(), 'web/public/weatherstar/ws4kp', ...parts),
  ];
  for (const c of candidates) {
    if (existsSync(c)) return c;
  }
  return null;
}

function ws4kpFontfile(): string | null {
  return (
    resolveWs4kpAsset('fonts', 'Star4000 Extended.woff') ??
    resolveWs4kpAsset('fonts', 'Star4000.ttf') ??
    resolveWs4kpAsset('fonts', 'Star4000.woff')
  );
}

function ws4kpBackground(): string | null {
  return (
    resolveWs4kpAsset('images', 'backgrounds', '1.png') ??
    resolveWs4kpAsset('images', 'backgrounds', '2.png')
  );
}

function ws4kpRadarBasemap(): string | null {
  return (
    resolveWs4kpAsset('images', 'maps', 'basemap.webp') ??
    resolveWs4kpAsset('images', 'maps', 'radar.webp')
  );
}

function weatherCodeText(code?: number): string {
  const m: Record<number, string> = {
    0: 'Clear', 1: 'Mostly Clear', 2: 'Partly Cloudy', 3: 'Cloudy',
    45: 'Fog', 48: 'Rime Fog', 51: 'Light Drizzle', 53: 'Drizzle', 55: 'Heavy Drizzle',
    61: 'Light Rain', 63: 'Rain', 65: 'Heavy Rain', 66: 'Freezing Rain', 67: 'Heavy Freezing Rain',
    71: 'Light Snow', 73: 'Snow', 75: 'Heavy Snow', 77: 'Snow Grains',
    80: 'Light Showers', 81: 'Showers', 82: 'Heavy Showers',
    85: 'Snow Showers', 86: 'Heavy Snow Showers', 95: 'Thunderstorm', 96: 'T-Storm Hail', 99: 'Severe T-Storm',
  };
  return code == null ? 'N/A' : (m[code] ?? `Code ${code}`);
}

function isUsLatLon(lat: number, lon: number): boolean {
  return lat >= 24 && lat <= 50 && lon >= -125 && lon <= -66;
}

async function geocodeLocation(loc: string): Promise<{ lat: number; lon: number; countryCode?: string } | null> {
  const parts = loc.split(',');
  if (parts.length === 2) {
    const lat = Number(parts[0]?.trim());
    const lon = Number(parts[1]?.trim());
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon, countryCode: isUsLatLon(lat, lon) ? 'US' : undefined };
  }
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(loc)}&count=1&language=en&format=json`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const data = await res.json() as any;
    const r = data?.results?.[0];
    if (!r) return null;
    return { lat: r.latitude, lon: r.longitude, countryCode: r.country_code?.toUpperCase() };
  } catch { return null; }
}

async function fetchNoaaJson<T>(url: string): Promise<T> {
  const res = await fetch(url, {
    signal: AbortSignal.timeout(15000),
    headers: { 'User-Agent': 'ChannelFlow/1.0 (channelflow weather)', Accept: 'application/geo+json,application/json' },
  });
  if (!res.ok) throw new Error(`NOAA HTTP ${res.status}`);
  return (await res.json()) as T;
}

function noaaTempToF(v: unknown, unitCode?: string): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined;
  if ((unitCode ?? '').includes('degC')) return (v * 9) / 5 + 32;
  return v;
}

function noaaShortToCode(text?: string): number | undefined {
  const t = (text ?? '').toLowerCase();
  if (!t) return undefined;
  if (t.includes('thunder')) return 95;
  if (t.includes('snow')) return 73;
  if (t.includes('sleet') || t.includes('freezing')) return 66;
  if (t.includes('rain') || t.includes('shower')) return 61;
  if (t.includes('fog')) return 45;
  if (t.includes('cloud')) return 3;
  if (t.includes('partly')) return 2;
  if (t.includes('mostly sunny') || t.includes('mostly clear')) return 1;
  if (t.includes('sunny') || t.includes('clear')) return 0;
  return undefined;
}

function latLonToTile(lat: number, lon: number, z: number): { x: number; y: number } {
  const latRad = (lat * Math.PI) / 180;
  const n = 2 ** z;
  return {
    x: Math.floor(((lon + 180) / 360) * n),
    y: Math.floor(((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n),
  };
}

async function fetchRadarImage(lat: number, lon: number, dest: string): Promise<boolean> {
  try {
    const maps = await fetchNoaaJson<any>('https://api.rainviewer.com/public/weather-maps.json');
    const frames: any[] = maps?.radar?.past ?? [];
    const last = frames[frames.length - 1];
    const ts = last?.time ?? last?.path;
    if (!ts) return false;
    const z = 7;
    const { x, y } = latLonToTile(lat, lon, z);
    // 2x2 tiles for a larger view
    const tiles: Array<{ url: string; dx: number; dy: number }> = [];
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      tiles.push({ url: `https://tilecache.rainviewer.com/v2/radar/${last.time}/256/${z}/${x + dx}/${y + dy}/4/1_1.png`, dx, dy });
    }
    const tmpDir = path.dirname(dest);
    const inputs: string[] = [];
    for (let i = 0; i < tiles.length; i++) {
      const p = path.join(tmpDir, `radar_${i}.png`);
      const res = await fetch(tiles[i]!.url, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) return false;
      await fs.writeFile(p, Buffer.from(await res.arrayBuffer()));
      inputs.push(p);
    }
    // composite with ffmpeg into one image
    const { execFile } = await import('node:child_process');
    const { promisify } = await import('node:util');
    const execFileAsync = promisify(execFile);
    const args = ['-hide_banner', '-loglevel', 'warning', '-y'];
    for (const p of inputs) args.push('-i', p);
    args.push('-filter_complex', `[0:v][1:v]hstack[top];[2:v][3:v]hstack[bottom];[top][bottom]vstack,scale=1000:1000[out]`, '-map', '[out]', '-frames:v', '1', dest);
    await execFileAsync('ffmpeg', args, { timeout: 30000 });
    return existsSync(dest);
  } catch (e) {
    logger.debug(e, 'Radar fetch failed');
    return false;
  }
}

async function fetchNoaaWeather(location: string, geo: { lat: number; lon: number }): Promise<WeatherData | null> {
  try {
    const points = await fetchNoaaJson<any>(`https://api.weather.gov/points/${geo.lat.toFixed(4)},${geo.lon.toFixed(4)}`);
    const forecastUrl = points?.properties?.forecast;
    const hourlyUrl = points?.properties?.forecastHourly;
    const stationsUrl = points?.properties?.observationStations;
    const [forecast, hourly, stations] = await Promise.all([
      forecastUrl ? fetchNoaaJson<any>(forecastUrl).catch(() => null) : null,
      hourlyUrl ? fetchNoaaJson<any>(hourlyUrl).catch(() => null) : null,
      stationsUrl ? fetchNoaaJson<any>(stationsUrl).catch(() => null) : null,
    ]);
    let observation: any = null;
    const station = stations?.features?.[0]?.properties?.stationIdentifier;
    if (station) observation = await fetchNoaaJson<any>(`https://api.weather.gov/stations/${station}/observations/latest`).catch(() => null);

    const hourlyPeriods: any[] = hourly?.properties?.periods ?? [];
    const dailyPeriods: any[] = forecast?.properties?.periods ?? [];
    const dayPeriods = dailyPeriods.filter((p) => p.isDaytime);
    const nightPeriods = dailyPeriods.filter((p) => !p.isDaytime);
    const daily = dayPeriods.slice(0, 7).map((d, i) => ({
      date: (d.startTime ?? '').slice(0, 10),
      max: noaaTempToF(d.temperature, d.temperatureUnit === 'C' ? 'degC' : 'degF'),
      min: noaaTempToF(nightPeriods[i]?.temperature, nightPeriods[i]?.temperatureUnit === 'C' ? 'degC' : 'degF'),
      code: noaaShortToCode(d.shortForecast),
    }));
    const currentTemp = noaaTempToF(observation?.properties?.temperature?.value, observation?.properties?.temperature?.unitCode)
      ?? noaaTempToF(hourlyPeriods[0]?.temperature, hourlyPeriods[0]?.temperatureUnit === 'C' ? 'degC' : 'degF');
    const currentCode = noaaShortToCode(observation?.properties?.textDescription) ?? noaaShortToCode(hourlyPeriods[0]?.shortForecast);
    return {
      location,
      currentTemp,
      currentCode,
      humidity: typeof observation?.properties?.relativeHumidity?.value === 'number' ? Math.round(observation.properties.relativeHumidity.value) : undefined,
      wind: typeof observation?.properties?.windSpeed?.value === 'number' ? Math.round(observation.properties.windSpeed.value * 0.621371) : undefined,
      todayHigh: daily[0]?.max,
      todayLow: daily[0]?.min,
      hourly: hourlyPeriods.slice(0, 12).map((p) => ({
        time: p.startTime,
        temp: noaaTempToF(p.temperature, p.temperatureUnit === 'C' ? 'degC' : 'degF'),
        code: noaaShortToCode(p.shortForecast),
        precip: typeof p.probabilityOfPrecipitation?.value === 'number' ? p.probabilityOfPrecipitation.value : undefined,
      })),
      daily,
    };
  } catch (e) {
    logger.warn(e, 'NOAA weather fetch failed');
    return null;
  }
}

async function fetchWeather(location: string): Promise<WeatherData | null> {
  const geo = await geocodeLocation(location);
  if (!geo) return null;
  const useNoaa = geo.countryCode === 'US' || isUsLatLon(geo.lat, geo.lon);
  if (useNoaa) {
    const noaa = await fetchNoaaWeather(location, geo);
    if (noaa) return noaa;
    logger.warn({ location }, 'NOAA failed, falling back to Open-Meteo');
  }
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${geo.lat}&longitude=${geo.lon}&current=temperature_2m,weather_code,wind_speed_10m,relative_humidity_2m&hourly=temperature_2m,weather_code,precipitation_probability&daily=temperature_2m_max,temperature_2m_min,weather_code&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto&forecast_days=7`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const data = await res.json() as any;
    const hourlyTimes: string[] = data?.hourly?.time ?? [];
    const hourlyTemps: number[] = data?.hourly?.temperature_2m ?? [];
    const hourlyCodes: number[] = data?.hourly?.weather_code ?? [];
    const hourlyPrecip: number[] = data?.hourly?.precipitation_probability ?? [];
    const dailyDates: string[] = data?.daily?.time ?? [];
    const dailyMax: number[] = data?.daily?.temperature_2m_max ?? [];
    const dailyMin: number[] = data?.daily?.temperature_2m_min ?? [];
    const dailyCodes: number[] = data?.daily?.weather_code ?? [];
    return {
      location,
      currentTemp: data?.current?.temperature_2m,
      currentCode: data?.current?.weather_code,
      humidity: data?.current?.relative_humidity_2m,
      wind: data?.current?.wind_speed_10m,
      todayHigh: dailyMax[0],
      todayLow: dailyMin[0],
      hourly: hourlyTimes.slice(0, 12).map((t, i) => ({ time: t, temp: hourlyTemps[i], code: hourlyCodes[i], precip: hourlyPrecip[i] })),
      daily: dailyDates.slice(0, 7).map((d, i) => ({ date: d, max: dailyMax[i], min: dailyMin[i], code: dailyCodes[i] })),
    };
  } catch (e) {
    logger.warn(e, 'Weather fetch failed');
    return null;
  }
}

function buildFilter(_w: number, _h: number, _channelName: string, weather: WeatherData | null, radarPath?: string | null, opts?: { fontfile?: string | null; hasBgImage?: boolean }): string {
  const title = 'WEATHERSTAR 4000+';
  const now = dayjs().format('h:mm A');
  const date = dayjs().format('ddd MMM D');
  const loc = escDrawtext(weather?.location ?? 'Unknown Location');
  const PAGE = 12; // seconds per page
  const pages = 5;
  const cycle = PAGE * pages;
  const en = (page: number) => `:enable='lt(mod(t\\,${cycle})\\,${(page + 1) * PAGE})*gte(mod(t\\,${cycle})\\,${page * PAGE})'`;
  const font = opts?.fontfile ? `fontfile='${escFilterPath(opts.fontfile)}'` : `font=DejaVu Sans`;
  const lines: string[] = [];

  // Background + chrome always on
  if (!opts?.hasBgImage) {
    lines.push(`drawbox=x=0:y=0:w=iw:h=ih:color=0x0b2a5a@1:t=fill`);
  }
  lines.push(`drawbox=x=0:y=0:w=iw:h=90:color=0x001f5c@0.92:t=fill`);
  lines.push(`drawbox=x=0:y=90:w=iw:h=6:color=0xffcc00@1:t=fill`);
  lines.push(`drawbox=x=0:y=ih-56:w=iw:h=56:color=0x001f5c@0.92:t=fill`);
  lines.push(`drawbox=x=0:y=ih-62:w=iw:h=6:color=0xffcc00@1:t=fill`);
  lines.push(`drawtext=text='${escDrawtext(title)}':fontcolor=0xffcc00:fontsize=42:x=40:y=24:${font}`);
  lines.push(`drawtext=text='${escDrawtext(date)}':fontcolor=white:fontsize=28:x=w-tw-260:y=18:${font}`);
  lines.push(`drawtext=text='${escDrawtext(now)}':fontcolor=white:fontsize=28:x=w-tw-40:y=18:${font}`);
  lines.push(`drawtext=text='${loc}':fontcolor=white:fontsize=34:x=40:y=110:${font}`);

  if (!weather) {
    lines.push(`drawtext=text='WEATHER DATA UNAVAILABLE':fontcolor=0xffcc00:fontsize=44:x=(w-text_w)/2:y=(h-text_h)/2:${font}`);
    return lines.join(',');
  }

  const temp = weather.currentTemp != null ? `${Math.round(weather.currentTemp)}F` : 'N/A';
  const cond = escDrawtext(weatherCodeText(weather.currentCode));
  const hum = weather.humidity != null ? `${weather.humidity}%` : 'N/A';
  const wind = weather.wind != null ? `${Math.round(weather.wind)} MPH` : 'N/A';
  const hi = weather.todayHigh != null ? `${Math.round(weather.todayHigh)}F` : 'N/A';
  const lo = weather.todayLow != null ? `${Math.round(weather.todayLow)}F` : 'N/A';

  // Page 0: Current Conditions
  const e0 = en(0);
  lines.push(`drawbox=x=60:y=160:w=1160:h=480:color=0x002d73@0.88:t=fill${e0}`);
  lines.push(`drawbox=x=60:y=160:w=1160:h=52:color=0xcc3300@0.95:t=fill${e0}`);
  lines.push(`drawtext=text='CURRENT CONDITIONS':fontcolor=white:fontsize=32:x=80:y=170:${font}${e0}`);
  lines.push(`drawtext=text='${escDrawtext(temp)}':fontcolor=white:fontsize=120:x=100:y=240:${font}${e0}`);
  lines.push(`drawtext=text='${cond}':fontcolor=0xffcc00:fontsize=42:x=100:y=380:${font}${e0}`);
  lines.push(`drawtext=text='HUMIDITY\\: ${escDrawtext(hum)}':fontcolor=white:fontsize=30:x=700:y=260:${font}${e0}`);
  lines.push(`drawtext=text='WIND\\: ${escDrawtext(wind)}':fontcolor=white:fontsize=30:x=700:y=310:${font}${e0}`);
  lines.push(`drawtext=text='HIGH\\: ${escDrawtext(hi)}':fontcolor=white:fontsize=30:x=700:y=360:${font}${e0}`);
  lines.push(`drawtext=text='LOW\\: ${escDrawtext(lo)}':fontcolor=white:fontsize=30:x=700:y=410:${font}${e0}`);
  lines.push(`drawtext=text='CONDITIONS AT ${loc}':fontcolor=0xdddddd:fontsize=24:x=80:y=560:${font}${e0}`);

  // Page 1: Extended Forecast
  const e1 = en(1);
  lines.push(`drawbox=x=60:y=160:w=1160:h=480:color=0x002d73@0.88:t=fill${e1}`);
  lines.push(`drawbox=x=60:y=160:w=1160:h=52:color=0xcc3300@0.95:t=fill${e1}`);
  lines.push(`drawtext=text='EXTENDED FORECAST':fontcolor=white:fontsize=32:x=80:y=170:${font}${e1}`);
  weather.daily.slice(0, 5).forEach((d, i) => {
    const y = 230 + i * 78;
    const day = escDrawtext(dayjs(d.date).format('ddd').toUpperCase());
    const dHi = d.max != null ? `${Math.round(d.max)}F` : '--';
    const dLo = d.min != null ? `${Math.round(d.min)}F` : '--';
    const dCond = escDrawtext(weatherCodeText(d.code).slice(0, 20).toUpperCase());
    lines.push(`drawtext=text='${day}':fontcolor=0xffcc00:fontsize=30:x=100:y=${y}:${font}${e1}`);
    lines.push(`drawtext=text='HIGH ${dHi}  LOW ${dLo}':fontcolor=white:fontsize=28:x=280:y=${y}:${font}${e1}`);
    lines.push(`drawtext=text='${dCond}':fontcolor=0xdddddd:fontsize=26:x=620:y=${y}:${font}${e1}`);
  });

  // Page 2: Local/Hourly Forecast
  const e2 = en(2);
  lines.push(`drawbox=x=60:y=160:w=1160:h=480:color=0x002d73@0.88:t=fill${e2}`);
  lines.push(`drawbox=x=60:y=160:w=1160:h=52:color=0xcc3300@0.95:t=fill${e2}`);
  lines.push(`drawtext=text='LOCAL FORECAST':fontcolor=white:fontsize=32:x=80:y=170:${font}${e2}`);
  weather.hourly.slice(0, 8).forEach((hr, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const x = 100 + col * 280;
    const y = 240 + row * 170;
    const t = escDrawtext(dayjs(hr.time).format('hA'));
    const ht = hr.temp != null ? `${Math.round(hr.temp)}F` : '--';
    const hp = hr.precip != null ? `${hr.precip}%` : '--';
    const hc = escDrawtext(weatherCodeText(hr.code).slice(0, 12));
    lines.push(`drawtext=text='${t}':fontcolor=0xffcc00:fontsize=28:x=${x}:y=${y}:${font}${e2}`);
    lines.push(`drawtext=text='${ht}':fontcolor=white:fontsize=36:x=${x}:y=${y + 35}:${font}${e2}`);
    lines.push(`drawtext=text='${hc}':fontcolor=0xdddddd:fontsize=20:x=${x}:y=${y + 78}:${font}${e2}`);
    lines.push(`drawtext=text='Rain ${hp}':fontcolor=0x99ccff:fontsize=20:x=${x}:y=${y + 104}:${font}${e2}`);
  });

  // Page 3: Today's Forecast / Almanac-style summary
  const e3 = en(3);
  lines.push(`drawbox=x=60:y=160:w=1160:h=480:color=0x002d73@0.88:t=fill${e3}`);
  lines.push(`drawbox=x=60:y=160:w=1160:h=52:color=0xcc3300@0.95:t=fill${e3}`);
  lines.push(`drawtext=text='AREA FORECAST':fontcolor=white:fontsize=32:x=80:y=170:${font}${e3}`);
  lines.push(`drawtext=text='NOW':fontcolor=0xffcc00:fontsize=30:x=100:y=250:${font}${e3}`);
  lines.push(`drawtext=text='${escDrawtext(temp)}  ${cond}':fontcolor=white:fontsize=34:x=100:y=290:${font}${e3}`);
  lines.push(`drawtext=text='TODAY':fontcolor=0xffcc00:fontsize=30:x=100:y=360:${font}${e3}`);
  lines.push(`drawtext=text='HIGH ${escDrawtext(hi)}  LOW ${escDrawtext(lo)}':fontcolor=white:fontsize=34:x=100:y=400:${font}${e3}`);
  lines.push(`drawtext=text='WIND ${escDrawtext(wind)}   HUMIDITY ${escDrawtext(hum)}':fontcolor=white:fontsize=28:x=100:y=460:${font}${e3}`);
  const tonight = weather.daily[0];
  const tonightCond = escDrawtext(weatherCodeText(tonight?.code).slice(0, 24));
  lines.push(`drawtext=text='TONIGHT':fontcolor=0xffcc00:fontsize=30:x=100:y=520:${font}${e3}`);
  lines.push(`drawtext=text='${tonightCond}  LOW ${escDrawtext(lo)}':fontcolor=white:fontsize=30:x=100:y=560:${font}${e3}`);

  // Page 4: Local Radar
  const e4 = en(4);
  lines.push(`drawbox=x=60:y=160:w=1160:h=480:color=0x002d73@0.88:t=fill${e4}`);
  lines.push(`drawbox=x=60:y=160:w=1160:h=52:color=0xcc3300@0.95:t=fill${e4}`);
  lines.push(`drawtext=text='LOCAL RADAR':fontcolor=white:fontsize=32:x=80:y=170:${font}${e4}`);
  if (radarPath) {
    lines.push(`drawtext=text='Radar image loading...':fontcolor=0xdddddd:fontsize=24:x=80:y=560:${font}${e4}`);
  } else {
    lines.push(`drawtext=text='RADAR TEMPORARILY UNAVAILABLE':fontcolor=0xffcc00:fontsize=36:x=(w-text_w)/2:y=360:${font}${e4}`);
    lines.push(`drawtext=text='Check back shortly':fontcolor=white:fontsize=24:x=(w-text_w)/2:y=420:${font}${e4}`);
  }

  // Bottom ticker always on
  lines.push(`drawtext=text='${escDrawtext(cond)}   TEMP ${escDrawtext(temp)}   WIND ${escDrawtext(wind)}   HUMIDITY ${escDrawtext(hum)}':fontcolor=white:fontsize=24:x=40:y=h-40:${font}`);
  return lines.join(',');
}

@injectable()
export class WeatherStarStreamService {
  private hlsStreams = new Map<string, HlsEntry>();

  constructor(
    @inject(KEYS.SettingsDB) private settingsDB: ISettingsDB,
    @inject(MusicPackService) private musicPacks: MusicPackService,
  ) {}

  private async resolveMusicPath(): Promise<string | null> {
    try {
      const sys = this.settingsDB.systemSettings() as any;
      const w = sys.weather ?? {};
      if (w.musicMode === 'musicPack' && w.musicPackId) {
        const dir = path.join(process.env.HOME ?? '', '.local/share/channelflow/music-packs', String(w.musicPackId));
        try {
          const tracks = (await fs.readdir(dir)).filter((f) => /\.(mp3|aac|m4a|wav|flac)$/i.test(f));
          if (tracks.length) return path.join(dir, tracks[Math.floor(Math.random() * tracks.length)]!);
        } catch {}
        const p = await this.musicPacks.pickActiveTrackPath().catch(() => null);
        if (p) return p;
      }
      if (w.musicMode === 'mediaSource' && w.musicPath) {
        const p = String(w.musicPath);
        if (existsSync(p)) {
          const st = statSync(p);
          if (st.isDirectory()) {
            const tracks = (await fs.readdir(p)).filter((f) => /\.(mp3|aac|m4a|wav|flac)$/i.test(f));
            if (tracks.length) return path.join(p, tracks[Math.floor(Math.random() * tracks.length)]!);
          } else if (st.isFile()) return p;
        }
      }
    } catch (e) {
      logger.debug(e, 'Failed to resolve weather music');
    }
    return null;
  }

  private async buildArgs(opts: { ffmpegPath: string; channelName: string; width?: number; height?: number; output: string[]; location?: string; simple?: boolean }): Promise<string[]> {
    const w = opts.width ?? 1280;
    const h = opts.height ?? 720;
    const sys = this.settingsDB.systemSettings() as any;
    const settingsLoc = opts.location?.trim() || sys.weather?.defaultLocation?.trim() || process.env.CHANNELFLOW_WEATHER_LOCATION?.trim() || 'New York, NY';
    const weather = opts.simple ? null : await fetchWeather(settingsLoc).catch(() => null);
    let radarPath: string | null = null;
    let radarBasemapPath: string | null = null;
    if (!opts.simple) {
      const geo = await geocodeLocation(settingsLoc).catch(() => null);
      if (geo) {
        const rp = path.join(os.tmpdir(), `channelflow-radar-${Date.now()}.png`);
        // Use a short timeout for radar - if it takes too long, skip it
        const radarTimeout = Promise.race([
          fetchRadarImage(geo.lat, geo.lon, rp),
          new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 5000))
        ]);
        if (await radarTimeout.catch(() => false)) {
          radarPath = rp;
        } else {
          logger.debug({ location: settingsLoc }, 'Radar fetch timed out or failed, continuing without radar');
        }
      }
      radarBasemapPath = ws4kpRadarBasemap();
      if (!radarPath && radarBasemapPath) {
        // Show WS4KP basemap on radar page when live radar is unavailable.
        radarPath = radarBasemapPath;
        radarBasemapPath = null;
      }
    }
    const fontfile = opts.simple ? null : ws4kpFontfile();
    const bgPath = opts.simple ? null : ws4kpBackground();
    const vfBase = opts.simple
      ? `drawbox=x=0:y=0:w=iw:h=70:color=0x003399@1:t=fill,drawbox=x=30:y=130:w=1220:h=520:color=0x001a66@0.85:t=fill`
      : buildFilter(w, h, opts.channelName, weather, radarPath, { fontfile, hasBgImage: !!bgPath });
    const music = await this.resolveMusicPath();
    const audioInput = music
      ? ['-stream_loop', '-1', '-i', music]
      : ['-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo'];

    const args: string[] = [
      '-hide_banner', '-loglevel', 'warning',
      '-re',
    ];
    if (bgPath) {
      args.push('-loop', '1', '-framerate', '30', '-i', bgPath);
    } else {
      args.push('-f', 'lavfi', '-i', `color=c=#0b1d3a:s=${w}x${h}:r=30`);
    }
    args.push(...audioInput);
    let radarIdx = -1;
    let basemapIdx = -1;
    if (radarBasemapPath && radarPath && radarPath !== radarBasemapPath) {
      args.push('-loop', '1', '-i', radarBasemapPath); // basemap
      args.push('-loop', '1', '-i', radarPath);        // live radar overlay
      basemapIdx = 2;
      radarIdx = 3;
    } else if (radarPath) {
      args.push('-loop', '1', '-i', radarPath);
      radarIdx = 2;
    } // 0=bg/color,1=audio
    if (radarIdx >= 0) {
      const PAGE = 12, pages = 5, cycle = PAGE * pages; const e4 = `lt(mod(t\\,${cycle})\\,${5 * PAGE})*gte(mod(t\\,${cycle})\\,${4 * PAGE})`;
      if (basemapIdx >= 0) {
        const fc = `[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=30,${vfBase}[vbase];[${basemapIdx}:v]scale=920:420:force_original_aspect_ratio=decrease,pad=920:420:(ow-iw)/2:(oh-ih)/2:0x001a33@1[base];[${radarIdx}:v]scale=920:420:force_original_aspect_ratio=decrease,pad=920:420:(ow-iw)/2:(oh-ih)/2:black@0,format=rgba,colorchannelmixer=aa=0.75[radar];[base][radar]overlay=0:0[radarmap];[vbase][radarmap]overlay=180:210:enable='${e4}'[vout]`;
        args.push('-filter_complex', fc, '-map', '[vout]', '-map', '1:a');
      } else {
        const fc = `[0:v]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=30,${vfBase}[vbase];[${radarIdx}:v]scale=920:420:force_original_aspect_ratio=decrease,pad=920:420:(ow-iw)/2:(oh-ih)/2:0x001a33@1[radar];[vbase][radar]overlay=180:210:enable='${e4}'[vout]`;
        args.push('-filter_complex', fc, '-map', '[vout]', '-map', '1:a');
      }
    } else {
      args.push('-vf', `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=30,${vfBase}`, '-map', '0:v', '-map', '1:a');
    }
    args.push(
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p',
      '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
      ...opts.output,
    );
    return args;
  }

  async createMpegTsStream(opts: {
    ffmpegPath: string;
    channelName: string;
    width?: number;
    height?: number;
    location?: string;
  }): Promise<ChildProcessByStdio<null, Readable, Readable>> {
    const args = await this.buildArgs({ ...opts, output: ['-f', 'mpegts', 'pipe:1'] });
    logger.info({ channelName: opts.channelName }, 'Starting WeatherStar MPEGTS stream');
    const proc = spawn(opts.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    proc.stderr.on('data', (d) => logger.debug({ err: d.toString() }, 'WeatherStar mpegts ffmpeg stderr'));
    return proc;
  }

  private async spawnHls(opts: { channelId: string; ffmpegPath: string; channelName: string; width?: number; height?: number; location?: string; simple?: boolean }): Promise<HlsEntry> {
    const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'weatherstar-hls-'));
    const playlistPath = path.join(dir, 'index.m3u8');
    const segmentPath = path.join(dir, 'seg_%05d.ts');
    const args = await this.buildArgs({
      ...opts,
      output: [
        '-f', 'hls',
        '-hls_time', '4',
        '-hls_list_size', '10',
        '-hls_flags', 'delete_segments+append_list+omit_endlist+program_date_time',
        '-hls_segment_filename', segmentPath,
        playlistPath,
      ],
    });
    logger.info({ channelName: opts.channelName, dir, simple: !!opts.simple }, 'Starting WeatherStar HLS stream');
    const proc = spawn(opts.ffmpegPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
    let stderr = '';
    proc.stderr.on('data', (d) => { stderr += d.toString(); if (stderr.length > 4000) stderr = stderr.slice(-4000); });
    proc.on('exit', (code) => {
      if (code !== 0) logger.warn({ channelId: opts.channelId, code, stderr: stderr.slice(-1000) }, 'WeatherStar HLS ffmpeg exited');
      else logger.info({ channelId: opts.channelId, code }, 'WeatherStar HLS ffmpeg exited');
    });
    const entry: HlsEntry = { dir, playlistPath, process: proc, lastAccess: Date.now(), refreshAt: Date.now() + 30 * 60_000 };
    this.hlsStreams.set(opts.channelId, entry);
    // wait for playlist or early exit (up to 30 seconds)
    for (let i = 0; i < 120; i++) {
      try { const st = await fs.stat(playlistPath); if (st.size > 0) return entry; } catch {}
      if (proc.exitCode !== null) break;
      await new Promise((r) => setTimeout(r, 250));
    }
    if (proc.exitCode !== null) {
      logger.warn({ channelId: opts.channelId, exitCode: proc.exitCode, stderr: stderr.slice(-1000), simple: !!opts.simple }, 'WeatherStar HLS ffmpeg failed before playlist ready');
    }
    return entry;
  }

  async getOrCreateHls(opts: {
    channelId: string;
    ffmpegPath: string;
    channelName: string;
    width?: number;
    height?: number;
    location?: string;
  }): Promise<HlsEntry> {
    const existing = this.hlsStreams.get(opts.channelId);
    if (existing && existing.process.exitCode === null && Date.now() < existing.refreshAt) {
      existing.lastAccess = Date.now();
      return existing;
    }
    if (existing) {
      this.hlsStreams.delete(opts.channelId);
      try { existing.process.kill('SIGKILL'); } catch {}
      await fs.rm(existing.dir, { recursive: true, force: true }).catch(() => {});
    }

    let entry = await this.spawnHls(opts);
    try {
      const st = await fs.stat(entry.playlistPath);
      if (st.size > 0) return entry;
    } catch {}
    if (entry.process.exitCode !== null) {
      // Retry with simple filter (no drawtext) - drawtext/font issues are common
      try { entry.process.kill('SIGKILL'); } catch {}
      await fs.rm(entry.dir, { recursive: true, force: true }).catch(() => {});
      this.hlsStreams.delete(opts.channelId);
      logger.warn({ channelId: opts.channelId }, 'Retrying WeatherStar HLS with simple filter');
      entry = await this.spawnHls({ ...opts, simple: true });
    }
    return entry;
  }

  getHlsDir(channelId: string): string | null {
    const entry = this.hlsStreams.get(channelId);
    if (!entry) return null;
    entry.lastAccess = Date.now();
    return entry.dir;
  }
}
