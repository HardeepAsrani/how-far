import assert from 'node:assert/strict';
import { join } from 'node:path';
import { test } from 'node:test';
import { readCodex } from '../src/readers/codex.js';
import type { UsageEvent } from '../src/readers/types.js';
import { codexMeta, codexRecord, codexTokenCount, tempDir, writeJsonl } from './helpers.js';

const outputs = (events: UsageEvent[]): number => events.reduce((s, e) => s + e.parts.out, 0);

test('running totals: usage is the growth of the total', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'a.jsonl'), [
    codexMeta('s1'),
    codexTokenCount({ input: 100, output: 10 }, { input: 100, output: 10 }),
    codexTokenCount({ input: 300, output: 40 }, { input: 200, output: 30 }),
  ]);
  const events = readCodex([dir]).events;
  assert.equal(outputs(events), 40);
  assert.ok(events.every((e) => e.sessionId === 's1' && e.provider === 'codex'));
});

test('running totals: a repeated event adds nothing', () => {
  const dir = tempDir();
  const event = codexTokenCount({ input: 100, output: 10 }, { input: 100, output: 10 });
  writeJsonl(join(dir, 'a.jsonl'), [codexMeta('s1'), event, event, event]);
  assert.equal(outputs(readCodex([dir]).events), 10);
});

test('running totals: a forked file counts only its own last turn, not the inherited total', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'fork.jsonl'), [
    codexMeta('child'),
    codexTokenCount({ input: 40_000, output: 4_000 }, { input: 200, output: 20 }),
    codexTokenCount({ input: 40_300, output: 4_050 }, { input: 300, output: 50 }),
  ]);
  assert.equal(outputs(readCodex([dir]).events), 70);
});

test('running totals: a reset total falls back to the last turn', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'a.jsonl'), [
    codexMeta('s1'),
    codexTokenCount({ input: 500, output: 50 }, { input: 500, output: 50 }),
    codexTokenCount({ input: 100, output: 5 }, { input: 100, output: 5 }),
  ]);
  assert.equal(outputs(readCodex([dir]).events), 55);
});

test('cached input is split out of input', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'a.jsonl'), [codexMeta('s1'), codexRecord('r1', { input: 1000, cached: 800, output: 5 })]);
  assert.deepEqual(readCodex([dir]).events[0]?.parts, { in: 200, out: 5, cw: 0, cr: 800 });
});

test('records: each response is counted once across files, including copies in forks', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'parent.jsonl'), [codexMeta('p'), codexRecord('r1', { input: 10, output: 1 }), codexRecord('r2', { input: 10, output: 2 })]);
  writeJsonl(join(dir, 'child.jsonl'), [codexMeta('c'), codexRecord('r1', { input: 10, output: 1 }), codexRecord('r3', { input: 10, output: 4 })]);
  assert.equal(outputs(readCodex([dir]).events), 7);
});

test('records take precedence over running totals in the same file', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'a.jsonl'), [
    codexMeta('s1'),
    codexTokenCount({ input: 90_000, output: 9_000 }, { input: 90_000, output: 9_000 }),
    codexRecord('r1', { input: 10, output: 3 }),
  ]);
  assert.equal(outputs(readCodex([dir]).events), 3);
});

test('reads zstd-compressed rollouts', () => {
  const dir = tempDir();
  writeJsonl(join(dir, '2026', '04', 'old.jsonl.zst'), [codexMeta('s1'), codexRecord('r1', { input: 10, output: 9 })]);
  assert.equal(outputs(readCodex([dir]).events), 9);
});

test('a session present in both sessions and archived_sessions is counted once', () => {
  const sessions = join(tempDir(), 'sessions');
  const archived = join(tempDir(), 'archived_sessions');
  const lines = [codexMeta('same'), codexTokenCount({ input: 10, output: 6 }, { input: 10, output: 6 })];
  writeJsonl(join(sessions, 'a.jsonl'), lines);
  writeJsonl(join(archived, 'a.jsonl.zst'), lines);
  assert.equal(outputs(readCodex([sessions, archived]).events), 6);
});
