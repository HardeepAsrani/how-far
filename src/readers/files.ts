import { createHash } from 'node:crypto';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { zstdDecompressSync } from 'node:zlib';

/** Codex compresses older rollout files with zstd. */
const COMPRESSED = '.jsonl.zst';

/** Every `.jsonl` and `.jsonl.zst` file under `dir`, recursively. Unreadable folders are skipped. */
export function listJsonl(dir: string): string[] {
  const out: string[] = [];
  const walk = (current: string): void => {
    let entries;
    try {
      entries = readdirSync(current, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const path = join(current, entry.name);
      if (entry.isDirectory()) walk(path);
      else if (entry.isFile() && (entry.name.endsWith('.jsonl') || entry.name.endsWith(COMPRESSED))) out.push(path);
    }
  };
  walk(dir);
  return out.sort();
}

/**
 * Calls `onLine` with each parsed JSON line that contains one of `needles`. The
 * cheap substring check skips most lines (prompts, tool output) without parsing
 * them. Malformed lines are skipped.
 */
export function parseJsonLines(text: string, needles: readonly string[], onLine: (value: unknown) => void): void {
  let start = 0;
  while (start < text.length) {
    let end = text.indexOf('\n', start);
    if (end === -1) end = text.length;
    const line = text.slice(start, end);
    start = end + 1;
    if (!needles.some((needle) => line.includes(needle))) continue;
    let value: unknown;
    try {
      value = JSON.parse(line);
    } catch {
      continue;
    }
    onLine(value);
  }
}

/**
 * What has been read from one log file. Logs only grow, so when a file gets
 * longer only the new complete lines are parsed and added to `state`.
 */
export interface FileCache<T> {
  size: number;
  mtimeMs: number;
  /** Bytes read so far, always at a line boundary. */
  offset: number;
  /**
   * Hash of the bytes already read, to confirm a longer file was only appended
   * to. A hash, so no log content is stored.
   */
  prefix: string;
  state: T;
}

/**
 * Brings a file's cached state up to date: unchanged files are not read, files
 * that only grew have just their new lines parsed, anything else is read again
 * from the start. Returns null when the file cannot be read.
 */
export function readIncremental<T>(
  file: string,
  cached: FileCache<T> | undefined,
  init: () => T,
  parse: (text: string, state: T) => void,
): FileCache<T> | null {
  let stat;
  try {
    stat = statSync(file);
  } catch {
    return null;
  }
  if (cached && cached.size === stat.size && cached.mtimeMs === stat.mtimeMs) return cached;

  try {
    const raw = readFileSync(file);
    if (file.endsWith(COMPRESSED)) {
      const state = init();
      parse(zstdDecompressSync(raw).toString('utf8'), state);
      return { size: stat.size, mtimeMs: stat.mtimeMs, offset: raw.length, prefix: '', state };
    }
    // A last line without a newline may still be being written; it is read next time.
    const complete = raw.lastIndexOf(10) + 1;
    const appendedOnly =
      cached !== undefined && cached.offset <= complete && fingerprint(raw.subarray(0, cached.offset)) === cached.prefix;
    const state = appendedOnly ? cached.state : init();
    const from = appendedOnly ? cached.offset : 0;
    if (complete > from) parse(raw.subarray(from, complete).toString('utf8'), state);
    return { size: stat.size, mtimeMs: stat.mtimeMs, offset: complete, prefix: fingerprint(raw.subarray(0, complete)), state };
  } catch {
    return null;
  }
}

/** A short hash, so the cache can compare file contents without storing them. */
export function fingerprint(bytes: Buffer | string): string {
  return createHash('sha256').update(bytes).digest('base64url').slice(0, 22);
}

export function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}
