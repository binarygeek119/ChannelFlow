import type { BaseDrizzleDBAccess } from '@/db/schema/index.js';
import { sql } from 'drizzle-orm';

type ChannelColumnInfo = { name: string; type: string };

/**
 * Canonical `channel` column order and SQLite types from
 * `server/src/db/schema/Channel.ts`.
 */
const ChannelColumns = [
  ['uuid', 'text PRIMARY KEY NOT NULL'],
  ['created_at', 'integer'],
  ['updated_at', 'integer'],
  ['disable_filler_overlay', 'integer DEFAULT false'],
  ['duration', 'integer NOT NULL'],
  ['filler_repeat_cooldown', 'integer'],
  ['group_title', 'text'],
  ['guide_flex_title', 'text'],
  ['guide_minimum_duration', 'integer NOT NULL'],
  ['icon', 'text NOT NULL'],
  ['name', 'text NOT NULL'],
  ['number', 'real NOT NULL'],
  ['offline', 'text NOT NULL'],
  ['start_time', 'integer NOT NULL'],
  ['stealth', 'integer DEFAULT false'],
  ['stream_mode', "text DEFAULT 'hls' NOT NULL"],
  ['transcoding', 'text'],
  ['transcode_config_id', 'text NOT NULL'],
  ['watermark', 'text'],
  ['subtitles_enabled', 'integer DEFAULT false'],
  ['use_etv_next', 'integer DEFAULT false'],
  ['stream_selection_profile_id', 'text'],
  ['ai_config', 'text'],
] as const;

const ExpectedColumnTypes = new Map<string, string>(
  ChannelColumns.map(([name, def]) => [
    name,
    (def.split(' ')[0] ?? 'text').toLowerCase(),
  ]),
);

const MissingColumnDefaults: Partial<Record<string, string>> = {
  subtitles_enabled: '0',
  use_etv_next: '0',
};

/**
 * Rebuilds the `channel` table with the canonical Drizzle schema when it has
 * drifted (missing ChannelFlow columns, `number` narrowed to integer, or
 * `filler_repeat_cooldown` stored as text). Existing rows are preserved and
 * numeric values are cast to their canonical types.
 */
export function repairChannelTable(db: BaseDrizzleDBAccess): boolean {
  const existing = db.all(
    sql.raw('PRAGMA table_info(`channel`)'),
  ) as unknown as ChannelColumnInfo[];
  const existingByName = new Map(
    existing.map((col) => [col.name, col.type.toLowerCase()]),
  );

  const needsRebuild = [...ExpectedColumnTypes].some(
    ([name, expectedType]) =>
      !existingByName.has(name) || existingByName.get(name) !== expectedType,
  );

  if (!needsRebuild) {
    return false;
  }

  const columnsSql = ChannelColumns.map(
    ([name, def]) => `\`${name}\` ${def}`,
  );

  const selectExpressions = ChannelColumns.map(([name]) => {
    if (!existingByName.has(name)) {
      return MissingColumnDefaults[name] ?? 'NULL';
    }
    if (name === 'number') {
      return 'CAST(`number` AS real)';
    }
    if (name === 'filler_repeat_cooldown') {
      return "CASE WHEN `filler_repeat_cooldown` IS NULL OR `filler_repeat_cooldown` = '' THEN NULL ELSE CAST(`filler_repeat_cooldown` AS integer) END";
    }
    return `\`${name}\``;
  });

  const insertColumns = ChannelColumns.map(([name]) => `\`${name}\``).join(
    ', ',
  );

  const statements = [
    'PRAGMA foreign_keys=OFF',
    `CREATE TABLE \`__new_channel\` (
  ${columnsSql.join(',\n  ')},
  FOREIGN KEY (\`stream_selection_profile_id\`) REFERENCES \`stream_selection_profiles\`(\`uuid\`) ON UPDATE no action ON DELETE set null,
  CONSTRAINT "channel_stream_mode_check" CHECK("__new_channel"."stream_mode" in ('hls', 'hls_slower', 'mpegts', 'hls_direct', 'hls_direct_v2'))
)`,
    `INSERT INTO \`__new_channel\` (${insertColumns}) SELECT ${selectExpressions.join(', ')} FROM \`channel\``,
    'DROP TABLE `channel`',
    'ALTER TABLE `__new_channel` RENAME TO `channel`',
    'PRAGMA foreign_keys=ON',
    'CREATE UNIQUE INDEX IF NOT EXISTS `channel_number_unique` ON `channel` (`number`)',
  ];

  for (const statement of statements) {
    db.run(sql.raw(statement));
  }

  return true;
}
