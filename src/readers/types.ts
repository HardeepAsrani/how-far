import type { TokenParts } from '../tokens.js';

export type Provider = 'claude' | 'codex';

/**
 * One counted unit of usage. Only numbers, a time and a session id are kept:
 * prompts, responses, code, paths and project names never leave the reader.
 */
export interface UsageEvent {
  provider: Provider;
  /** Milliseconds since the epoch. */
  time: number;
  sessionId: string;
  parts: TokenParts;
}

/** Compact cached form of usage: `[time, in, out, cw, cr]`. */
export type Row = [number, number, number, number, number];

export function toRow(time: number, p: TokenParts): Row {
  return [time, p.in, p.out, p.cw, p.cr];
}

export function rowParts(row: Row): TokenParts {
  return { in: row[1], out: row[2], cw: row[3], cr: row[4] };
}

export function rowTotal(row: Row): number {
  return row[1] + row[2] + row[3] + row[4];
}

/** Milliseconds since the epoch for an ISO timestamp, or null. */
export function parseTime(value: unknown): number | null {
  if (typeof value !== 'string') return null;
  const time = Date.parse(value);
  return Number.isNaN(time) ? null : time;
}
