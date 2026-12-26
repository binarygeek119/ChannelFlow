import { sql } from 'drizzle-orm';
import type { TunarrDatabaseMigrationWithDrizzle } from '../DirectMigrationProvider.ts';

type ChannelColumnInfo = { name: string; type: string };

const ChannelColumns = [
  'uuid',
  'created_at',
  'updated_at',
  'disable_filler_overlay',
  'duration',
  'filler_repeat_cooldown',
  'group_title',
  'guide_flex_title',
  'guide_minimum_duration',
  'icon',
  'name',
  'number',
  'offline',
  'start_time',
  'stealth',
  'stream_mode',
  'transcoding',
  'transcode_config_id',
  'watermark',
  'subtitles_enabled',
  'use_etv_next',
  'stream_selection_profile_id',
  'ai_config',
] as const;

const MissingColumnDefaults: Partial<
  Record<(typeof ChannelColumns)[number], string>
> = {
  subtitles_enabled: '0',
  use_etv_next: '0',
};

/**
 * Upstream's `0067_lyrical_layla_miller` rebuilds the channel table without
 * ChannelFlow's `ai_config` column and narrows `number` to integer, breaking
 * both the AI scheduler and subchannel numbers (11.1, etc.). Databases that
 * already applied 0067 need their channel table repaired in place.
 */
export const Migration1798100000_RestoreChannelColumns: TunarrDatabaseMigrationWithDrizzle =
  {
    kyselyOnly: false,
    fullCopy: false,
    noTransaction: true,
    // DrizzleMigrator executes upDrizzle for non-kyselyOnly migrations.
    async up() {
      // no-op
    },
    upDrizzle(db) {
      const existing = db.all(
        sql.raw('PRAGMA table_info(`channel`)'),
      ) as unknown as ChannelColumnInfo[];
      const existingByName = new Map(
        existing.map((col) => [col.name, col.type.toLowerCase()]),
      );

      const needsRebuild =
        !existingByName.has('ai_config') ||
        !existingByName.has('subtitles_enabled') ||
        existingByName.get('number') !== 'real';

      if (!needsRebuild) {
        return;
      }

      const columnsSql = ChannelColumns.map((col) => {
        switch (col) {
          case 'uuid':
            return '`uuid` text PRIMARY KEY NOT NULL';
          case 'duration':
          case 'guide_minimum_duration':
          case 'start_time':
            return `\`${col}\` integer NOT NULL`;
          case 'icon':
          case 'name':
          case 'offline':
          case 'transcode_config_id':
            return `\`${col}\` text NOT NULL`;
          case 'number':
            return '`number` real NOT NULL';
          case 'disable_filler_overlay':
          case 'stealth':
            return `\`${col}\` integer DEFAULT false`;
          case 'stream_mode':
            return "`stream_mode` text DEFAULT 'hls' NOT NULL";
          case 'subtitles_enabled':
          case 'use_etv_next':
            return `\`${col}\` integer DEFAULT false`;
          default:
            return `\`${col}\` text`;
        }
      });

      const selectExpressions = ChannelColumns.map((col) => {
        if (!existingByName.has(col)) {
          return MissingColumnDefaults[col] ?? 'NULL';
        }
        if (col === 'number') {
          return 'CAST(`number` AS real)';
        }
        return `\`${col}\``;
      });

      const statements = [
        'PRAGMA foreign_keys=OFF',
        `CREATE TABLE \`__new_channel\` (
  ${columnsSql.join(',\n  ')},
  FOREIGN KEY (\`stream_selection_profile_id\`) REFERENCES \`stream_selection_profiles\`(\`uuid\`) ON UPDATE no action ON DELETE set null,
  CONSTRAINT "channel_stream_mode_check" CHECK("__new_channel"."stream_mode" in ('hls', 'hls_slower', 'mpegts', 'hls_direct', 'hls_direct_v2'))
)`,
        `INSERT INTO \`__new_channel\` (${ChannelColumns.map((c) => `\`${c}\``).join(', ')}) SELECT ${selectExpressions.join(', ')} FROM \`channel\``,
        'DROP TABLE `channel`',
        'ALTER TABLE `__new_channel` RENAME TO `channel`',
        'PRAGMA foreign_keys=ON',
        'CREATE UNIQUE INDEX IF NOT EXISTS `channel_number_unique` ON `channel` (`number`)',
      ];

      for (const statement of statements) {
        db.run(sql.raw(statement));
      }
    },
  };
