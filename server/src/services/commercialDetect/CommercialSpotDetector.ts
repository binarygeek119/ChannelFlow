import { nextBreakNames } from './BreakChapterNamer.js';
import { expectedCount, selectBreaks } from './BreakSpacing.js';
import * as FfmpegTools from './FfmpegTools.js';
import { containsWindow, eligibleWindows, classifyChapters, PairSlackSeconds } from './IntroSkipLayout.js';
import type { CommercialBreakScanSettings, FileDisposition, MediaProbe, ScanProgress, SpotCandidate, TimeRange } from './types.js';
import { clampScanSettings, timeRangeIntersect, timeRangeOverlapSeconds, timeRangeOverlaps } from './types.js';

export interface DetectResult {
  disposition: FileDisposition;
  probe: MediaProbe;
  eligibleWindows: TimeRange[];
  candidates: SpotCandidate[];
  accepted: SpotCandidate[];
  expectedCount: number;
  usedBlackOnlyRetry: boolean;
}

export async function detectCommercials(opts: {
  videoPath: string;
  ffmpegPath: string;
  ffprobePath?: string | null;
  settings: CommercialBreakScanSettings;
  extraExistingNames?: Array<string | null | undefined>;
  onProgress?: (p: ScanProgress) => void;
  signal?: AbortSignal;
}): Promise<DetectResult> {
  const settings = clampScanSettings(opts.settings);
  opts.onProgress?.({ phase: 'Reading file', fraction: 0, positionSeconds: 0, durationSeconds: 0 });
  const probeBin = opts.ffprobePath?.trim() ? opts.ffprobePath : FfmpegTools.resolveFfprobe(opts.ffmpegPath);
  const probe = await FfmpegTools.probeAsync(probeBin, opts.videoPath, opts.signal);
  const disposition = classifyChapters(probe.chapters);
  const windows = eligibleWindows(probe.chapters, probe.durationSeconds);
  const expected = expectedCount(probe.durationSeconds);

  if (disposition === 'SkipFile') {
    opts.onProgress?.({ phase: 'Skipped', fraction: 1, positionSeconds: probe.durationSeconds, durationSeconds: probe.durationSeconds });
    return { disposition, probe, eligibleWindows: windows, candidates: [], accepted: [], expectedCount: expected, usedBlackOnlyRetry: false };
  }

  opts.onProgress?.({ phase: 'Scanning black + silence', fraction: 0, positionSeconds: 0, durationSeconds: probe.durationSeconds });
  const { black, silence } = await FfmpegTools.detectAsync({
    ffmpegPath: opts.ffmpegPath, videoPath: opts.videoPath, settings,
    framesPerSecond: probe.framesPerSecond, detectSilence: true,
    durationSeconds: probe.durationSeconds, phase: 'Scanning black + silence', onProgress: opts.onProgress, signal: opts.signal,
  });

  let candidates = score(black, silence, windows, settings.confidencePercent);
  let accepted = selectBreaks(candidates, probe.durationSeconds, settings.minGapSeconds, true);
  let usedBlackOnly = false;

  if (accepted.length < expected) {
    opts.onProgress?.({ phase: 'Scanning black frames only', fraction: 0, positionSeconds: 0, durationSeconds: probe.durationSeconds });
    const { black: blackOnly } = await FfmpegTools.detectAsync({
      ffmpegPath: opts.ffmpegPath, videoPath: opts.videoPath, settings,
      framesPerSecond: probe.framesPerSecond, detectSilence: false,
      durationSeconds: probe.durationSeconds, phase: 'Scanning black frames only', onProgress: opts.onProgress, signal: opts.signal,
    });
    const retry = score(blackOnly, [], windows, settings.confidencePercent);
    candidates = mergeCandidates(candidates, retry);
    accepted = selectBreaks(candidates, probe.durationSeconds, settings.minGapSeconds, false);
    usedBlackOnly = true;
  }

  const existingNames: Array<string | null | undefined> = probe.chapters.map((c) => c.name);
  if (opts.extraExistingNames) existingNames.push(...opts.extraExistingNames);
  const names = nextBreakNames(accepted.length, existingNames);
  for (let i = 0; i < accepted.length; i++) accepted[i]!.name = names[i]!;

  return { disposition, probe, eligibleWindows: windows, candidates, accepted, expectedCount: expected, usedBlackOnlyRetry: usedBlackOnly };
}

function mergeCandidates(primary: SpotCandidate[], extra: SpotCandidate[]): SpotCandidate[] {
  const merged = [...primary];
  for (const c of extra) {
    if (merged.some((e) => Math.abs(e.atSeconds - c.atSeconds) < 0.25)) continue;
    merged.push(c);
  }
  return merged;
}

function score(black: TimeRange[], silence: TimeRange[], windows: TimeRange[], threshold: number): SpotCandidate[] {
  const usedSilence = new Set<number>();
  const candidates: SpotCandidate[] = [];
  for (const dark of [...black].sort((a, b) => a.startSeconds - b.startSeconds)) {
    let pairIndex = -1;
    let pair: TimeRange | null = null;
    let bestOverlap = -1;
    for (let i = 0; i < silence.length; i++) {
      if (usedSilence.has(i)) continue;
      const quiet = silence[i];
      if (!quiet) continue;
      if (!timeRangeOverlaps(dark, quiet, PairSlackSeconds)) continue;
      const overlap = timeRangeOverlapSeconds(dark, quiet);
      if (overlap > bestOverlap) { bestOverlap = overlap; pair = quiet; pairIndex = i; }
    }
    if (pairIndex >= 0) usedSilence.add(pairIndex);
    candidates.push(makeCandidate(dark, pair, bestOverlap, windows, threshold));
  }
  for (let i = 0; i < silence.length; i++) {
    if (usedSilence.has(i)) continue;
    const quiet = silence[i];
    if (!quiet) continue;
    candidates.push(makeCandidate(null, quiet, 0, windows, threshold));
  }
  return candidates;
}

function makeCandidate(black: TimeRange | null, silence: TimeRange | null, overlapSeconds: number, windows: TimeRange[], threshold: number): SpotCandidate {
  const blackPresent = !!black;
  const silencePresent = !!silence;
  const maxDur = Math.max(black ? black.endSeconds - black.startSeconds : 0, silence ? silence.endSeconds - silence.startSeconds : 0);
  const overlapFrac = blackPresent && silencePresent && maxDur > 0 ? overlapSeconds / maxDur : 0;
  const confidence = Math.min(100, Math.max(0, 100 * ((blackPresent ? 0.45 : 0) + (silencePresent ? 0.45 : 0) + 0.10 * overlapFrac)));
  const at = black && silence
    ? (timeRangeIntersect(silence, black)?.startSeconds ?? Math.min(black.startSeconds, silence.startSeconds))
    : (black?.startSeconds ?? silence?.startSeconds ?? 0);
  const inWindow = containsWindow(windows, at);
  const meets = inWindow && confidence + 0.0001 >= threshold;
  return { black, silence, atSeconds: at, confidence, inEligibleWindow: inWindow, meetsThreshold: meets, accepted: false, name: 'break' };
}
