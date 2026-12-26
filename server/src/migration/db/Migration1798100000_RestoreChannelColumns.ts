import type { TunarrDatabaseMigrationWithDrizzle } from '../DirectMigrationProvider.ts';
import { repairChannelTable } from './channelRepair.ts';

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
      repairChannelTable(db);
    },
  };
