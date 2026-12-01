export type NewsBeat = {
  start: number;
  end: number;
  title: string;
  body: string;
  imagePath?: string;
  anchor?: boolean; // anchor/presenter beat (no story image window)
};

export type NewsImageWindow = { path: string; start: number; end: number };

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

function captionLine(body: string, title: string): string {
  const text = (body || title || '').trim();
  return text.split(/\s+/).filter(Boolean).join(' ');
}

function buildCaptionCrawl(text: string, playX: number, playY: number, durationSeconds: number): string {
  const line = esc(text);
  const pxPerChar = 22;
  const y = Math.max(40, playY - 44);
  const x1 = playX + 48;
  const textWidth = Math.max(playX / 2, line.length * pxPerChar);
  const available = Math.max(durationSeconds, 0.5);
  const moveSeconds = Math.max(0.4, available - 0.25);
  const x2 = -textWidth;
  const endMs = Math.round(moveSeconds * 1000);
  return `{\\q2\\move(${x1},${y},${x2},${y},0,${endMs})}${line}`;
}

export function buildNewsAss(opts: {
  width: number;
  height: number;
  beats: NewsBeat[];
  totalSeconds: number;
  presenter?: string;
  presenterStartSeconds?: number;
  presenterEndSeconds?: number;
}): string {
  const { width: w, height: h } = opts;
  const events: string[] = [];

  for (const b of opts.beats) {
    if (b.end <= b.start) continue;
    const start = fmtTime(b.start);
    const end = fmtTime(b.end);
    // anchor beats: show presenter portrait window, no headline/caption crawl
    if (b.anchor) {
      continue;
    }
    if (b.title?.trim()) {
      events.push(`Dialogue: 0,${start},${end},Headline,,0,0,0,,{\\b1}${esc(b.title)}{\\b0}`);
    }
    const caption = captionLine(b.body, b.title);
    if (caption && caption.toLowerCase() !== (b.title || '').trim().toLowerCase()) {
      events.push(`Dialogue: 1,${start},${end},Caption,,0,0,0,,${buildCaptionCrawl(caption, w, h, b.end - b.start)}`);
    }
  }

  if (opts.presenter?.trim()) {
    const pStart = fmtTime(opts.presenterStartSeconds ?? 0);
    const pEnd = fmtTime(opts.presenterEndSeconds ?? opts.totalSeconds);
    events.push(`Dialogue: 2,${pStart},${pEnd},Presenter,,0,0,0,,${esc(opts.presenter.trim())}`);
  }

  if (events.length === 0) {
    events.push(`Dialogue: 0,0:00:00.00,${fmtTime(opts.totalSeconds)},Headline,,0,0,0,,{\\b1}FlowWire News`);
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
Style: Headline,Liberation Sans,32,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,2,36,36,108,1
Style: Caption,Liberation Sans,40,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,4,0,0,0,1
Style: Presenter,Liberation Sans,18,&H00FFFFFF,&H000000FF,&H00000000,&H80000000,0,0,0,0,100,100,0,0,1,2,0,9,24,24,16,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join('\n')}
`;
}

export function buildSimpleBeats(
  articles: Array<{ title: string; summary: string; imageUrl?: string }>,
  opts: { intro?: string; outro?: string; secondsPerStory?: number; introSeconds?: number; outroSeconds?: number },
): { beats: NewsBeat[]; storyWindowStart: number; storyWindowEnd: number; totalSeconds: number } {
  const per = opts.secondsPerStory ?? 12;
  const introSec = opts.introSeconds ?? 5;
  const outroSec = opts.outroSeconds ?? 5;
  const beats: NewsBeat[] = [];
  let t = introSec;
  for (const a of articles) {
    beats.push({ start: t, end: t + per - 0.3, title: a.title, body: a.summary || a.title, anchor: false });
    t += per;
  }
  const storyWindowStart = introSec;
  const storyWindowEnd = Math.max(introSec + 1, t - 0.3);
  // anchor intro/outro windows - no headline/caption; logo/portrait handled by video graph
  if (introSec > 0.5) {
    beats.unshift({ start: 0, end: introSec, title: '', body: opts.intro ?? '', anchor: true });
  }
  if (outroSec > 0.5) {
    beats.push({ start: storyWindowEnd, end: storyWindowEnd + outroSec, title: '', body: opts.outro ?? '', anchor: true });
  }
  const totalSeconds = Math.max(30, storyWindowEnd + outroSec);
  return { beats, storyWindowStart, storyWindowEnd, totalSeconds };
}
