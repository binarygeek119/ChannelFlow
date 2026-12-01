import { injectable } from 'inversify';
import { spawn, type ChildProcessByStdio } from 'node:child_process';
import type { Readable } from 'node:stream';
import fs from 'node:fs/promises';
import path from 'node:path';
import os from 'node:os';
import dayjs from 'dayjs';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';

const logger = LoggerFactory.child({ className: 'WeatherStarStreamService' });

export function isWeatherStarChannel(name: string): boolean {
  const n = name.toLowerCase();
  return n.includes('weatherstar') || n.includes('weather star');
}

export function weatherStarVariant(name: string): 'ws3kp' | 'ws4kp' {
  const n = name.toLowerCase();
  return n.includes('3000') || n.includes('ws3') ? 'ws3kp' : 'ws4kp';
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
    .replace(/%/g, '\\%')
    .replace(/\[/g, '\\[')
    .replace(/\]/g, '\\]');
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

async function geocodeLocation(loc: string): Promise<{ lat: number; lon: number } | null> {
  const parts = loc.split(',');
  if (parts.length === 2) {
    const lat = Number(parts[0]?.trim());
    const lon = Number(parts[1]?.trim());
    if (Number.isFinite(lat) && Number.isFinite(lon)) return { lat, lon };
  }
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(loc)}&count=1`;
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!res.ok) return null;
    const data = await res.json() as any;
    const r = data?.results?.[0];
    if (!r) return null;
    return { lat: r.latitude, lon: r.longitude };
  } catch { return null; }
}

async function fetchWeather(location: string): Promise<WeatherData | null> {
  const geo = await geocodeLocation(location);
  if (!geo) return null;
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

function buildFilter(_w: number, _h: number, channelName: string, weather: WeatherData | null): string {
  const variant = weatherStarVariant(channelName);
  const title = variant === 'ws3kp' ? 'WEATHERSTAR 3000' : 'WEATHERSTAR 4000+';
  const now = dayjs().format('h:mm A');
  const date = dayjs().format('ddd MMM D');
  const loc = escDrawtext(weather?.location ?? 'Unknown Location');
  const lines: string[] = [];

  // Background gradient approximation
  lines.push(`drawbox=x=0:y=0:w=iw:h=ih:color=0x0b2a5a@1:t=fill`);
  lines.push(`drawbox=x=0:y=0:w=iw:h=90:color=0x001f5c@1:t=fill`);
  lines.push(`drawbox=x=0:y=90:w=iw:h=6:color=0xffcc00@1:t=fill`);
  lines.push(`drawbox=x=0:y=ih-56:w=iw:h=56:color=0x001f5c@1:t=fill`);
  lines.push(`drawbox=x=0:y=ih-62:w=iw:h=6:color=0xffcc00@1:t=fill`);

  // Header
  lines.push(`drawtext=text='${escDrawtext(title)}':fontcolor=0xffcc00:fontsize=42:x=40:y=24:font=DejaVu Sans`);
  lines.push(`drawtext=text='${escDrawtext(date)}':fontcolor=white:fontsize=28:x=w-tw-260:y=18:font=DejaVu Sans`);
  lines.push(`drawtext=text='${escDrawtext(now)}':fontcolor=white:fontsize=28:x=w-tw-40:y=18:font=DejaVu Sans`);
  lines.push(`drawtext=text='${loc}':fontcolor=white:fontsize=34:x=40:y=110:font=DejaVu Sans`);

  if (!weather) {
    lines.push(`drawtext=text='WEATHER DATA UNAVAILABLE':fontcolor=0xffcc00:fontsize=44:x=(w-text_w)/2:y=(h-text_h)/2:font=DejaVu Sans`);
    return lines.join(',');
  }

  const temp = weather.currentTemp != null ? `${Math.round(weather.currentTemp)}F` : 'N/A';
  const cond = escDrawtext(weatherCodeText(weather.currentCode));
  const hum = weather.humidity != null ? `${weather.humidity}%` : 'N/A';
  const wind = weather.wind != null ? `${Math.round(weather.wind)} MPH` : 'N/A';
  const hi = weather.todayHigh != null ? `${Math.round(weather.todayHigh)}F` : 'N/A';
  const lo = weather.todayLow != null ? `${Math.round(weather.todayLow)}F` : 'N/A';

  // Current Conditions panel
  lines.push(`drawbox=x=40:y=160:w=560:h=290:color=0x002d73@0.92:t=fill`);
  lines.push(`drawbox=x=40:y=160:w=560:h=44:color=0xcc3300@1:t=fill`);
  lines.push(`drawtext=text='CURRENT CONDITIONS':fontcolor=white:fontsize=28:x=60:y=168:font=DejaVu Sans`);
  lines.push(`drawtext=text='${escDrawtext(temp)}':fontcolor=white:fontsize=96:x=70:y=225:font=DejaVu Sans`);
  lines.push(`drawtext=text='${cond}':fontcolor=0xffcc00:fontsize=34:x=70:y=330:font=DejaVu Sans`);
  lines.push(`drawtext=text='HUMIDITY  ${escDrawtext(hum)}':fontcolor=white:fontsize=24:x=70:y=380:font=DejaVu Sans`);
  lines.push(`drawtext=text='WIND  ${escDrawtext(wind)}':fontcolor=white:fontsize=24:x=320:y=380:font=DejaVu Sans`);
  lines.push(`drawtext=text='HI ${escDrawtext(hi)}   LO ${escDrawtext(lo)}':fontcolor=white:fontsize=26:x=70:y=415:font=DejaVu Sans`);

  // Extended Forecast panel
  lines.push(`drawbox=x=640:y=160:w=600:h=290:color=0x002d73@0.92:t=fill`);
  lines.push(`drawbox=x=640:y=160:w=600:h=44:color=0xcc3300@1:t=fill`);
  lines.push(`drawtext=text='EXTENDED FORECAST':fontcolor=white:fontsize=28:x=660:y=168:font=DejaVu Sans`);
  weather.daily.slice(0, 5).forEach((d, i) => {
    const y = 220 + i * 44;
    const day = escDrawtext(dayjs(d.date).format('ddd').toUpperCase());
    const dHi = d.max != null ? `${Math.round(d.max)}F` : '--';
    const dLo = d.min != null ? `${Math.round(d.min)}F` : '--';
    const dCond = escDrawtext(weatherCodeText(d.code).slice(0, 16).toUpperCase());
    lines.push(`drawtext=text='${day}':fontcolor=0xffcc00:fontsize=24:x=660:y=${y}:font=DejaVu Sans`);
    lines.push(`drawtext=text='${dHi}/${dLo}':fontcolor=white:fontsize=24:x=760:y=${y}:font=DejaVu Sans`);
    lines.push(`drawtext=text='${dCond}':fontcolor=white:fontsize=22:x=900:y=${y}:font=DejaVu Sans`);
  });

  // Local/Hourly Forecast panel
  lines.push(`drawbox=x=40:y=470:w=1200:h=170:color=0x002d73@0.92:t=fill`);
  lines.push(`drawbox=x=40:y=470:w=1200:h=44:color=0xcc3300@1:t=fill`);
  lines.push(`drawtext=text='LOCAL FORECAST':fontcolor=white:fontsize=28:x=60:y=478:font=DejaVu Sans`);
  weather.hourly.slice(0, 8).forEach((hr, i) => {
    const x = 60 + i * 145;
    const t = escDrawtext(dayjs(hr.time).format('hA'));
    const ht = hr.temp != null ? `${Math.round(hr.temp)}F` : '--';
    const hp = hr.precip != null ? `${hr.precip}%` : '--';
    lines.push(`drawtext=text='${t}':fontcolor=0xffcc00:fontsize=22:x=${x}:y=525:font=DejaVu Sans`);
    lines.push(`drawtext=text='${ht}':fontcolor=white:fontsize=26:x=${x}:y=555:font=DejaVu Sans`);
    lines.push(`drawtext=text='${hp} rain':fontcolor=0x99ccff:fontsize=18:x=${x}:y=590:font=DejaVu Sans`);
  });

  // Bottom ticker
  lines.push(`drawtext=text='CONDITIONS AT ${loc}   ${escDrawtext(cond)}   TEMP ${escDrawtext(temp)}':fontcolor=white:fontsize=24:x=40:y=h-40:font=DejaVu Sans`);
  return lines.join(',');
}

@injectable()
export class WeatherStarStreamService {
  private hlsStreams = new Map<string, HlsEntry>();

  private async buildArgs(opts: { ffmpegPath: string; channelName: string; width?: number; height?: number; output: string[]; location?: string; simple?: boolean }): Promise<string[]> {
    const w = opts.width ?? 1280;
    const h = opts.height ?? 720;
    const settingsLoc = opts.location?.trim() || process.env.CHANNELFLOW_WEATHER_LOCATION?.trim() || 'New York, NY';
    const weather = opts.simple ? null : await fetchWeather(settingsLoc).catch(() => null);
    const vf = opts.simple
      ? `drawbox=x=0:y=0:w=iw:h=70:color=0x003399@1:t=fill,drawbox=x=30:y=130:w=1220:h=520:color=0x001a66@0.85:t=fill`
      : buildFilter(w, h, opts.channelName, weather);
    return [
      '-hide_banner', '-loglevel', 'warning',
      '-re',
      '-f', 'lavfi', '-i', `color=c=#0b1d3a:s=${w}x${h}:r=30`,
      '-f', 'lavfi', '-i', 'anullsrc=r=48000:cl=stereo',
      '-vf', vf,
      '-c:v', 'libx264', '-preset', 'veryfast', '-tune', 'stillimage', '-pix_fmt', 'yuv420p',
      '-g', '60', '-keyint_min', '60', '-sc_threshold', '0',
      '-c:a', 'aac', '-b:a', '128k', '-ar', '48000',
      ...opts.output,
    ];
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
    // wait for playlist or early exit
    for (let i = 0; i < 40; i++) {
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
