import { inject, injectable } from 'inversify';
import { inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import type { ChannelAiConfig, CondensedChannelProgramming } from '@tunarr/types';
import type { UpdateChannelProgrammingRequest } from '@tunarr/types/api';
import { KEYS } from '@/types/inject.js';
import type { IChannelDB } from '@/db/interfaces/IChannelDB.js';
import type { DrizzleDBAccess } from '@/db/schema/index.js';
import { Program } from '@/db/schema/Program.js';
import { LoggerFactory } from '@/util/logging/LoggerFactory.js';

const logger = LoggerFactory.child({ className: 'ChannelAiSchedulerService' });

function pickKinds(config: ChannelAiConfig): string[] {
  const kinds = (config.kinds ?? []).map((k) => k.toLowerCase()).filter(Boolean);
  return kinds.length > 0 ? kinds : ['movie', 'series', 'episode'];
}

function contentProgramIds(lineup: CondensedChannelProgramming): string[] {
  const ids = new Set<string>();
  for (const item of lineup.lineup) {
    if (item.type === 'content' && item.id) ids.add(item.id);
  }
  return [...ids];
}

@injectable()
export class ChannelAiSchedulerService {
  constructor(
    @inject(KEYS.ChannelDB) private channelDB: IChannelDB,
    @inject(KEYS.DrizzleDB) private drizzle: DrizzleDBAccess,
  ) {}

  async buildSchedule(channelId: string): Promise<{
    ok: boolean;
    message: string;
    programsScheduled?: number;
  }> {
    const channel = await this.channelDB.getChannel(channelId);
    if (!channel) {
      return { ok: false, message: 'Channel not found' };
    }

    const aiConfig = (channel as any).aiConfig as ChannelAiConfig | undefined;
    if (!aiConfig?.enabled) {
      return {
        ok: false,
        message:
          'AI management is not enabled for this channel. Enable it and save first.',
      };
    }

    const condensed = await this.channelDB.loadCondensedLineup(channelId);
    if (!condensed) {
      return { ok: false, message: 'Could not load channel lineup' };
    }

    const programIds = contentProgramIds(condensed);
    if (programIds.length === 0) {
      return {
        ok: false,
        message:
          'Channel has no content programs. Add programs to the channel before building an AI schedule.',
      };
    }

    const kinds = pickKinds(aiConfig);
    const wantsMovies = kinds.includes('movie');
    const wantsShows = kinds.some((k) =>
      ['series', 'episode', 'show', 'tv'].includes(k),
    );

    const rows = await this.drizzle
      .select({
        uuid: Program.uuid,
        type: Program.type,
        tvShowUuid: Program.tvShowUuid,
      })
      .from(Program)
      .where(inArray(Program.uuid, programIds.slice(0, 5000)));

    const hasMoviePrograms = rows.some((r) => r.type === 'movie');
    const showIds = [
      ...new Set(rows.map((r) => r.tvShowUuid).filter((v): v is string => !!v)),
    ];
    const hasShowPrograms = showIds.length > 0 || rows.some((r) => r.type === 'episode');

    const slots: any[] = [];
    if (wantsMovies && hasMoviePrograms) {
      slots.push({
        type: 'movie',
        id: uuidv4(),
        durationSpec: { type: 'dynamic', programCount: 1 },
        cooldownMs: 0,
        weight: 1,
        order: 'shuffle',
        direction: 'asc',
      });
    }

    if (wantsShows && showIds.length > 0) {
      for (const showId of showIds.slice(0, 50)) {
        slots.push({
          type: 'show',
          id: uuidv4(),
          showId,
          seasonFilter: [],
          seasonExcludeFilter: [],
          durationSpec: { type: 'dynamic', programCount: 1 },
          cooldownMs: 0,
          weight: 1,
          order: 'next',
          direction: 'asc',
        });
      }
    } else if (wantsShows && hasShowPrograms) {
      // Episodes exist but show grouping missing; include movies as fallback if present.
      if (!slots.some((s) => s.type === 'movie') && hasMoviePrograms) {
        slots.push({
          type: 'movie',
          id: uuidv4(),
          durationSpec: { type: 'dynamic', programCount: 1 },
          cooldownMs: 0,
          weight: 1,
          order: 'shuffle',
          direction: 'asc',
        });
      }
    }

    if (slots.length === 0) {
      // Fallback: schedule whatever content exists.
      slots.push({
        type: 'movie',
        id: uuidv4(),
        durationSpec: { type: 'dynamic', programCount: 1 },
        cooldownMs: 0,
        weight: 1,
        order: 'shuffle',
        direction: 'asc',
      });
    }

    const request: UpdateChannelProgrammingRequest = {
      type: 'random',
      programs: programIds,
      schedule: {
        type: 'random',
        flexPreference: 'distribute',
        maxDays: Math.min(30, Math.max(1, aiConfig.horizonDays ?? 7)),
        padMs: Math.max(60000, (aiConfig.slotMinutes ?? 30) * 60 * 1000),
        padStyle: 'slot',
        slots,
        randomDistribution: 'uniform',
        lockWeights: false,
      } as any,
    };

    await this.channelDB.updateLineup(channelId, request);
    logger.info(
      { channelId, programCount: programIds.length, kinds, slotCount: slots.length },
      'Built AI schedule for channel',
    );
    return {
      ok: true,
      message: `AI schedule built with ${programIds.length} programs and ${slots.length} slots.`,
      programsScheduled: programIds.length,
    };
  }
}
