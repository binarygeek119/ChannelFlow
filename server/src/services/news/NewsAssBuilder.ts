import type { NewsArticle } from './NewsHeadlineService.js';

export type NewsBeat = {
  start: number;
  end: number;
  title: string;
  body: string;
  imagePath?: string;
  anchor?: boolean;
};

function esc(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\r/g, '').replace(/\n/g, ' ').trim();
}
function fmtTime(seconds: number): string {
  const s = Math.max(0, seconds);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const cs = Math.floor((s - Math.floor(s)) * 100);
  return `${h}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

export function buildNewsAss(opts: {
  width: number;
  height: number;
  header: string;
  beats: NewsBeat[];
  totalSeconds: number;
  anchorName?: string;
}): string {
  const { width: w, height: h } = opts;
  const events: string[] = [];
  events.push(`Dialogue: 4,${fmtTime(0)},${fmtTime(opts.totalSeconds)},Top,,0,0,0,,${esc(opts.header)}`);
  if (opts.anchorName) {
    events.push(`Dialogue: 4,${fmtTime(0)},${fmtTime(Math.min(6, opts.totalSeconds))},Anchor,,0,0,0,,${esc(opts.anchorName)}`);
  }

  for (const b of opts.beats) {
    if (b.end <= b.start) continue;
    const start = fmtTime(b.start);
    const end = fmtTime(b.end);
    if (b.anchor) {
      events.push(`Dialogue: 3,${start},${end},Anchor,,0,0,0,,${esc(b.title)}`);
      if (b.body) events.push(`Dialogue: 2,${start},${end},Body,,0,0,0,,${esc(b.body)}`);
      continue;
    }
    events.push(`Dialogue: 1,${start},${end},Headline,,0,0,0,,{\\b1}${esc(b.title)}`);
    const body = esc(b.body.slice(0, 260));
    if (body) events.push(`Dialogue: 0,${start},${end},Body,,0,0,0,,${body}`);
  }

  return `[Script Info]
Title: FlowWire News
ScriptType: v4.00+
WrapStyle: 2
PlayResX: ${w}
PlayResY: ${h}
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Top,DejaVu Sans,38,&H00FFFFFF,&H000000FF,&H00000000,&HCC000000,1,0,0,0,100,100,0,0,3,0,0,2,30,30,18,1
Style: Headline,DejaVu Sans,42,&H00FFFFFF,&H000000FF,&H00000000,&HCC111827,1,0,0,0,100,100,0,0,3,0,0,2,50,420,118,1
Style: Body,DejaVu Sans,30,&H00FFFFFF,&H000000FF,&H00000000,&HCC111827,0,0,0,0,100,100,0,0,3,0,0,2,50,420,58,1
Style: Anchor,DejaVu Sans,34,&H0000D4FF,&H000000FF,&H00000000,&HCC000000,1,0,0,0,100,100,0,0,3,0,0,1,40,40,40,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`;
}

export function buildSimpleBeats(articles: NewsArticle[], opts: { intro?: string; outro?: string; secondsPerStory?: number; startOffset?: number }): { beats: NewsBeat[]; totalSeconds: number } {
  const per = opts.secondsPerStory ?? 12;
  const startOffset = opts.startOffset ?? 2;
  const beats: NewsBeat[] = [];
  let t = startOffset;
  if (opts.intro) { beats.push({ start: 0.5, end: Math.min(6, startOffset + 2), title: 'Breaking News', body: opts.intro, anchor: true }); }
  for (const a of articles) {
    beats.push({ start: t, end: t + per - 0.4, title: a.title, body: a.summary || a.title, imagePath: undefined });
    t += per;
  }
  if (opts.outro) { beats.push({ start: t, end: t + 5, title: 'FlowWire News', body: opts.outro, anchor: true }); t += 6; }
  return { beats, totalSeconds: Math.max(30, t + 2) };
}
