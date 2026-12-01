import { isUndefined } from 'lodash-es';
import fs from 'node:fs';
import path from 'node:path';
import { globalOptions } from '../globals.ts';
import { isRunningInContainer } from './containerUtil.ts';
import { DATABASE_LOCATION_ENV_VAR } from './env.ts';
import { isNonEmptyString } from './index.js';
import type { LogLevels } from './logging/LoggerFactory.ts';
import { getEnvironmentLogLevel } from './logging/LoggerFactory.ts';

function getRuntimeSpecificPrefix(): string {
  let prefix: string;
  if (isRunningInContainer()) {
    // Making a lot of assumptions here...
    prefix = '/config';
  } else if (process.env.APPDATA) {
    prefix = `${process.env.APPDATA}`;
  } else if (process.platform === 'darwin') {
    prefix = `${process.env.HOME}/Library/Preferences`;
  } else {
    prefix = `${process.env.HOME}/.local/share`;
  }
  return prefix;
}

export function getDefaultLogLevel(useEnvVar: boolean = true): LogLevels {
  if (useEnvVar) {
    const level = getEnvironmentLogLevel();
    if (!isUndefined(level)) {
      return level;
    }
  }

  return 'info';
}

export function getDefaultDatabaseDirectory(): string {
  const env = process.env[DATABASE_LOCATION_ENV_VAR];
  if (isNonEmptyString(env)) {
    return env;
  }

  const prefix = getRuntimeSpecificPrefix();

  return path.join(prefix, 'channelflow');
}

export function getLegacyDatabaseDirectory(): string {
  return path.join(getRuntimeSpecificPrefix(), 'tunarr');
}

export function maybeMigrateLegacyTunarrData(targetDir: string): void {
  try {
    const legacyDir = getLegacyDatabaseDirectory();
    if (path.resolve(targetDir) === path.resolve(legacyDir)) {
      return;
    }

    const targetDb = path.join(targetDir, 'db.db');
    const legacyDb = path.join(legacyDir, 'db.db');
    if (fs.existsSync(targetDb)) {
      return;
    }
    if (!fs.existsSync(legacyDir) || !fs.existsSync(legacyDb)) {
      return;
    }

    fs.mkdirSync(path.dirname(targetDir), { recursive: true });
    if (!fs.existsSync(targetDir)) {
      fs.mkdirSync(targetDir, { recursive: true });
    }

    // Prefer rename when on same filesystem; fall back to copy.
    const targetEntries = fs.existsSync(targetDir) ? fs.readdirSync(targetDir) : [];
    if (targetEntries.length === 0) {
      try {
        fs.renameSync(legacyDir, targetDir);
        console.log(`[ChannelFlow] Migrated config/data from ${legacyDir} to ${targetDir}`);
        return;
      } catch {
        // cross-device or permission issue, fall back to copy
        fs.mkdirSync(targetDir, { recursive: true });
      }
    }

    fs.cpSync(legacyDir, targetDir, { recursive: true, force: false, errorOnExist: false });
    console.log(`[ChannelFlow] Copied config/data from ${legacyDir} to ${targetDir}`);
  } catch (err) {
    console.warn('[ChannelFlow] Failed to migrate legacy Tunarr config/data directory', err);
  }
}

export function getDefaultDatabaseName() {
  return path.join(
    globalOptions().databaseDirectory,
    process.env['TUNARR_DATABASE_NAME'] ?? 'db.db',
  );
}
