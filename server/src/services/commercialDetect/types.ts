export interface TimeRange {
  startSeconds: number;
  endSeconds: number;
}

export function timeRangeDuration(r: TimeRange): number {
  return Math.max(0, r.endSeconds - r.startSeconds);
}

export function timeRangeOverlaps(a: TimeRange, b: TimeRange, slackSeconds = 0): boolean {
  return a.startSeconds <= b.endSeconds + slackSeconds && b.startSeconds <= a.endSeconds + slackSeconds;
}

export function timeRangeOverlapSeconds(a: TimeRange, b: TimeRange): number {
  const start = Math.max(a.startSeconds, b.startSeconds);
  const end = Math.min(a.endSeconds, b.endSeconds);
  return Math.max(0, end - start);
}

export function timeRangeIntersect(a: TimeRange, b: TimeRange): TimeRange | null {
  const start = Math.max(a.startSeconds, b.startSeconds);
  const end = Math.min(a.endSeconds, b.endSeconds);
  return end > start ? { startSeconds: start, endSeconds: end } : null;
}

export interface FileChapter {
  startSeconds: number;
  endSeconds: number;
  name: string;
}

export type FileDisposition = 'NoChapters' | 'IntroSkipOnly' | 'SkipFile';

export interface ScanProgress {
  phase: string;
  fraction: number;
  positionSeconds: number;
  durationSeconds: number;
}

export interface MediaProbe {
  durationSeconds: number;
  framesPerSecond: number;
  chapters: FileChapter[];
}

export interface CommercialBreakScanSettings {
  scanEnabled: boolean;
  writeChaptersToFiles: boolean;
  silenceDb: number;
  silenceMinSeconds: number;
  blackPixThreshold: number;
  blackPictureRatio: number;
  blackMinFrames: number;
  confidencePercent: number;
  minGapSeconds: number;
}

export function defaultCommercialBreakScanSettings(): CommercialBreakScanSettings {
  return {
    scanEnabled: false,
    writeChaptersToFiles: false,
    silenceDb: -40,
    silenceMinSeconds: 0.3,
    blackPixThreshold: 0.1,
    blackPictureRatio: 0.95,
    blackMinFrames: 6,
    confidencePercent: 70,
    minGapSeconds: 480,
  };
}

export function clampScanSettings(s: CommercialBreakScanSettings): CommercialBreakScanSettings {
  return {
    ...s,
    silenceDb: clamp(s.silenceDb, -90, 0),
    silenceMinSeconds: clamp(s.silenceMinSeconds, 0.05, 5),
    blackPixThreshold: clamp(s.blackPixThreshold, 0.01, 0.5),
    blackPictureRatio: clamp(s.blackPictureRatio, 0.5, 1),
    blackMinFrames: Math.round(clamp(s.blackMinFrames, 1, 120)),
    confidencePercent: Math.round(clamp(s.confidencePercent, 1, 100)),
    minGapSeconds: clamp(s.minGapSeconds, 60, 1800),
  };
}

export function blackMinSeconds(s: CommercialBreakScanSettings, framesPerSecond: number): number {
  const fps = framesPerSecond > 1 && framesPerSecond < 240 ? framesPerSecond : 30;
  return Math.max(1, s.blackMinFrames) / fps;
}

function clamp(v: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, v));
}

export interface SpotCandidate {
  black: TimeRange | null;
  silence: TimeRange | null;
  atSeconds: number;
  confidence: number;
  inEligibleWindow: boolean;
  meetsThreshold: boolean;
  accepted: boolean;
  name: string;
}
