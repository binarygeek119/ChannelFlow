import type { FileChapter } from './types.js';

function toMs(seconds: number): number {
  return Math.round(Math.max(0, seconds) * 1000);
}

function escapeName(name: string): string {
  return name.replace(/\\/g, '\\\\').replace(/=/g, '\\=');
}

export function buildFfmetadata(chapters: FileChapter[]): string {
  const ordered = [...chapters].sort((a, b) => a.startSeconds - b.startSeconds);
  let out = ';FFMETADATA1\n';
  for (let i = 0; i < ordered.length; i++) {
    const chapter = ordered[i]!;
    const next = ordered[i + 1];
    const startMs = toMs(chapter.startSeconds);
    const endSeconds =
      chapter.endSeconds > chapter.startSeconds
        ? chapter.endSeconds
        : next
          ? next.startSeconds
          : chapter.startSeconds + 1;
    const endMs = Math.max(startMs + 1, toMs(endSeconds));
    out += '[CHAPTER]\n';
    out += 'TIMEBASE=1/1000\n';
    out += `START=${startMs}\n`;
    out += `END=${endMs}\n`;
    out += `title=${escapeName(chapter.name)}\n`;
  }
  return out;
}
