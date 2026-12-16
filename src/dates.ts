/** Day keys are local calendar dates in `YYYY-MM-DD` form, which sort as strings. */

const formatters = new Map<string, Intl.DateTimeFormat>();

function formatter(timeZone: string | undefined): Intl.DateTimeFormat {
  const key = timeZone ?? '';
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' });
    formatters.set(key, f);
  }
  return f;
}

/** The calendar day of `date` in `timeZone` (the system zone when omitted). */
export function dayKey(date: Date, timeZone?: string): string {
  const parts = formatter(timeZone).formatToParts(date);
  const get = (type: string): string => parts.find((p) => p.type === type)?.value ?? '';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

const QUARTER_HOUR = 15 * 60 * 1000;
const byQuarterHour = new Map<string, string>();

/**
 * Day key for a time in milliseconds. Every time zone offset is a multiple of
 * 15 minutes, so results are memoised per quarter hour: scans convert tens of
 * thousands of times and `Intl` formatting is slow.
 */
export function dayKeyFromTime(time: number, timeZone?: string): string {
  const memoKey = `${timeZone ?? ''}|${Math.floor(time / QUARTER_HOUR)}`;
  let day = byQuarterHour.get(memoKey);
  if (day === undefined) {
    day = dayKey(new Date(time), timeZone);
    byQuarterHour.set(memoKey, day);
  }
  return day;
}

/** Day key for an ISO timestamp from a log line, or null when it is missing or invalid. */
export function dayKeyFromTimestamp(timestamp: unknown, timeZone?: string): string | null {
  if (typeof timestamp !== 'string') return null;
  const date = new Date(timestamp);
  return Number.isNaN(date.getTime()) ? null : dayKey(date, timeZone);
}

function toUtc(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y ?? 1970, (m ?? 1) - 1, d ?? 1));
}

function fromUtc(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(day: string, n: number): string {
  const date = toUtc(day);
  date.setUTCDate(date.getUTCDate() + n);
  return fromUtc(date);
}

/** Monday of the week containing `day`. */
export function weekStart(day: string): string {
  const offset = (toUtc(day).getUTCDay() + 6) % 7;
  return addDays(day, -offset);
}

export function monthStart(day: string): string {
  return `${day.slice(0, 8)}01`;
}

/** e.g. "15 Apr 2026". */
export function formatDay(day: string): string {
  return toUtc(day).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function isDayKey(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && fromUtc(toUtc(value)) === value;
}
