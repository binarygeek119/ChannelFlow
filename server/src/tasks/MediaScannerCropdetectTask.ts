import { inject, injectable } from 'inversify';
import { and, eq, isNotNull, isNull } from 'drizzle-orm';
import { KEYS } from '@/types/inject.js';
import type { DrizzleDBAccess } from '@/db/schema/index.js';
import { Program } from '@/db/schema/Program.js';
import { ProgramVersion } from '@/db/schema/ProgramVersion.js';
import { MediaScannerService } from '@/services/MediaScannerService.js';
import { InjectLogger } from '@/util/inject.js';
import type { Logger } from '@/util/logging/LoggerFactory.js';
import { SimpleTask } from './Task.js';
import { simpleTaskDef } from './TaskRegistry.ts';

@injectable()
@simpleTaskDef({
  description: 'Scans video files with ffmpeg cropdetect to detect content aspect ratio',
})
export class MediaScannerCropdetectTask extends SimpleTask {
  ID = MediaScannerCropdetectTask.name;

  @InjectLogger() declare protected readonly logger: Logger;

  constructor(
    @inject(KEYS.DrizzleDB) private drizzle: DrizzleDBAccess,
    @inject(MediaScannerService) private mediaScannerService: MediaScannerService,
  ) {
    super();
    this.logLevel = 'info';
  }

  protected async runInternal(): Promise<void> {
    const rows = await this.drizzle
      .select({
        programId: Program.uuid,
        externalKey: Program.externalKey,
      })
      .from(ProgramVersion)
      .innerJoin(Program, eq(Program.uuid, ProgramVersion.programId))
      .where(and(isNull(ProgramVersion.detectedCrop), isNotNull(Program.externalKey)))
      .limit(500);

    this.logger.info('Media scanner cropdetect: found %d candidate files', rows.length);
    for (const row of rows) {
      if (!row.externalKey) continue;
      await this.mediaScannerService.scanFileIfEnabled(row.externalKey, row.programId);
    }
  }
}
