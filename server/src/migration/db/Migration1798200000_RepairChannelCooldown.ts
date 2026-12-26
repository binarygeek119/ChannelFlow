import type { TunarrDatabaseMigrationWithDrizzle } from '../DirectMigrationProvider.ts';
import { repairChannelTable } from './channelRepair.ts';

/**
 * Repairs databases that already ran 0070 before it used canonical SQLite
 * column types: `filler_repeat_cooldown` was created as text, so Drizzle read
 * numeric cooldowns back as strings and channel API responses failed schema
 * validation. Idempotent: no-op once the table matches the Drizzle schema.
 */
export const Migration1798200000_RepairChannelCooldown: TunarrDatabaseMigrationWithDrizzle =
  {
    kyselyOnly: false,
    fullCopy: false,
    noTransaction: true,
    async up() {
      // no-op
    },
    upDrizzle(db) {
      repairChannelTable(db);
    },
  };
