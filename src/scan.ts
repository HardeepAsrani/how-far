import { emptyCache, type ScanCache } from './cache.js';
import { dayKeyFromTime } from './dates.js';
import { claudeProjectDirs, codexSessionDirs, type Env } from './paths.js';
import { readClaude } from './readers/claude.js';
import { readCodex } from './readers/codex.js';
import type { UsageEvent } from './readers/types.js';
import { addParts, emptyParts, type TokenParts } from './tokens.js';

export interface ScanResult {
  /** Raw token parts per local calendar day. */
  days: Record<string, TokenParts>;
  events: UsageEvent[];
  sources: { claude: string[]; codex: string[] };
  cache: ScanCache;
}

/**
 * Reads every Claude Code and Codex log that still exists and totals it by day,
 * reusing `cache` so unchanged files are not read again. A damaged cache falls
 * back to a full read.
 */
export function scanUsage(env: Env, home: string, timeZone?: string, cache: ScanCache = emptyCache()): ScanResult {
  const sources = { claude: claudeProjectDirs(env, home), codex: codexSessionDirs(env, home) };
  const read = (c: ScanCache): { events: UsageEvent[]; cache: ScanCache } => {
    const claude = readClaude(sources.claude, c.claude);
    const codex = readCodex(sources.codex, c.codex);
    return { events: [...claude.events, ...codex.events], cache: { version: 1, claude: claude.cache, codex: codex.cache } };
  };
  let result;
  try {
    result = read(cache);
  } catch {
    result = read(emptyCache());
  }
  return { days: totalsByDay(result.events, timeZone), events: result.events, sources, cache: result.cache };
}

export function totalsByDay(events: readonly UsageEvent[], timeZone?: string): Record<string, TokenParts> {
  const days: Record<string, TokenParts> = {};
  for (const event of events) {
    const day = dayKeyFromTime(event.time, timeZone);
    days[day] = addParts(days[day] ?? emptyParts(), event.parts);
  }
  return days;
}

/** Total usage of one Claude Code or Codex session, subagents included. */
export function sessionTotal(events: readonly UsageEvent[], sessionId: string): TokenParts {
  return events.filter((e) => e.sessionId === sessionId).reduce((sum, e) => addParts(sum, e.parts), emptyParts());
}
