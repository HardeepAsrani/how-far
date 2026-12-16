import { mkdirSync, mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { zstdCompressSync } from 'node:zlib';

export function tempDir(): string {
  return mkdtempSync(join(tmpdir(), 'how-far-test-'));
}

/** Writes JSON lines; a `.zst` path is compressed the way Codex compresses old rollouts. */
export function writeJsonl(path: string, lines: readonly unknown[]): void {
  mkdirSync(dirname(path), { recursive: true });
  const text = lines.map((l) => (typeof l === 'string' ? l : JSON.stringify(l))).join('\n') + '\n';
  writeFileSync(path, path.endsWith('.zst') ? zstdCompressSync(Buffer.from(text)) : text);
}

export interface ClaudeUsage {
  in?: number;
  out?: number;
  cw?: number;
  cr?: number;
}

export function claudeLine(opts: {
  id?: string | null;
  requestId?: string;
  timestamp?: string;
  sessionId?: string;
  usage?: ClaudeUsage;
  type?: string;
  isSidechain?: boolean;
}): Record<string, unknown> {
  const u = opts.usage ?? { out: 10 };
  return {
    type: opts.type ?? 'assistant',
    timestamp: opts.timestamp ?? '2026-12-16T10:00:00.000Z',
    sessionId: opts.sessionId ?? 'session-1',
    requestId: opts.requestId ?? 'req_1',
    isSidechain: opts.isSidechain ?? false,
    cwd: '/secret/project/path',
    message: {
      ...(opts.id === null ? {} : { id: opts.id ?? 'msg_1' }),
      model: 'claude-test',
      content: [{ type: 'text', text: 'a private prompt response' }],
      usage: {
        input_tokens: u.in ?? 0,
        output_tokens: u.out ?? 0,
        cache_creation_input_tokens: u.cw ?? 0,
        cache_read_input_tokens: u.cr ?? 0,
      },
    },
  };
}

export interface CodexTotals {
  input: number;
  cached?: number;
  output: number;
}

function codexUsage(t: CodexTotals): Record<string, number> {
  return {
    input_tokens: t.input,
    cached_input_tokens: t.cached ?? 0,
    cache_write_input_tokens: 0,
    output_tokens: t.output,
    reasoning_output_tokens: 0,
    total_tokens: t.input + t.output,
  };
}

export function codexMeta(id: string, timestamp = '2026-12-16T09:00:00.000Z'): Record<string, unknown> {
  return { timestamp, type: 'session_meta', payload: { id, cwd: '/secret/project/path', source: 'cli' } };
}

export function codexTokenCount(total: CodexTotals, last: CodexTotals, timestamp = '2026-12-16T10:00:00.000Z'): Record<string, unknown> {
  return {
    timestamp,
    type: 'event_msg',
    payload: { type: 'token_count', info: { total_token_usage: codexUsage(total), last_token_usage: codexUsage(last) } },
  };
}

export function codexRecord(responseId: string, usage: CodexTotals, timestamp = '2026-12-16T10:00:00.000Z'): Record<string, unknown> {
  return {
    timestamp,
    type: 'token_usage_record',
    payload: { response_id: responseId, thread_id: 't', usage: codexUsage(usage) },
  };
}
