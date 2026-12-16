import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { ACHIEVEMENTS, type AchievementContext } from './achievements.js';
import { addDays, dayKeyFromTime, isDayKey } from './dates.js';
import type { History } from './history.js';
import { KM_PER_TOKEN, MILESTONES, type Milestone } from './milestones.js';
import type { UsageEvent } from './readers/types.js';
import { addParts, emptyParts, isZero, maxParts, weighted, type TokenParts, type Weights } from './tokens.js';

/**
 * Permanent progress. Holds only dates and ids: the days with any usage (for
 * streaks), when each milestone and achievement was first reached, and which of
 * those the player has not been shown yet.
 */
export interface Progress {
  version: 1;
  activeDays: string[];
  milestones: Record<string, string>;
  achievements: Record<string, string>;
  /** `m:<id>` or `a:<id>` not yet announced in the summary. */
  unseen: string[];
}

export class ProgressError extends Error {}

export function emptyProgress(): Progress {
  return { version: 1, activeDays: [], milestones: {}, achievements: {}, unseen: [] };
}

export function loadProgress(file: string): Progress {
  if (!existsSync(file)) return emptyProgress();
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, 'utf8'));
  } catch {
    throw new ProgressError(`${file} is not valid JSON. Fix or move it; how-far will not overwrite it.`);
  }
  const r = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : null;
  if (!r || r.version !== 1) throw new ProgressError(`${file} has an unknown format (expected version 1). how-far will not overwrite it.`);
  const dates = (value: unknown): Record<string, string> =>
    Object.fromEntries(Object.entries(value && typeof value === 'object' ? (value as Record<string, unknown>) : {}).filter((e): e is [string, string] => isDayKey(e[1])));
  return {
    version: 1,
    activeDays: Array.isArray(r.activeDays) ? [...new Set(r.activeDays.filter(isDayKey))].sort() : [],
    milestones: dates(r.milestones),
    achievements: dates(r.achievements),
    unseen: Array.isArray(r.unseen) ? r.unseen.filter((u): u is string => typeof u === 'string') : [],
  };
}

export function saveProgress(file: string, progress: Progress): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(progress, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
}

export interface EvaluateInput {
  today: string;
  history: History;
  /** Usage events from the logs that still exist. */
  events: readonly UsageEvent[];
  /** Per-day totals from those logs, which can date milestones inside the archived sum. */
  scannedDays?: Record<string, TokenParts>;
  weights: Weights;
  timeZone?: string;
}

export interface Evaluation {
  progress: Progress;
  context: AchievementContext;
  currentStreak: number;
}

/**
 * Records newly reached milestones and earned achievements. Both are permanent:
 * nothing is ever removed, even if weights change or logs disappear.
 */
export function evaluate(previous: Progress, input: EvaluateInput): Evaluation {
  const km = (parts: TokenParts): number => weighted(parts, input.weights) * KM_PER_TOKEN;
  const progress: Progress = {
    version: 1,
    activeDays: [...previous.activeDays],
    milestones: { ...previous.milestones },
    achievements: { ...previous.achievements },
    unseen: [...previous.unseen],
  };

  // Per-day usage from the history plus any older days still in the logs, which the history has
  // already folded into its archived sum. Each day keeps the larger of the two, as the history does.
  const daily: Record<string, TokenParts> = { ...(input.scannedDays ?? {}) };
  for (const [day, parts] of Object.entries(input.history.days)) daily[day] = daily[day] ? maxParts(daily[day], parts) : parts;

  const active = new Set(progress.activeDays);
  for (const [day, parts] of Object.entries(daily)) if (!isZero(parts)) active.add(day);
  progress.activeDays = [...active].sort();

  const allTimeParts = Object.values(input.history.days).reduce(addParts, { ...input.history.archived.parts });
  const allTimeKm = km(allTimeParts);
  const context: AchievementContext = {
    firstRun: previous.activeDays.length === 0 && Object.keys(previous.achievements).length === 0,
    allTimeKm,
    bestDayKm: Math.max(0, ...Object.values(daily).map(km)),
    bestSessionKm: bestSessionKm(input.events, km),
    twinDay: hasTwinDay(input.events, input.timeZone),
    bestStreak: longestStreak(progress.activeDays),
  };

  const reachedOn = crossingDays(input.history, input.scannedDays ?? {}, km);
  for (const milestone of MILESTONES) {
    if (allTimeKm >= milestone.km && !progress.milestones[milestone.id]) {
      progress.milestones[milestone.id] = reachedOn(milestone.km) ?? input.today;
      progress.unseen.push(`m:${milestone.id}`);
    }
  }
  for (const achievement of ACHIEVEMENTS) {
    if (!progress.achievements[achievement.id] && achievement.earned(context)) {
      progress.achievements[achievement.id] = input.today;
      progress.unseen.push(`a:${achievement.id}`);
    }
  }
  return { progress, context, currentStreak: currentStreak(progress.activeDays, input.today) };
}

/**
 * The day all-time distance first reached a given distance, worked out from the
 * history, so a first run dates milestones passed earlier correctly. Archived
 * days are re-dated from the logs while those still exist; usage whose logs are
 * gone is counted from the first recorded day.
 */
function crossingDays(
  history: History,
  scannedDays: Record<string, TokenParts>,
  km: (p: TokenParts) => number,
): (target: number) => string | null {
  const through = history.archived.through;
  const archivedLogDays = Object.entries(scannedDays).filter(([day]) => through !== null && day <= through);
  const archivedFromLogs = archivedLogDays.reduce((sum, [, parts]) => sum + km(parts), 0);
  // Archived usage without logs any more: placed on the first day of history.
  let total = Math.max(0, km(history.archived.parts) - archivedFromLogs);
  const points: [string, number][] = [];
  if (total > 0) points.push([history.since ?? through ?? '', total]);
  const daily = [...archivedLogDays, ...Object.entries(history.days)].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  for (const [day, parts] of daily) {
    total += km(parts);
    points.push([day, total]);
  }
  return (target) => points.find(([, cumulative]) => cumulative >= target)?.[0] || null;
}

function bestSessionKm(events: readonly UsageEvent[], km: (p: TokenParts) => number): number {
  const sessions = new Map<string, TokenParts>();
  for (const event of events) {
    if (!event.sessionId) continue;
    sessions.set(event.sessionId, addParts(sessions.get(event.sessionId) ?? emptyParts(), event.parts));
  }
  return Math.max(0, ...[...sessions.values()].map(km));
}

function hasTwinDay(events: readonly UsageEvent[], timeZone?: string): boolean {
  const byDay = new Map<string, Set<string>>();
  for (const event of events) {
    const day = dayKeyFromTime(event.time, timeZone);
    const providers = byDay.get(day) ?? new Set<string>();
    providers.add(event.provider);
    if (providers.size > 1) return true;
    byDay.set(day, providers);
  }
  return false;
}

/** Longest run of consecutive days in a sorted list. */
export function longestStreak(days: readonly string[]): number {
  let best = 0;
  let run = 0;
  let previous: string | null = null;
  for (const day of days) {
    run = previous !== null && addDays(previous, 1) === day ? run + 1 : 1;
    best = Math.max(best, run);
    previous = day;
  }
  return best;
}

/** Consecutive active days ending today, or yesterday if today has no usage yet. */
export function currentStreak(days: readonly string[], today: string): number {
  const set = new Set(days);
  let day = set.has(today) ? today : addDays(today, -1);
  let count = 0;
  while (set.has(day)) {
    count++;
    day = addDays(day, -1);
  }
  return count;
}

/** Splits unseen items into milestones (in journey order) and achievement ids. */
export function unseenItems(progress: Progress): { milestones: Milestone[]; achievements: string[] } {
  const ids = new Set(progress.unseen);
  return {
    milestones: MILESTONES.filter((m) => ids.has(`m:${m.id}`)),
    achievements: ACHIEVEMENTS.filter((a) => ids.has(`a:${a.id}`)).map((a) => a.id),
  };
}
