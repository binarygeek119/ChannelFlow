import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { globalOptions } from '@/globals.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import type { IChannelDB } from '@/db/interfaces/IChannelDB.js';
import type { NextTranscodingSettings } from '@tunarr/types';

export function nextHostFolder(): string {
  return path.join(globalOptions().databaseDirectory, 'next');
}

export function isNextEnabled(settings: NextTranscodingSettings | undefined): boolean {
  return (
    !!settings?.enabled &&
    !!settings.baseUrl?.trim() &&
    !!settings.resolverBaseUrl?.trim() &&
    !!settings.resolverToken?.trim()
  );
}

export async function ensureNextResolverToken(settingsDb: ISettingsDB): Promise<string> {
  const sys = settingsDb.systemSettings();
  const next = sys.nextTranscoding;
  if (next?.resolverToken?.trim()) {
    return next.resolverToken;
  }
  const token = randomUUID().replace(/-/g, '');
  await settingsDb.directUpdate((file) => {
    file.system.nextTranscoding = {
      ...(file.system.nextTranscoding ?? {}),
      resolverToken: token,
    } as any;
    return file;
  });
  return token;
}

function channelNumberDir(number: number): string {
  // Next expects channel folder names like "1", "1.1"
  return Number.isInteger(number) ? String(number) : String(number);
}

async function writeJson(file: string, value: unknown): Promise<void> {
  await fs.mkdir(path.dirname(file), { recursive: true });
  await fs.writeFile(file, JSON.stringify(value, null, 2));
}

export async function writeNextConfiguration(opts: {
  settingsDb: ISettingsDB;
  channelDb: IChannelDB;
}): Promise<void> {
  const { settingsDb, channelDb } = opts;
  const sys = settingsDb.systemSettings();
  const next = sys.nextTranscoding;
  if (!next?.enabled) return;
  if (!next.baseUrl?.trim() || !next.resolverBaseUrl?.trim()) return;

  const token = await ensureNextResolverToken(settingsDb);
  const nextSettings: NextTranscodingSettings = { ...next, resolverToken: token };
  const hostFolder = nextHostFolder();
  await fs.mkdir(hostFolder, { recursive: true });

  const channels = await channelDb.getAllChannels();
  const enabled = channels.filter((c) => c.stealth !== true);

  // lineup.json
  const lineup = {
    version: 'https://ersatztv.org/lineup/version/0.0.1',
    server: { bindAddress: '0.0.0.0', port: 8409 },
    output: { folder: nextSettings.hlsOutputFolder ?? '/tmp/next-hls' },
    channels: enabled.map((c) => {
      const numDir = channelNumberDir(c.number);
      return {
        number: numDir,
        name: c.name,
        config: `channels/${numDir}/channel.json`,
      };
    }),
  };
  await writeJson(path.join(hostFolder, 'lineup.json'), lineup);

  for (const channel of enabled) {
    const numDir = channelNumberDir(channel.number);
    const channelDir = path.join(hostFolder, 'channels', numDir);
    await fs.mkdir(path.join(channelDir, 'playout'), { recursive: true });

    const channelConfig = {
      version: 'https://ersatztv.org/channel/version/0.1.1',
      playout: { folder: './playout' },
      ffmpeg: {},
      normalization: {
        audio: {
          mode: 'transcode',
          format: 'aac',
          channels: 2,
          sampleRateHz: 48000,
          normalizeLoudness: true,
        },
        video: { mode: 'transcode', format: 'h264' },
        subtitle: { mode: 'none' },
      },
    };
    await writeJson(path.join(channelDir, 'channel.json'), channelConfig);

    const resolverUri =
      `${nextSettings.resolverBaseUrl!.replace(/\/+$/, '')}/iptv/next/resolve/${channel.uuid}` +
      `?token=${encodeURIComponent(token)}`;

    const now = new Date();
    const start0 = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1, 0, 0, 0),
    );
    const start1 = new Date(
      Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 0, 0, 0),
    );
    for (const [i, start] of [start0, start1].entries()) {
      const finish = new Date(start.getTime() + 24 * 60 * 60 * 1000);
      const playout = {
        version: 'https://ersatztv.org/playout/version/0.0.5',
        items: [
          {
            id: `d${i}`,
            start: start.toISOString(),
            finish: finish.toISOString(),
            source: { source_type: 'dynamic', uri: resolverUri },
          },
        ],
      };
      const fname = `${start.toISOString().replace(/[:.]/g, '-')}_${finish.toISOString().replace(/[:.]/g, '-')}.json`;
      await writeJson(path.join(channelDir, 'playout', fname), playout);
    }
  }

  // generation marker for container watchers
  await fs.writeFile(path.join(hostFolder, '.generation'), String(Date.now()));
}

export async function clearNextConfiguration(): Promise<void> {
  const folder = nextHostFolder();
  try {
    await fs.rm(folder, { recursive: true, force: true });
  } catch {
    // ignore
  }
}
