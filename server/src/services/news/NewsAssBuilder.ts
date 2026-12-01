import type { NewsArticle } from './NewsHeadlineService.js';

function esc(text: string): string {
  return text.replace(/\\/g, '\\\\').replace(/\{/g, '(').replace(/\}/g, ')').replace(/\r/g, '').replace(/\n/g, ' ');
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
  articles: NewsArticle[];
  secondsPerStory?: number;
}): { ass: string; totalSeconds: number } {
  const w = opts.width;
  const h = opts.height;
  const per = opts.secondsPerStory ?? 12;
  const totalSeconds = Math.max(30, opts.articles.length * per + 8);
  const events: string[] = [];

  // Header
  events.push(`Dialogue: 2,${fmtTime(0)},${fmtTime(totalSeconds)},Top,,0,0,0,,${esc(opts.header)}`);

  opts.articles.forEach((a, i) => {
    const start = 4 + i * per;
    const end = Math.min(totalSeconds - 2, start + per - 0.5);
    events.push(`Dialogue: 0,${fmtTime(start)},${fmtTime(end)},Headline,,0,0,0,,{\\b1}${esc(a.title)}`);
    const body = esc((a.summary || a.title).slice(0, 220));
    events.push(`Dialogue: 1,${fmtTime(start)},${fmtTime(end)},Caption,,0,0,0,,${body}`);
  });

  if (opts.articles.length === 0) {
    events.push(`Dialogue: 0,${fmtTime(0)},${fmtTime(totalSeconds)},Headline,,0,0,0,,{\\b1}No news headlines available`);
  }

  return {
    totalSeconds,
    ass: `[Script Info]
Title: FlowWire News
ScriptType: v4.00+
WrapStyle: 2
PlayResX: ${w}
PlayResY: ${h}

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Top,DejaVu Sans,36,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,1,0,0,0,100,100,0,0,1,2,0,2,30,30,20,1
Style: Headline,DejaVu Sans,40,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,2,40,40,120,1
Style: Caption,DejaVu Sans,30,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,2,40,40,60,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`,
  };
}
