import { sql } from 'drizzle-orm';
import type { TunarrDatabaseMigrationWithDrizzle } from '../DirectMigrationProvider.ts';

type ChannelColumnInfo = { name: string; type: string };

/**
 * Ensures channel rows retain ChannelFlow's AI config and subtitle settings
 * across the upstream channel table rebuilds. Idempotent: databases that came
 * through the rebuilt channel table already have both columns and skip this.
 */
export const Migration1798000000_EnsureChannelColumns: TunarrDatabaseMigrationWithDrizzle =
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
      const names = new Set(existing.map((col) => col.name));

      if (!names.has('subtitles_enabled')) {
        db.run(
          sql.raw(
            'ALTER TABLE `channel` ADD COLUMN `subtitles_enabled` integer DEFAULT 0',
          ),
        );
      }
      if (!names.has('ai_config')) {
        db.run(sql.raw('ALTER TABLE `channel` ADD COLUMN `ai_config` text'));
      }
    },
  };
