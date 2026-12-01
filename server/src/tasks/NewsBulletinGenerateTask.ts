import { inject, injectable } from 'inversify';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { DefaultNewsSettings } from '@tunarr/types';
import { InjectLogger } from '@/util/inject.js';
import type { Logger } from '@/util/logging/LoggerFactory.js';
import { NewsBulletinService } from '@/services/news/NewsBulletinService.js';
import { SimpleTask } from './Task.js';
import { simpleTaskDef } from './TaskRegistry.ts';

function parseBulletinHours(value: string | undefined): number[] {
  return (value ?? '')
    .split(',')
    .map((s) => parseInt(s.trim(), 10))
    .filter((n) => Number.isFinite(n) && n >= 0 && n <= 23);
}

@injectable()
@simpleTaskDef({
  description: 'Generates news bulletin video at configured bulletin hours when enough new stories are available',
})
export class NewsBulletinGenerateTask extends SimpleTask {
  ID = NewsBulletinGenerateTask.name;

  @InjectLogger() declare protected readonly logger: Logger;

  constructor(
    @inject(KEYS.SettingsDB) private settingsDB: ISettingsDB,
    @inject(NewsBulletinService) private newsBulletinService: NewsBulletinService,
  ) {
    super();
    this.logLevel = 'info';
  }

  protected async runInternal(): Promise<void> {
    const sys = this.settingsDB.systemSettings() as any;
    const settings = { ...DefaultNewsSettings, ...(sys.news ?? {}) };
    if (!settings.bulletinEnabled) {
      this.logger.info('News bulletin generation skipped: bulletin is disabled');
      return;
    }

    const hours = parseBulletinHours(settings.bulletinTimes);
    const currentHour = new Date().getHours();
    if (hours.length > 0 && !hours.includes(currentHour)) {
      this.logger.info('News bulletin generation skipped: current hour %d not in bulletin hours [%s]', currentHour, hours.join(','));
      return;
    }

    const result = await this.newsBulletinService.run({ scheduled: true });
    if (result.skipped) {
      this.logger.info('News bulletin skipped: %s', result.reason ?? 'unknown');
    } else if (result.created) {
      this.logger.info('News bulletin created: %s (%d new stories)', result.path, result.newStoryCount);
    }
  }
}
