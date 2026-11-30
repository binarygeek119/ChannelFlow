import { isBreakName } from './BreakChapterNamer.js';
import type { FileChapter, FileDisposition, TimeRange } from './types.js';
import { timeRangeOverlaps } from './types.js';

const introSkipNames = new Set(['intro', 'preview', 'recap', 'commercial', 'outro']);
const openingNames = new Set(['intro', 'preview', 'recap']);

export const EdgePadSeconds = 3;
export const NearStartSeconds = 300;
export const NearStartFraction = 0.15;
export const PairSlackSeconds = 0.4;
export const TargetBreakIntervalSeconds = 600;

export function isIntroSkipName(name: string | null | undefined): boolean {
  return !!name && introSkipNames.has(name.trim().toLowerCase());
}

export function isOpeningOrOutroName(name: string | null | undefined): boolean {
  if (!name) return false;
  const t = name.trim().toLowerCase();
  return openingNames.has(t) || t === 'outro';
}

export function isAllowedExistingName(name: string | null | undefined): boolean {
  return isIntroSkipName(name) || isBreakName(name);
}

export function classifyChapters(chapters: FileChapter[]): FileDisposition {
  if (chapters.length === 0) return 'NoChapters';
  return chapters.every((c) => isAllowedExistingName(c.name)) ? 'IntroSkipOnly' : 'SkipFile';
}

export function eligibleWindows(chapters: FileChapter[], durationSeconds: number): TimeRange[] {
  const duration = Math.max(durationSeconds, 0);
  if (duration <= EdgePadSeconds * 2) return [];
  const disposition = classifyChapters(chapters);
  if (disposition === 'SkipFile') return [];

  let windowStart = EdgePadSeconds;
  let windowEnd = Math.max(EdgePadSeconds, duration - EdgePadSeconds);
  const blocked: TimeRange[] = [];

  if (disposition === 'IntroSkipOnly') {
    const nearStart = Math.min(NearStartSeconds, duration * NearStartFraction);
    let openingEnd = 0;
    let outroStart = duration;
    for (const chapter of chapters) {
      const range = { startSeconds: chapter.startSeconds, endSeconds: Math.max(chapter.startSeconds, chapter.endSeconds) };
      blocked.push(range);
      const name = chapter.name.trim().toLowerCase();
      if (openingNames.has(name) && chapter.startSeconds <= nearStart) {
        openingEnd = Math.max(openingEnd, range.endSeconds);
      }
      if (name === 'outro') {
        outroStart = Math.min(outroStart, chapter.startSeconds);
      }
    }
    windowStart = Math.max(windowStart, openingEnd);
    windowEnd = Math.min(windowEnd, outroStart);
  }

  if (windowEnd <= windowStart + 0.5) return [];
  return subtract({ startSeconds: windowStart, endSeconds: windowEnd }, blocked);
}

export function containsWindow(windows: TimeRange[], seconds: number): boolean {
  return windows.some((w) => seconds >= w.startSeconds && seconds <= w.endSeconds);
}

function subtract(span: TimeRange, blocked: TimeRange[]): TimeRange[] {
  let remaining: TimeRange[] = [span];
  for (const hole of [...blocked].sort((a, b) => a.startSeconds - b.startSeconds)) {
    const next: TimeRange[] = [];
    for (const piece of remaining) {
      if (!timeRangeOverlaps(piece, hole)) {
        next.push(piece);
        continue;
      }
      if (hole.startSeconds - piece.startSeconds >= 0.4) {
        next.push({ startSeconds: piece.startSeconds, endSeconds: Math.min(piece.endSeconds, hole.startSeconds) });
      }
      if (piece.endSeconds - hole.endSeconds >= 0.4) {
        next.push({ startSeconds: Math.max(piece.startSeconds, hole.endSeconds), endSeconds: piece.endSeconds });
      }
    }
    remaining = next;
  }
  return remaining;
}
