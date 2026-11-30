import { TargetBreakIntervalSeconds } from './IntroSkipLayout.js';
import type { SpotCandidate } from './types.js';

export function expectedCount(durationSeconds: number): number {
  const interval = TargetBreakIntervalSeconds;
  if (durationSeconds < interval) return 0;
  return Math.floor(durationSeconds / interval);
}

export function selectBreaks(
  candidates: SpotCandidate[],
  durationSeconds: number,
  minGapSeconds: number,
  requireThreshold: boolean,
): SpotCandidate[] {
  for (const c of candidates) c.accepted = false;
  const expected = expectedCount(durationSeconds);
  if (expected <= 0) return [];

  const interval = TargetBreakIntervalSeconds;
  const minGap = Math.max(0, minGapSeconds);
  const ordered = candidates.filter((c) => c.inEligibleWindow && (requireThreshold ? c.meetsThreshold : c.black !== null));
  const picks: SpotCandidate[] = [];

  for (let slot = 0; slot < expected; slot++) {
    const slotStart = slot * interval;
    const slotEnd = slotStart + interval;
    const center = slotStart + interval / 2;
    const lastAt = picks.length === 0 ? Number.NEGATIVE_INFINITY : picks[picks.length - 1]!.atSeconds;
    const choice = ordered
      .filter((c) => c.atSeconds >= slotStart && c.atSeconds < slotEnd)
      .filter((c) => c.atSeconds - lastAt >= minGap - 0.0001)
      .sort((a, b) => b.confidence - a.confidence || Math.abs(a.atSeconds - center) - Math.abs(b.atSeconds - center))[0];
    if (!choice) continue;
    choice.accepted = true;
    picks.push(choice);
  }
  return picks;
}
