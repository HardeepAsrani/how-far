import { count, isZero, type TokenParts } from '../tokens.js';
import { asRecord, fingerprint, listJsonl, parseJsonLines, readIncremental, type FileCache } from './files.js';
import { parseTime, rowParts, rowTotal, toRow, type Row, type UsageEvent } from './types.js';

/**
 * What one Claude Code log file contributed. Session ids are stored once per
 * file (`sessions`) and referenced by index to keep the cache small.
 */
export interface ClaudeState {
  sessions: string[];
  /** Keyed by `messageId:requestId`; each value is `[sessionIndex, row]`. */
  keyed: Record<string, [number, Row]>;
  /** Usage lines without a message id, which cannot be de-duplicated. */
  unkeyed: [number, Row][];
}

export type ClaudeCache = Record<string, FileCache<ClaudeState>>;

/**
 * Reads Claude Code usage from `<projects>/**\/*.jsonl`, subagent logs included
 * (they carry their parent's session id).
 *
 * Claude Code writes one line per content block, so a single API response can
 * appear several times with the same message id and request id. Those are
 * counted once across all files, keeping the largest usage seen.
 */
export function readClaude(projectDirs: readonly string[], cache: ClaudeCache = {}): { events: UsageEvent[]; cache: ClaudeCache } {
  const next: ClaudeCache = {};
  for (const dir of projectDirs) {
    for (const file of listJsonl(dir)) {
      const key = fingerprint(file);
      const result = readIncremental(file, cache[key], emptyClaudeState, parseClaudeText);
      if (result) next[key] = result;
    }
  }
  return { events: claudeEvents(Object.values(next).map((f) => f.state)), cache: next };
}

export function emptyClaudeState(): ClaudeState {
  return { sessions: [], keyed: {}, unkeyed: [] };
}

export function parseClaudeText(text: string, state: ClaudeState): void {
  parseJsonLines(text, ['"usage"'], (value) => {
    const parsed = claudeLine(value);
    if (!parsed) return;
    let index = state.sessions.indexOf(parsed.sessionId);
    if (index === -1) index = state.sessions.push(parsed.sessionId) - 1;
    const row = toRow(parsed.time, parsed.parts);
    if (parsed.key === null) {
      state.unkeyed.push([index, row]);
      return;
    }
    const existing = state.keyed[parsed.key];
    if (!existing || rowTotal(row) > rowTotal(existing[1])) state.keyed[parsed.key] = [index, row];
  });
}

/** Combines files, counting each message once across all of them. */
function claudeEvents(states: readonly ClaudeState[]): UsageEvent[] {
  const byKey = new Map<string, UsageEvent>();
  const events: UsageEvent[] = [];
  const toEvent = (state: ClaudeState, [index, row]: [number, Row]): UsageEvent => ({
    provider: 'claude',
    time: row[0],
    sessionId: state.sessions[index] ?? '',
    parts: rowParts(row),
  });
  for (const state of states) {
    for (const [key, entry] of Object.entries(state.keyed)) {
      const existing = byKey.get(key);
      if (!existing || rowTotal(entry[1]) > total(existing.parts)) byKey.set(key, toEvent(state, entry));
    }
    for (const entry of state.unkeyed) events.push(toEvent(state, entry));
  }
  return [...byKey.values(), ...events];
}

function total(p: TokenParts): number {
  return p.in + p.out + p.cw + p.cr;
}

/** One log line → usage with its de-duplication key, or null when it carries no usage. */
export function claudeLine(value: unknown): { key: string | null; time: number; sessionId: string; parts: TokenParts } | null {
  const line = asRecord(value);
  const time = parseTime(line?.timestamp);
  if (!line || line.type !== 'assistant' || time === null) return null;
  const message = asRecord(line.message);
  const usage = asRecord(message?.usage);
  if (!message || !usage) return null;

  const parts = {
    in: count(usage.input_tokens),
    out: count(usage.output_tokens),
    cw: count(usage.cache_creation_input_tokens),
    cr: count(usage.cache_read_input_tokens),
  };
  if (isZero(parts)) return null;

  const messageId = typeof message.id === 'string' ? message.id : null;
  const requestId = typeof line.requestId === 'string' ? line.requestId : '';
  return {
    key: messageId ? `${messageId}:${requestId}` : null,
    time,
    sessionId: typeof line.sessionId === 'string' ? line.sessionId : '',
    parts,
  };
}
