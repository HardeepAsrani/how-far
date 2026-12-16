import { loadConfig } from './config.js';
import { dayKey } from './dates.js';
import { formatKm } from './format.js';
import { loadHistory } from './history.js';
import { describeDistance, KM_PER_TOKEN } from './milestones.js';
import { loadProgress, unseenItems } from './progress.js';
import { buildReport } from './report.js';
import { emptyParts, weighted, type TokenParts } from './tokens.js';
import type { Files } from './update.js';

/**
 * A Codex status line provider: a small MCP server over stdio that Codex asks for its footer.
 * Codex (0.177+, "Custom status line" in /experimental) sends the thread's token usage with
 * each read; the all-time distance comes from the history file, which a background
 * `how-far sync` refreshes at most once a minute so reads stay fast.
 */

const URI = 'ui://how-far/footer';
const TOOL = {
  name: 'statusline',
  title: 'how-far',
  description: 'Show how far your AI coding has taken you in the Codex footer.',
  inputSchema: { type: 'object', properties: {} },
  _meta: { 'openai/ui': { entrypoints: [{ type: 'statusline', resourceUri: URI }] } },
};
const SYNC_EVERY_MS = 60_000;

export interface ProviderContext {
  files: Files;
  now(): Date;
  /** Starts `how-far sync --quiet` in the background; calls `done` when it exits. */
  sync(done: () => void): void;
}

type Json = Record<string, unknown>;

/** The parts of Codex's status line UI tree that how-far uses. */
export type UiNode = string | UiText | UiBold | UiRow;
interface UiText {
  type: 'text';
  props?: { color?: string };
  children: UiNode[];
}
interface UiBold {
  type: 'bold';
  children: UiNode[];
}
interface UiRow {
  type: 'row';
  props: { gap: number; rowGap?: number; wrap?: 'wrap' | 'nowrap' };
  children: UiNode[];
}
const dim = (text: string): UiText => ({ type: 'text', props: { color: 'status-metadata' }, children: [text] });
const record = (value: unknown): Json => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Json) : {});
const count = (value: unknown): number => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0);

/** The thread's tokens from Codex's snapshot. Fresh input is what is left after cache reads and writes. */
export function threadParts(state: unknown): TokenParts | null {
  const total = record(record(record(record(state).thread).usage).total);
  if (Object.keys(total).length === 0) return null;
  const cr = count(total.cache_read_input_tokens);
  const cw = count(total.cache_write_input_tokens);
  const other = total.other_input_tokens === undefined ? count(total.total_input_tokens) - cr - cw : count(total.other_input_tokens);
  return { ...emptyParts(), in: Math.max(0, other), out: count(total.output_tokens), cw, cr };
}

export function createProvider(context: ProviderContext) {
  let lastSync = -Infinity;
  let syncing = false;

  function maybeSync(): void {
    const now = context.now().getTime();
    if (syncing || now - lastSync < SYNC_EVERY_MS) return;
    syncing = true;
    lastSync = now;
    context.sync(() => {
      syncing = false;
    });
  }

  function footer(state: unknown): UiRow {
    maybeSync();
    const { config } = loadConfig(context.files.config);
    const km = (parts: TokenParts) => weighted(parts, config.weights) * KM_PER_TOKEN;
    const items: UiNode[] = [];
    const thread = threadParts(state);
    if (thread) items.push(field('This thread', formatKm(km(thread))));
    try {
      const history = loadHistory(context.files.history);
      const today = dayKey(context.now(), history.timeZone ?? undefined);
      const all = buildReport(history, today, config.weights, false).periods.all.km;
      let fresh;
      try {
        fresh = unseenItems(loadProgress(context.files.progress)).milestones.at(-1);
      } catch {
        fresh = undefined;
      }
      items.push(field('All time', formatKm(all)));
      items.push(dim(fresh ? `✨ just passed ${fresh.name}` : describeDistance(all)));
    } catch {
      items.push(dim('run how-far in a terminal to see what went wrong'));
    }
    return { type: 'row', props: { gap: 1, rowGap: 0, wrap: 'wrap' }, children: ['🚀', ...withDots(items)] };
  }

  /** Answers one JSON-RPC request. Returns undefined for notifications, which get no reply. */
  function handle(message: unknown): Json | undefined {
    const request = record(message);
    if (!('id' in request)) return undefined;
    const reply = (result: unknown): Json => ({ jsonrpc: '2.0', id: request.id, result });
    const fail = (code: number, text: string): Json => ({ jsonrpc: '2.0', id: request.id, error: { code, message: text } });
    const params = record(request.params);
    switch (request.method) {
      case 'initialize':
        return reply({
          protocolVersion: typeof params.protocolVersion === 'string' ? params.protocolVersion : '2025-06-18',
          capabilities: { tools: {}, resources: {} },
          serverInfo: { name: 'how-far', version: '1' },
        });
      case 'ping':
        return reply({});
      case 'tools/list':
        return reply({ tools: [TOOL] });
      case 'tools/call':
        if (params.name !== TOOL.name) return fail(-32602, 'Unknown tool');
        return reply({ content: [{ type: 'text', text: `The how-far status line is ${URI}.` }] });
      case 'resources/list':
        return reply({ resources: [{ name: 'footer', uri: URI, mimeType: 'application/json' }] });
      case 'resources/templates/list':
        return reply({ resourceTemplates: [] });
      case 'resources/read': {
        if (params.uri !== URI) return fail(-32602, 'Unknown resource');
        const state = record(params._meta)['com.openai/codex-statusline-state'];
        return reply({ contents: [{ uri: URI, mimeType: 'application/json', text: JSON.stringify(footer(state)) }] });
      }
      default:
        return fail(-32601, 'Method not found');
    }
  }

  return { handle };
}

function field(label: string, value: string): UiText {
  return { type: 'text', children: [`${label} `, { type: 'bold', children: [value] }] };
}

function withDots(items: UiNode[]): UiNode[] {
  return items.flatMap((item, i) => (i === 0 ? [item] : [dim('·'), item]));
}

/** Reads newline-delimited JSON-RPC from `lines` and writes one reply line per request. */
export async function serve(lines: AsyncIterable<string>, write: (line: string) => void, context: ProviderContext): Promise<void> {
  const provider = createProvider(context);
  for await (const line of lines) {
    if (!line.trim()) continue;
    let message: unknown;
    try {
      message = JSON.parse(line);
    } catch {
      write(`${JSON.stringify({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })}\n`);
      continue;
    }
    let reply: Json | undefined;
    try {
      reply = provider.handle(message);
    } catch {
      reply = { jsonrpc: '2.0', id: record(message).id ?? null, error: { code: -32603, message: 'Internal error' } };
    }
    if (reply) write(`${JSON.stringify(reply)}\n`);
  }
}
