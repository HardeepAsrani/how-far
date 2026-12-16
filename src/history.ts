import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { addDays, isDayKey } from './dates.js';
import { addParts, emptyParts, isZero, maxParts, partsFrom, type TokenParts } from './tokens.js';

/** Days kept individually; older days are folded into `archived`. */
export const WINDOW_DAYS = 90;

/**
 * The only state how-far keeps: raw token counts per day for the last
 * {@link WINDOW_DAYS} days, plus one running sum for everything older. Raw parts
 * (not distance) are stored so a change of weights applies to all of history.
 */
export interface History {
  version: 1;
  /** Earliest day with recorded usage. */
  since: string | null;
  /**
   * Time zone used to sort usage into days. Fixed when the history starts, so
   * running in another zone later never files the same usage under two days.
   */
  timeZone: string | null;
  archived: { parts: TokenParts; through: string | null };
  days: Record<string, TokenParts>;
  updatedAt: string | null;
}

export class HistoryError extends Error {}

export function emptyHistory(): History {
  return { version: 1, since: null, timeZone: null, archived: { parts: emptyParts(), through: null }, days: {}, updatedAt: null };
}

/** A missing file is an empty history. A damaged one throws, so it is never overwritten. */
export function loadHistory(file: string): History {
  if (!existsSync(file)) return emptyHistory();
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    throw new HistoryError(`Could not read ${file}: ${(error as Error).message}`);
  }
  return parseHistory(text, file);
}

export function parseHistory(text: string, file = 'history file'): History {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new HistoryError(`${file} is not valid JSON. Fix or move it; how-far will not overwrite it.`);
  }
  const record = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!record || record.version !== 1) {
    throw new HistoryError(`${file} has an unknown format (expected version 1). how-far will not overwrite it.`);
  }
  const archived = (record.archived && typeof record.archived === 'object' ? record.archived : {}) as Record<string, unknown>;
  const days: Record<string, TokenParts> = {};
  const rawDays = record.days && typeof record.days === 'object' ? (record.days as Record<string, unknown>) : {};
  for (const [day, parts] of Object.entries(rawDays)) {
    if (isDayKey(day)) days[day] = partsFrom(parts);
  }
  return {
    version: 1,
    since: isDayKey(record.since) ? record.since : null,
    timeZone: isTimeZone(record.timeZone) ? record.timeZone : null,
    archived: { parts: partsFrom(archived.parts), through: isDayKey(archived.through) ? archived.through : null },
    days,
    updatedAt: typeof record.updatedAt === 'string' ? record.updatedAt : null,
  };
}

/** Writes through a temporary file so an interrupted save never leaves a half-written history. */
export function saveHistory(file: string, history: History): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(history, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
}

/**
 * Merges freshly scanned day totals into the history.
 *
 * - Each day keeps the field-by-field maximum of the stored and scanned counts.
 *   Scans are recomputed from scratch, so re-running never double-counts, and a
 *   day whose logs were partly deleted keeps its earlier, larger count.
 * - Days older than the window are added to `archived` once and then ignored if
 *   their logs are scanned again.
 */
export function mergeHistory(
  history: History,
  scanned: Record<string, TokenParts>,
  today: string,
  windowDays: number = WINDOW_DAYS,
): History {
  const cutoff = addDays(today, -(windowDays - 1));
  const days: Record<string, TokenParts> = {};
  for (const [day, parts] of Object.entries(history.days)) {
    if (!isZero(parts)) days[day] = { ...parts };
  }
  let through = history.archived.through;
  let archivedParts = { ...history.archived.parts };
  let since = history.since;

  for (const day of Object.keys(scanned).sort()) {
    const parts = scanned[day];
    if (!parts || isZero(parts)) continue;
    if (through !== null && day <= through) continue;
    const stored = days[day];
    days[day] = stored ? maxParts(stored, parts) : { ...parts };
  }

  for (const day of Object.keys(days).sort()) {
    since = since === null || day < since ? day : since;
    if (day >= cutoff) continue;
    archivedParts = addParts(archivedParts, days[day] ?? emptyParts());
    through = through === null || day > through ? day : through;
    delete days[day];
  }

  const sorted: Record<string, TokenParts> = {};
  for (const day of Object.keys(days).sort()) sorted[day] = days[day] ?? emptyParts();
  return {
    version: 1,
    since,
    timeZone: history.timeZone,
    archived: { parts: archivedParts, through },
    days: sorted,
    updatedAt: history.updatedAt,
  };
}

export function isTimeZone(value: unknown): value is string {
  if (typeof value !== 'string' || value === '') return false;
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}
