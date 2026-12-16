import assert from 'node:assert/strict';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { emptyCache, loadCache, saveCache } from '../src/cache.js';
import { readClaude } from '../src/readers/claude.js';
import { fingerprint } from '../src/readers/files.js';
import { readCodex } from '../src/readers/codex.js';
import { scanUsage } from '../src/scan.js';
import { claudeLine, codexMeta, codexTokenCount, tempDir, writeJsonl } from './helpers.js';

const outputs = (events: { parts: { out: number } }[]): number => events.reduce((s, e) => s + e.parts.out, 0);

test('an unchanged file is not read again', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'p', 'a.jsonl'), [claudeLine({ id: 'a', usage: { out: 5 } })]);
  const first = readClaude([dir]);
  const second = readClaude([dir], first.cache);
  const file = Object.keys(first.cache)[0] ?? '';
  assert.equal(second.cache[file], first.cache[file]);
  assert.equal(outputs(second.events), 5);
});

test('lines appended to a file are added; earlier lines are not counted twice', () => {
  const dir = tempDir();
  const file = join(dir, 'p', 'a.jsonl');
  writeJsonl(file, [claudeLine({ id: 'a', usage: { out: 5 } })]);
  const first = readClaude([dir]);
  appendFileSync(file, `${JSON.stringify(claudeLine({ id: 'b', usage: { out: 7 } }))}\n${JSON.stringify(claudeLine({ id: 'a', usage: { out: 5 } }))}\n`);
  assert.equal(outputs(readClaude([dir], first.cache).events), 12);
});

test('a half-written last line is read once it is complete', () => {
  const dir = tempDir();
  const file = join(dir, 'p', 'a.jsonl');
  const line = JSON.stringify(claudeLine({ id: 'b', usage: { out: 7 } }));
  mkdirSync(join(dir, 'p'), { recursive: true });
  writeFileSync(file, `${JSON.stringify(claudeLine({ id: 'a', usage: { out: 5 } }))}\n${line.slice(0, 20)}`);
  const first = readClaude([dir]);
  assert.equal(outputs(first.events), 5);
  appendFileSync(file, `${line.slice(20)}\n`);
  assert.equal(outputs(readClaude([dir], first.cache).events), 12);
});

test('a replaced or shortened file is read again from the start', () => {
  const dir = tempDir();
  const file = join(dir, 'p', 'a.jsonl');
  writeJsonl(file, [claudeLine({ id: 'a', sessionId: 'one', usage: { out: 5 } })]);
  const first = readClaude([dir]);
  writeJsonl(file, [claudeLine({ id: 'z', sessionId: 'two', usage: { out: 9 } }), claudeLine({ id: 'y', sessionId: 'two', usage: { out: 1 } })]);
  assert.equal(outputs(readClaude([dir], first.cache).events), 10);
  writeJsonl(file, [claudeLine({ id: 'x', usage: { out: 2 } })]);
  assert.equal(outputs(readClaude([dir], first.cache).events), 2);
});

test('codex running totals continue across incremental reads', () => {
  const dir = tempDir();
  const file = join(dir, 'a.jsonl');
  writeJsonl(file, [codexMeta('s1'), codexTokenCount({ input: 100, output: 10 }, { input: 100, output: 10 })]);
  const first = readCodex([dir]);
  appendFileSync(file, `${JSON.stringify(codexTokenCount({ input: 300, output: 40 }, { input: 200, output: 30 }))}\n`);
  assert.equal(outputs(readCodex([dir], first.cache).events), 40);
});

test('deleted files drop out of the cache', () => {
  const dir = tempDir();
  writeJsonl(join(dir, 'p', 'a.jsonl'), [claudeLine({ id: 'a' })]);
  const first = readClaude([dir]);
  assert.deepEqual(readClaude([join(dir, 'other')], first.cache).cache, {});
});

test('the cache file round-trips, and a damaged one is ignored', () => {
  const file = join(tempDir(), 'cache.json');
  assert.deepEqual(loadCache(file), emptyCache());
  writeFileSync(file, 'garbage');
  assert.deepEqual(loadCache(file), emptyCache());
  writeFileSync(file, JSON.stringify({ version: 9, claude: {}, codex: {} }));
  assert.deepEqual(loadCache(file), emptyCache());
  const cache = { ...emptyCache(), claude: { x: { size: 1, mtimeMs: 2, offset: 1, prefix: 'h', state: { sessions: [], keyed: {}, unkeyed: [] } } } };
  saveCache(file, cache);
  assert.deepEqual(loadCache(file), cache);
});

test('a cache with a broken entry falls back to a full read', () => {
  const home = tempDir();
  const file = join(home, '.claude', 'projects', 'p', 'a.jsonl');
  writeJsonl(file, [claudeLine({ id: 'a', usage: { out: 5 } })]);
  const broken = { ...emptyCache(), claude: { [fingerprint(file)]: { size: 1, mtimeMs: 0, offset: 0, prefix: '', state: null } } };
  const result = scanUsage({}, home, 'UTC', broken as never);
  assert.equal(outputs(result.events), 5);
});

test('a file whose first line changed is read again, even if the end matches', () => {
  const dir = tempDir();
  const file = join(dir, 'p', 'a.jsonl');
  const second = claudeLine({ id: 'b', usage: { out: 7 } });
  writeJsonl(file, [claudeLine({ id: 'a', usage: { out: 5 } }), second]);
  const first = readClaude([dir]);
  // Same length first line, same last line, then more appended.
  writeJsonl(file, [claudeLine({ id: 'a', usage: { out: 6 } }), second, claudeLine({ id: 'c', usage: { out: 1 } })]);
  assert.equal(outputs(readClaude([dir], first.cache).events), 14);
});
