import { inject, injectable } from 'inversify';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { DefaultEmergencySettings } from '@tunarr/types';
import { InjectLogger } from '@/util/inject.js';
import type { Logger } from '@/util/logging/LoggerFactory.js';
import { SimpleTask } from './Task.js';
import { simpleTaskDef } from './TaskRegistry.ts';

async function geocode(query: string): Promise<{ name: string; latitude: number; longitude: number } | null> {
  const q = query.trim();
  const coord = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (coord) return { name: q, latitude: parseFloat(coord[1]!), longitude: parseFloat(coord[2]!) };
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=1`;
  const res = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!res.ok) return null;
  const data = await res.json() as any;
  const r = data?.results?.[0];
  if (!r) return null;
  return { name: r.name ?? q, latitude: r.latitude, longitude: r.longitude };
}

@injectable()
@simpleTaskDef({
  description: 'Tests Emergency Broadcast System settings and checks for active alerts',
})
export class EmergencyAlertCheckTask extends SimpleTask {
  ID = EmergencyAlertCheckTask.name;

  @InjectLogger() declare protected readonly logger: Logger;

  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {
    super();
    this.logLevel = 'info';
  }

  protected async runInternal(): Promise<void> {
    const sys = this.settingsDB.systemSettings() as any;
    const s = { ...DefaultEmergencySettings, ...(sys.emergency ?? {}) };
    this.logger.info('EBS mode: %s, location: %s', s.alertDisplay, s.location || '(none)');

    if (!String(s.location ?? '').trim()) {
      this.logger.warn('EBS: no location configured');
      return;
    }

    const place = await geocode(String(s.location)).catch(() => null);
    if (!place) {
      this.logger.warn('EBS: could not geocode location %s', s.location);
      return;
    }

    const url = `https://api.open-meteo.com/v1/forecast?latitude=${place.latitude}&longitude=${place.longitude}&current=temperature_2m,weather_code,wind_speed_10m&alerts=true&temperature_unit=fahrenheit&wind_speed_unit=mph&timezone=auto`;
    const r = await fetch(url, { signal: AbortSignal.timeout(15000) });
    if (!r.ok) {
      this.logger.warn('EBS: weather service answered %d', r.status);
      return;
    }
    const body = await r.json() as any;
    const alerts = body?.alerts?.alert ?? [];
    this.logger.info('EBS: %d active alert(s) for %s', alerts.length, place.name);
    for (const a of alerts.slice(0, 10)) {
      this.logger.info('EBS alert: %s - %s', a?.event, a?.headline);
    }
  }
}
