import { inject, injectable } from 'inversify';
import { eq, inArray } from 'drizzle-orm';
import { v4 as uuidv4 } from 'uuid';
import type { ChannelAiConfig, CondensedChannelProgramming } from '@tunarr/types';
import type { UpdateChannelProgrammingRequest } from '@tunarr/types/api';
import { KEYS } from '@/types/inject.js';
import type { IChannelDB } from '@/db/interfaces/IChannelDB.js';
import type { DrizzleDBAccess } from '@/db/schema/index.js';
import { EntityGenre, Genre } from '@/db/schema/Genre.js';
import { Program } from '@/db/schema/Program.js';
import { Tag, TagRelations } from '@/db/schema/Tag.js';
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

function parseReleaseYears(input: string | undefined): Array<{ start: number; end: number }> {
  if (!input) return [];
  const parts = input.split(',').map((p) => p.trim()).filter(Boolean);
  const ranges: Array<{ start: number; end: number }> = [];
  for (const part of parts) {
    const range = part.match(/^(\d{4})\s*-\s*(\d{4})$/);
    if (range) {
      const a = Number(range[1]);
      const b = Number(range[2]);
      ranges.push({ start: Math.min(a, b), end: Math.max(a, b) });
      continue;
    }
    const year = part.match(/^(\d{4})$/);
    if (year) {
      const y = Number(year[1]);
      ranges.push({ start: y, end: y });
    }
  }
  return ranges;
}

function matchesReleaseYear(year: number | null | undefined, ranges: Array<{ start: number; end: number }>): boolean {
  if (ranges.length === 0) return true;
  if (year == null) return false;
  return ranges.some((r) => year >= r.start && year <= r.end);
}

function normalizeList(values: string[] | undefined): Set<string> {
  return new Set((values ?? []).map((v) => v.trim().toLowerCase()).filter(Boolean));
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
        message: 'AI management is not enabled for this channel. Enable it and save first.',
      };
    }

    const condensed = await this.channelDB.loadCondensedLineup(channelId);
    if (!condensed) {
      return { ok: false, message: 'Could not load channel lineup' };
    }

    const allProgramIds = contentProgramIds(condensed);
    if (allProgramIds.length === 0) {
      return {
        ok: false,
        message: 'Channel has no content programs. Add programs to the channel before building an AI schedule.',
      };
    }

    const kinds = pickKinds(aiConfig);
    const yearRanges = parseReleaseYears(aiConfig.releaseYears);
    const genreFilters = normalizeList(aiConfig.genres);
    const tagFilters = normalizeList(aiConfig.tags);

    const candidateIds = allProgramIds.slice(0, 5000);
    const rows = await this.drizzle
      .select({
        uuid: Program.uuid,
        type: Program.type,
        year: Program.year,
        tvShowUuid: Program.tvShowUuid,
      })
      .from(Program)
      .where(inArray(Program.uuid, candidateIds));

    let filteredRows = rows.filter((r) => matchesReleaseYear(r.year, yearRanges));

    if (genreFilters.size > 0 && filteredRows.length > 0) {
      const ids = filteredRows.map((r) => r.uuid);
      const genreRows = await this.drizzle
        .select({ programId: EntityGenre.programId, name: Genre.name })
        .from(EntityGenre)
        .innerJoin(Genre, eq(EntityGenre.genreId, Genre.uuid))
        .where(inArray(EntityGenre.programId, ids));
      const byProgram = new Map<string, Set<string>>();
      for (const gr of genreRows) {
        if (!gr.programId) continue;
        const set = byProgram.get(gr.programId) ?? new Set<string>();
        set.add(gr.name.toLowerCase());
        byProgram.set(gr.programId, set);
      }
      filteredRows = filteredRows.filter((r) => {
        const g = byProgram.get(r.uuid);
        if (!g) return false;
        for (const f of genreFilters) if (g.has(f)) return true;
        return false;
      });
    }

    if (tagFilters.size > 0 && filteredRows.length > 0) {
      const ids = filteredRows.map((r) => r.uuid);
      const tagRows = await this.drizzle
        .select({ programId: TagRelations.programId, tag: Tag.tag })
        .from(TagRelations)
        .innerJoin(Tag, eq(TagRelations.tagId, Tag.uuid))
        .where(inArray(TagRelations.programId, ids));
      const byProgram = new Map<string, Set<string>>();
      for (const tr of tagRows) {
        if (!tr.programId) continue;
        const set = byProgram.get(tr.programId) ?? new Set<string>();
        set.add(tr.tag.toLowerCase());
        byProgram.set(tr.programId, set);
      }
      filteredRows = filteredRows.filter((r) => {
        const t = byProgram.get(r.uuid);
        if (!t) return false;
        for (const f of tagFilters) if (t.has(f)) return true;
        return false;
      });
    }

    const programIds = filteredRows.map((r) => r.uuid);
    if (programIds.length === 0) {
      return {
        ok: false,
        message: 'No channel programs matched the configured AI filters (years/genres/tags/kinds).',
      };
    }

    const wantsMovies = kinds.includes('movie');
    const wantsShows = kinds.some((k) => ['series', 'episode', 'show', 'tv'].includes(k));
    const hasMoviePrograms = filteredRows.some((r) => r.type === 'movie');
    const showIds = [...new Set(filteredRows.map((r) => r.tvShowUuid).filter((v): v is string => !!v))];
    const hasShowPrograms = showIds.length > 0 || filteredRows.some((r) => r.type === 'episode');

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
    } else if (wantsShows && hasShowPrograms && !slots.some((s) => s.type === 'movie') && hasMoviePrograms) {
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

    if (slots.length === 0) {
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
      { channelId, programCount: programIds.length, kinds, slotCount: slots.length, yearRanges, genreFilters: [...genreFilters], tagFilters: [...tagFilters] },
      'Built AI schedule for channel',
    );
    return {
      ok: true,
      message: `AI schedule built with ${programIds.length} programs and ${slots.length} slots.`,
      programsScheduled: programIds.length,
    };
  }
}
