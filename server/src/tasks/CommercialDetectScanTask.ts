import { inject, injectable } from 'inversify';
import { and, isNotNull, inArray } from 'drizzle-orm';
import { KEYS } from '@/types/inject.js';
import type { DrizzleDBAccess } from '@/db/schema/index.js';
import { Program } from '@/db/schema/Program.js';
import { CommercialDetectService } from '@/services/CommercialDetectService.js';
import { InjectLogger } from '@/util/inject.js';
import type { Logger } from '@/util/logging/LoggerFactory.js';
import { SimpleTask } from './Task.js';
import { simpleTaskDef } from './TaskRegistry.ts';

@injectable()
@simpleTaskDef({
  description: 'Scans movies and TV episodes for commercial break chapters',
})
export class CommercialDetectScanTask extends SimpleTask {
  ID = CommercialDetectScanTask.name;

  @InjectLogger() declare protected readonly logger: Logger;

  constructor(
    @inject(KEYS.DrizzleDB) private drizzle: DrizzleDBAccess,
    @inject(CommercialDetectService) private commercialDetectService: CommercialDetectService,
  ) {
    super();
    this.logLevel = 'info';
  }

  protected async runInternal(): Promise<void> {
    const rows = await this.drizzle
      .select({ uuid: Program.uuid, externalKey: Program.externalKey, type: Program.type })
      .from(Program)
      .where(and(isNotNull(Program.externalKey), inArray(Program.type, ['movie', 'episode'])))
      .limit(200);

    this.logger.info('CommercialDetect task: found %d candidate files', rows.length);
    for (const row of rows) {
      if (!row.externalKey) continue;
      const mediaType = row.type === 'movie' ? 'movie' : 'episode';
      await this.commercialDetectService.scanFileIfEnabled(row.externalKey, mediaType);
    }
  }
}
