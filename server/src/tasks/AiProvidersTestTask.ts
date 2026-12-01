import { inject, injectable } from 'inversify';
import { KEYS } from '@/types/inject.js';
import type { ISettingsDB } from '@/db/interfaces/ISettingsDB.js';
import { InjectLogger } from '@/util/inject.js';
import type { Logger } from '@/util/logging/LoggerFactory.js';
import { SimpleTask } from './Task.js';
import { simpleTaskDef } from './TaskRegistry.ts';

async function testProvider(p: any) {
  const baseUrl = String(p.baseUrl ?? '').trim().replace(/\/+$/, '');
  const started = Date.now();
  try {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (p.apiKey && !p.ollama) headers.authorization = `Bearer ${p.apiKey}`;
    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      body: JSON.stringify({
        model: p.model ?? 'gpt-4o-mini',
        messages: [{ role: 'user', content: 'Say OK' }],
        max_tokens: 5,
      }),
      signal: AbortSignal.timeout(15000),
    });
    return { ok: res.ok, detail: res.ok ? `responded in ${Date.now() - started}ms` : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, detail: e instanceof Error ? e.message : String(e) };
  }
}

@injectable()
@simpleTaskDef({
  description: 'Tests all enabled AI providers',
})
export class AiProvidersTestTask extends SimpleTask {
  ID = AiProvidersTestTask.name;

  @InjectLogger() declare protected readonly logger: Logger;

  constructor(@inject(KEYS.SettingsDB) private settingsDB: ISettingsDB) {
    super();
    this.logLevel = 'info';
  }

  protected async runInternal(): Promise<void> {
    const sys = this.settingsDB.systemSettings() as any;
    const providers = (sys.ai?.providers ?? []).filter((p: any) => p.enabled).sort((a: any, b: any) => (a.priority ?? 0) - (b.priority ?? 0));
    if (providers.length === 0) {
      this.logger.info('No enabled AI providers configured');
      return;
    }
    for (const p of providers) {
      const result = await testProvider(p);
      this.logger.info('AI provider %s: %s (%s)', p.name || p.id, result.ok ? 'OK' : 'FAILED', result.detail);
    }
  }
}
