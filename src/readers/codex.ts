import { count, isZero, type TokenParts } from '../tokens.js';
import { asRecord, fingerprint, listJsonl, parseJsonLines, readIncremental, type FileCache } from './files.js';
import { parseTime, rowParts, rowTotal, toRow, type Row, type UsageEvent } from './types.js';

interface CodexUsage {
  input: number;
  cached: number;
  cacheWrite: number;
  output: number;
  total: number;
}

/** What one Codex rollout file contributed. */
export interface CodexState {
  sessionId: string;
  /** Last running total seen, so appended lines continue from it. */
  previous: CodexUsage | null;
  /** Per-response records keyed by response id. Preferred when present. */
  records: Record<string, Row>;
  /** Usage derived from running totals, for files written before records existed. */
  fromTotals: Row[];
}

export type CodexCache = Record<string, FileCache<CodexState>>;

/**
 * Reads Codex usage from rollout files (`.jsonl`, or `.jsonl.zst` once Codex
 * compresses them).
 *
 * Newer files contain a `token_usage_record` line per model response, with a
 * unique response id; those are counted once across all files. Older files only
 * have `token_count` events carrying a running total for the session, and usage
 * is the growth of that total.
 *
 * Forked sessions (for example subagents) start with a copy of the parent's
 * history and running total. The first `token_count` of a file therefore counts
 * only its own last turn, never the inherited total.
 */
export function readCodex(sessionDirs: readonly string[], cache: CodexCache = {}): { events: UsageEvent[]; cache: CodexCache } {
  const next: CodexCache = {};
  for (const dir of sessionDirs) {
    for (const file of listJsonl(dir)) {
      const key = fingerprint(file);
      const result = readIncremental(file, cache[key], emptyCodexState, parseCodexText);
      if (result) next[key] = result;
    }
  }
  return { events: codexEvents(Object.entries(next).map(([file, f]) => [file, f.state])), cache: next };
}

export function emptyCodexState(): CodexState {
  return { sessionId: '', previous: null, records: {}, fromTotals: [] };
}

export function parseCodexText(text: string, state: CodexState): void {
  parseJsonLines(text, ['"session_meta"', '"token_count"', '"token_usage_record"'], (value) => {
    const line = asRecord(value);
    const payload = asRecord(line?.payload);
    if (!line || !payload) return;

    if (line.type === 'session_meta') {
      const id = payload.id ?? payload.session_id;
      if (typeof id === 'string' && !state.sessionId) state.sessionId = id;
      return;
    }
    const time = parseTime(line.timestamp);
    if (time === null) return;

    if (line.type === 'token_usage_record') {
      const usage = codexUsage(payload.usage);
      const responseId = payload.response_id;
      if (!usage || typeof responseId !== 'string') return;
      const parts = toParts(usage);
      if (!isZero(parts)) state.records[responseId] = toRow(time, parts);
      return;
    }

    if (line.type !== 'event_msg' || payload.type !== 'token_count') return;
    const info = asRecord(payload.info);
    const current = codexUsage(info?.total_token_usage);
    if (!info || !current) return;

    let delta: CodexUsage | null;
    if (state.previous !== null && current.total >= state.previous.total) delta = difference(current, state.previous);
    else delta = codexUsage(info.last_token_usage); // first event of the file, or the total was reset
    state.previous = current;

    const parts = delta ? toParts(delta) : null;
    if (parts && !isZero(parts)) state.fromTotals.push(toRow(time, parts));
  });
}

/** Combines files: records once per response id, running-total files once per session. */
function codexEvents(files: readonly [string, CodexState][]): UsageEvent[] {
  const records = new Map<string, UsageEvent>();
  const totalsBySession = new Map<string, { sum: number; events: UsageEvent[] }>();
  const toEvent = (state: CodexState, row: Row): UsageEvent => ({
    provider: 'codex',
    time: row[0],
    sessionId: state.sessionId,
    parts: rowParts(row),
  });

  for (const [file, state] of files) {
    const recordEntries = Object.entries(state.records);
    if (recordEntries.length > 0) {
      for (const [id, row] of recordEntries) {
        const existing = records.get(id);
        if (!existing || rowTotal(row) > sumParts(existing.parts)) records.set(id, toEvent(state, row));
      }
      continue;
    }
    // The same session can exist twice (e.g. in sessions and archived_sessions): keep the larger copy.
    const key = state.sessionId || file;
    const sum = state.fromTotals.reduce((s, row) => s + rowTotal(row), 0);
    const existing = totalsBySession.get(key);
    if (!existing || sum > existing.sum) totalsBySession.set(key, { sum, events: state.fromTotals.map((row) => toEvent(state, row)) });
  }
  return [...records.values(), ...[...totalsBySession.values()].flatMap((s) => s.events)];
}

function sumParts(p: TokenParts): number {
  return p.in + p.out + p.cw + p.cr;
}

function codexUsage(value: unknown): CodexUsage | null {
  const u = asRecord(value);
  if (!u) return null;
  const input = count(u.input_tokens);
  const output = count(u.output_tokens);
  return {
    input,
    cached: count(u.cached_input_tokens),
    cacheWrite: count(u.cache_write_input_tokens),
    output,
    total: count(u.total_tokens) || input + output,
  };
}

function difference(a: CodexUsage, b: CodexUsage): CodexUsage {
  return {
    input: Math.max(0, a.input - b.input),
    cached: Math.max(0, a.cached - b.cached),
    cacheWrite: Math.max(0, a.cacheWrite - b.cacheWrite),
    output: Math.max(0, a.output - b.output),
    total: Math.max(0, a.total - b.total),
  };
}

/**
 * Codex follows OpenAI's convention: `input_tokens` includes cached input and
 * `output_tokens` includes reasoning. Cache reads and writes are split out so
 * fresh input is not counted twice.
 */
function toParts(u: CodexUsage): TokenParts {
  return {
    in: Math.max(0, u.input - u.cached - u.cacheWrite),
    out: u.output,
    cw: u.cacheWrite,
    cr: u.cached,
  };
}
