import { inject, injectable } from 'inversify';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { DefaultNewsSettings } from '@tunarr/types';
import { InjectLogger } from '@/util/inject.js';
import type { Logger } from '@/util/logging/LoggerFactory.js';
import { SimpleTask } from './Task.js';
import { simpleTaskDef } from './TaskRegistry.ts';

@injectable()
@simpleTaskDef({
  description: 'Checks news bulletin generation configuration and headline availability',
})
export class NewsBulletinGenerateTask extends SimpleTask {
  ID = NewsBulletinGenerateTask.name;

  @InjectLogger() declare protected readonly logger: Logger;

  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {
    super();
    this.logLevel = 'info';
  }

  protected async runInternal(): Promise<void> {
    const sys = this.settingsDB.systemSettings() as any;
    const settings = { ...DefaultNewsSettings, ...(sys.news ?? {}) };
    const enabledFeeds = (settings.feeds ?? []).filter((f: any) => f?.enabled && f?.url).length;
    this.logger.info(
      'News bulletin config: enabled=%s feeds=%d refresh=%dm articleCount=%d',
      !!settings.bulletinEnabled,
      enabledFeeds,
      settings.refreshMinutes,
      settings.articleCount,
    );
    if (!settings.bulletinEnabled) {
      this.logger.warn('News bulletin generation is disabled in settings');
      return;
    }
    if (enabledFeeds === 0) {
      this.logger.warn('No enabled news feeds configured');
      return;
    }
    this.logger.info('News bulletin generation pipeline is not fully implemented in v4 yet; headline feeds are configured.');
  }
}
