const breakNameRegex = /^break(?:\s+(\d+))?$/i;

export function isBreakName(name: string | null | undefined): boolean {
  return !!name && breakNameRegex.test(name.trim());
}

export function highestIndex(names: Array<string | null | undefined>): number {
  let max = 0;
  for (const name of names) {
    if (!name) continue;
    const match = name.trim().match(breakNameRegex);
    if (!match) continue;
    const index = match[1] ? parseInt(match[1], 10) : 1;
    if (Number.isFinite(index) && index > max) max = index;
  }
  return max;
}

export function formatBreakName(index: number): string {
  return index <= 1 ? 'break' : `break ${index}`;
}

export function nextBreakNames(count: number, existing: Array<string | null | undefined>): string[] {
  const next = highestIndex(existing) + 1;
  const names: string[] = [];
  for (let i = 0; i < Math.max(0, count); i++) names.push(formatBreakName(next + i));
  return names;
}
