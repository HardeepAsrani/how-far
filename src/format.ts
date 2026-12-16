const SCALES: readonly [number, string][] = [
  [1e12, 'T'],
  [1e9, 'B'],
  [1e6, 'M'],
  [1e3, 'k'],
];

/** 1234 → "1.2k", 410_148_820 → "410M", 5.95e6 → "5.9M". */
export function compactNumber(n: number): string {
  for (const [size, suffix] of SCALES) {
    if (n >= size) return `${trimmed(n / size)}${suffix}`;
  }
  return String(Math.round(n));
}

export const KM_PER_LIGHT_YEAR = 9.4607e12;

/** Distances up to a light-year in km ("410M km"); beyond that in light-years ("2.5 million light-years"). */
export function formatKm(km: number): string {
  if (km < KM_PER_LIGHT_YEAR) return `${compactNumber(km)} km`;
  const ly = km / KM_PER_LIGHT_YEAR;
  return `${largeNumber(ly)} light-year${ly >= 1 && ly < 1.05 ? '' : 's'}`;
}

/** 4.24 → "4.2", 26000 → "26,000", 2.5e6 → "2.5 million", 4.65e10 → "46.5 billion". */
export function largeNumber(n: number): string {
  const words: readonly [number, string][] = [
    [1e12, 'trillion'],
    [1e9, 'billion'],
    [1e6, 'million'],
  ];
  for (const [size, word] of words) {
    if (n >= size) return `${trimmed(n / size)} ${word}`;
  }
  return n < 10 ? trimmed(n) : Math.floor(n).toLocaleString('en');
}

function trimmed(n: number): string {
  // Truncate rather than round so a value never shows as past a boundary it hasn't reached.
  const value = n < 10 ? Math.floor(n * 10) / 10 : Math.floor(n);
  return value.toFixed(n < 10 ? 1 : 0).replace(/\.0$/, '');
}

export function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export interface Style {
  bold(text: string): string;
  dim(text: string): string;
  accent(text: string): string;
}

export function style(color: boolean): Style {
  const wrap = (open: number, close: number) => (text: string) => (color ? `\u001b[${open}m${text}\u001b[${close}m` : text);
  return { bold: wrap(1, 22), dim: wrap(2, 22), accent: wrap(36, 39) };
}

/** Pads to a width, ignoring ANSI colour codes. */
export function pad(text: string, width: number, align: 'left' | 'right' = 'left'): string {
  const visible = text.replace(/\u001b\[\d+m/g, '').length;
  const fill = ' '.repeat(Math.max(0, width - visible));
  return align === 'left' ? text + fill : fill + text;
}

/** A progress bar from 0 to 1: `━━━━●──────`. Plain ASCII when colour is off. */
export function bar(fraction: number, width: number, color: boolean): string {
  const clamped = Math.min(1, Math.max(0, fraction));
  const filled = Math.min(width - 1, Math.round(clamped * (width - 1)));
  const [done, marker, todo] = color ? ['━', '●', '─'] : ['=', '>', '-'];
  return done.repeat(filled) + marker + todo.repeat(width - 1 - filled);
}
