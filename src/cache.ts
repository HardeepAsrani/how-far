import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { ClaudeCache } from './readers/claude.js';
import type { CodexCache } from './readers/codex.js';

/**
 * What has already been read from each log file, so later runs only read new
 * lines. It holds per-message token counts, times, session ids and message ids:
 * never prompts, responses, code or paths inside the logs. It can be deleted at
 * any time; the next run rebuilds it.
 */
export interface ScanCache {
  version: 1;
  claude: ClaudeCache;
  codex: CodexCache;
}

export function emptyCache(): ScanCache {
  return { version: 1, claude: {}, codex: {} };
}

/** Anything missing, unreadable or from another version is treated as empty. */
export function loadCache(file: string): ScanCache {
  if (!existsSync(file)) return emptyCache();
  try {
    const raw = JSON.parse(readFileSync(file, 'utf8')) as Partial<ScanCache> | null;
    if (!raw || raw.version !== 1 || typeof raw.claude !== 'object' || typeof raw.codex !== 'object' || !raw.claude || !raw.codex) {
      return emptyCache();
    }
    return { version: 1, claude: raw.claude, codex: raw.codex };
  } catch {
    return emptyCache();
  }
}

export function saveCache(file: string, cache: ScanCache): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, JSON.stringify(cache), 'utf8');
  renameSync(temp, file);
}
