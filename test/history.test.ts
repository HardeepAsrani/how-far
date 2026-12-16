import assert from 'node:assert/strict';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { emptyHistory, HistoryError, loadHistory, mergeHistory, parseHistory, saveHistory } from '../src/history.js';
import type { TokenParts } from '../src/tokens.js';
import { tempDir } from './helpers.js';

const p = (out: number, cr = 0): TokenParts => ({ in: 0, out, cw: 0, cr });
const TODAY = '2026-12-16';

test('a new history takes the scanned days', () => {
  const h = mergeHistory(emptyHistory(), { '2026-12-15': p(5), '2026-12-16': p(7) }, TODAY);
  assert.deepEqual(h.days, { '2026-12-15': p(5), '2026-12-16': p(7) });
  assert.equal(h.since, '2026-12-15');
});

test('merging the same scan twice changes nothing (no double counting)', () => {
  const scan = { '2026-12-16': p(7) };
  const once = mergeHistory(emptyHistory(), scan, TODAY);
  assert.deepEqual(mergeHistory(once, scan, TODAY), once);
});

test('a day whose logs were partly deleted keeps its larger stored count', () => {
  const stored = mergeHistory(emptyHistory(), { '2026-12-10': p(100, 50) }, TODAY);
  const merged = mergeHistory(stored, { '2026-12-10': p(30, 80) }, TODAY);
  assert.deepEqual(merged.days['2026-12-10'], p(100, 80));
});

test('a day whose logs were fully deleted stays in history', () => {
  const stored = mergeHistory(emptyHistory(), { '2026-12-10': p(100) }, TODAY);
  assert.deepEqual(mergeHistory(stored, {}, TODAY).days['2026-12-10'], p(100));
});

test('days older than the window are folded into archived', () => {
  const h = mergeHistory(emptyHistory(), { '2026-09-17': p(1), '2026-09-18': p(2), '2026-12-16': p(4) }, TODAY);
  // 90-day window ending 2026-12-16 starts on 2026-09-18.
  assert.deepEqual(Object.keys(h.days), ['2026-09-18', '2026-12-16']);
  assert.deepEqual(h.archived, { parts: p(1), through: '2026-09-17' });
});

test('archived days are not added again when their logs are scanned again', () => {
  const first = mergeHistory(emptyHistory(), { '2026-06-01': p(10) }, TODAY);
  const again = mergeHistory(first, { '2026-06-01': p(10), '2026-05-01': p(3) }, TODAY);
  assert.deepEqual(again.archived, { parts: p(10), through: '2026-06-01' });
});

test('days age out of the window as time passes', () => {
  const h = mergeHistory(emptyHistory(), { '2026-12-01': p(5) }, TODAY);
  const later = mergeHistory(h, {}, '2027-03-15');
  assert.deepEqual(later.days, {});
  assert.deepEqual(later.archived, { parts: p(5), through: '2026-12-01' });
  assert.equal(later.since, '2026-12-01');
});

test('zero days are not stored', () => {
  assert.deepEqual(mergeHistory(emptyHistory(), { '2026-12-16': p(0) }, TODAY).days, {});
});

test('save and load round-trip', () => {
  const file = join(tempDir(), 'nested', 'history.json');
  const h = mergeHistory(emptyHistory(), { '2026-12-16': p(9) }, TODAY);
  saveHistory(file, h);
  assert.deepEqual(loadHistory(file), h);
  assert.equal(existsSync(`${file}.${process.pid}.tmp`), false);
});

test('a missing file is an empty history', () => {
  assert.deepEqual(loadHistory(join(tempDir(), 'none.json')), emptyHistory());
});

test('a damaged or unknown file throws instead of being treated as empty', () => {
  const file = join(tempDir(), 'history.json');
  writeFileSync(file, '{ not json');
  assert.throws(() => loadHistory(file), HistoryError);
  assert.throws(() => parseHistory('{"version": 2}'), HistoryError);
  assert.equal(readFileSync(file, 'utf8'), '{ not json');
});

test('invalid entries inside a valid file are dropped or zeroed', () => {
  const h = parseHistory(
    JSON.stringify({ version: 1, since: 'yesterday', archived: { parts: { out: -1 } }, days: { 'not-a-day': { out: 1 }, '2026-12-16': { out: 'x', in: 3 } } }),
  );
  assert.equal(h.since, null);
  assert.deepEqual(h.archived.parts, p(0));
  assert.deepEqual(h.days, { '2026-12-16': { in: 3, out: 0, cw: 0, cr: 0 } });
});
