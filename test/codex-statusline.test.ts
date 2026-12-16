import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
import { createProvider, threadParts } from '../src/codex-statusline.js';
import { howFarFiles } from '../src/update.js';
import { setup, withUsage } from './cli-helpers.js';

const URI = 'ui://how-far/footer';
const snapshot = (total: Record<string, number> | null) => ({
  thread: { id: 't', name: null, agent: { state: 'ready' }, model: { display_name: 'GPT', provider: 'openai' }, workspace: { cwd: '/x' }, usage: { context: {}, ...(total ? { total } : {}) } },
});
const read = (state: unknown) => ({ jsonrpc: '2.0', id: 3, method: 'resources/read', params: { uri: URI, _meta: { 'com.openai/codex-statusline-state': state } } });
/** All the text in a UI tree, in order. */
const text = (node: unknown): string =>
  typeof node === 'string' ? node : Array.isArray(node) ? node.map(text).join(' ') : node && typeof node === 'object' ? text((node as { children?: unknown }).children ?? []) : '';

function provider(home: string, syncs: string[] = []) {
  return createProvider({ files: howFarFiles({}, home), now: () => new Date('2026-12-16T12:00:00Z'), sync: (done) => (syncs.push('sync'), done()) });
}

test('codex status line: advertises one statusline entrypoint', () => {
  const p = provider(setup().home);
  const init = p.handle({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18' } }) as { result: { protocolVersion: string } };
  assert.equal(init.result.protocolVersion, '2025-06-18');
  assert.equal(p.handle({ jsonrpc: '2.0', method: 'notifications/initialized' }), undefined, 'notifications get no reply');
  const tools = p.handle({ jsonrpc: '2.0', id: 2, method: 'tools/list' }) as { result: { tools: { _meta: Record<string, { entrypoints: unknown[] }> }[] } };
  assert.deepEqual(tools.result.tools[0]?._meta['openai/ui']?.entrypoints, [{ type: 'statusline', resourceUri: URI }]);
  const unknown = p.handle({ jsonrpc: '2.0', id: 9, method: 'nope' }) as { error: { code: number } };
  assert.equal(unknown.error.code, -32601);
});

test('codex status line: shows this thread and all time from the history', async () => {
  const { home, exec } = setup();
  withUsage(home);
  await exec(['sync']);
  const syncs: string[] = [];
  const p = provider(home, syncs);
  const reply = p.handle(read(snapshot({ total_input_tokens: 1_000_000, cache_read_input_tokens: 900_000, cache_write_input_tokens: 0, other_input_tokens: 100_000, output_tokens: 50_000 }))) as {
    result: { contents: { mimeType: string; text: string }[] };
  };
  const content = reply.result.contents[0]!;
  assert.equal(content.mimeType, 'application/json');
  // 100k fresh × 0.25 + 50k out + 900k cached × 0.025 = 97.5k km, shown truncated
  assert.match(text(JSON.parse(content.text)), /This thread\s+97k km .* All time\s+1\.9M km/);
  p.handle(read(snapshot(null)));
  assert.deepEqual(syncs, ['sync'], 'history is refreshed in the background, at most once a minute');
});

test('codex status line: still answers before there is any history', () => {
  const p = provider(setup().home);
  const reply = p.handle(read(snapshot(null))) as { result: { contents: { text: string }[] } };
  assert.match(text(JSON.parse(reply.result.contents[0]!.text)), /All time\s+0 km · still on the launch pad/);
});

test('codex status line: thread tokens without a fresh-input field', () => {
  assert.deepEqual(threadParts(snapshot({ total_input_tokens: 1000, cache_read_input_tokens: 600, cache_write_input_tokens: 100, output_tokens: 5 })), { in: 300, out: 5, cw: 100, cr: 600 });
  assert.equal(threadParts({}), null);
  assert.equal(threadParts('garbage'), null);
});

test('codex-statusline command speaks JSON-RPC over stdin and stdout', async () => {
  const { exec } = setup();
  const input = [JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'ping' }), 'not json', JSON.stringify({ jsonrpc: '2.0', method: 'notifications/initialized' })];
  const { code, out } = await exec(['codex-statusline'], { lines: async function* () { yield* input; } });
  assert.equal(code, 0);
  const replies = out.trim().split('\n').map((l) => JSON.parse(l));
  assert.deepEqual(replies[0], { jsonrpc: '2.0', id: 1, result: {} });
  assert.equal(replies[1].error.code, -32700);
  assert.equal(replies.length, 2);
});

test('codex status line: a damaged history still gives a footer, not an error', () => {
  const { home } = setup();
  const files = howFarFiles({}, home);
  mkdirSync(files.home, { recursive: true });
  writeFileSync(files.history, '{ not json');
  const reply = provider(home).handle(read(snapshot(null))) as { result: { contents: { text: string }[] } };
  assert.match(text(JSON.parse(reply.result.contents[0]!.text)), /run how-far in a terminal/);
});
