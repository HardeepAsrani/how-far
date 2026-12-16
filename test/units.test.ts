import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { isCustomWeights, loadConfig, parseWeightArgs } from '../src/config.js';
import { addDays, dayKey, dayKeyFromTimestamp, isDayKey, monthStart, weekStart } from '../src/dates.js';
import { bar, compactNumber, formatKm } from '../src/format.js';
import { describeDistance, MILESTONES, positionAt } from '../src/milestones.js';
import { claudeProjectDirs, codexSessionDirs } from '../src/paths.js';
import { DEFAULT_WEIGHTS, weighted } from '../src/tokens.js';
import { tempDir } from './helpers.js';
import { mkdirSync } from 'node:fs';

test('day keys follow the given time zone', () => {
  const instant = new Date('2026-12-15T23:30:00Z');
  assert.equal(dayKey(instant, 'UTC'), '2026-12-15');
  assert.equal(dayKey(instant, 'Asia/Kolkata'), '2026-12-16');
  assert.equal(dayKey(instant, 'America/Los_Angeles'), '2026-12-15');
  assert.equal(dayKeyFromTimestamp('nope'), null);
  assert.equal(dayKeyFromTimestamp(42), null);
});

test('date arithmetic', () => {
  assert.equal(addDays('2026-12-31', 1), '2027-01-01');
  assert.equal(addDays('2026-03-01', -1), '2026-02-28');
  assert.equal(weekStart('2026-12-16'), '2026-12-14'); // Wednesday → Monday
  assert.equal(weekStart('2026-12-14'), '2026-12-14');
  assert.equal(weekStart('2026-12-20'), '2026-12-14'); // Sunday
  assert.equal(monthStart('2026-12-16'), '2026-12-01');
  assert.equal(isDayKey('2026-02-30'), false);
  assert.equal(isDayKey('2026-02-28'), true);
});

test('weights', () => {
  assert.equal(weighted({ in: 4, out: 1, cw: 4, cr: 40 }, DEFAULT_WEIGHTS), 4);
  assert.equal(isCustomWeights({ ...DEFAULT_WEIGHTS }), false);
  assert.equal(isCustomWeights({ ...DEFAULT_WEIGHTS, cr: 0.1 }), true);
});

test('weight arguments', () => {
  assert.deepEqual(parseWeightArgs(['out=2', 'cacheRead=0.1']), { weights: { out: 2, cr: 0.1 } });
  assert.ok('error' in parseWeightArgs(['out=-1']));
  assert.ok('error' in parseWeightArgs(['speed=1']));
  assert.ok('error' in parseWeightArgs(['out']));
  assert.ok('error' in parseWeightArgs(['out=abc']));
});

test('config falls back to defaults with warnings', () => {
  const dir = tempDir();
  const file = join(dir, 'config.json');
  assert.deepEqual(loadConfig(file), { config: { weights: { ...DEFAULT_WEIGHTS } }, warnings: [] });
  writeFileSync(file, 'nope');
  assert.equal(loadConfig(file).warnings.length, 1);
  writeFileSync(file, JSON.stringify({ weights: { out: 2, cr: -1, bogus: 1 } }));
  const { config, warnings } = loadConfig(file);
  assert.equal(config.weights.out, 2);
  assert.equal(config.weights.cr, DEFAULT_WEIGHTS.cr);
  assert.equal(warnings.length, 2);
});

test('number formatting never rounds past a boundary', () => {
  assert.equal(compactNumber(999), '999');
  assert.equal(compactNumber(1_250), '1.2k');
  assert.equal(compactNumber(9_999_999), '9.9M');
  assert.equal(compactNumber(410_600_000), '410M');
  assert.equal(compactNumber(4_300_000_000), '4.3B');
  assert.equal(formatKm(0), '0 km');
});

test('milestones are in increasing order', () => {
  for (let i = 1; i < MILESTONES.length; i++) {
    assert.ok((MILESTONES[i]?.km ?? 0) > (MILESTONES[i - 1]?.km ?? 0), MILESTONES[i]?.id);
  }
});

test('position and description', () => {
  assert.deepEqual(positionAt(0), { passed: null, next: MILESTONES[0] });
  assert.equal(positionAt(410_000_000).passed?.id, 'mars-farthest');
  assert.equal(positionAt(410_000_000).next?.id, 'jupiter');
  assert.equal(positionAt(1e20).next, null);
  assert.equal(describeDistance(0), 'still on the launch pad');
  assert.equal(describeDistance(192_200), '50% of the way to the Moon');
  assert.equal(describeDistance(768_800), '2× the distance to the Moon');
  assert.equal(describeDistance(410_000_000), 'past Mars at its farthest');
});

test('bar', () => {
  assert.equal(bar(0, 5, false), '>----');
  assert.equal(bar(1, 5, false), '====>');
  assert.equal(bar(2, 5, false), '====>');
  assert.equal(bar(0.5, 5, true), '━━●──');
});

test('log folders honour CLAUDE_CONFIG_DIR and CODEX_HOME', () => {
  const home = tempDir();
  const custom = tempDir();
  mkdirSync(join(home, '.claude', 'projects'), { recursive: true });
  mkdirSync(join(custom, 'projects'), { recursive: true });
  mkdirSync(join(custom, 'sessions'), { recursive: true });
  assert.deepEqual(claudeProjectDirs({}, home), [join(home, '.claude', 'projects')]);
  assert.deepEqual(claudeProjectDirs({ CLAUDE_CONFIG_DIR: ` ${custom} ,/missing` }, home), [join(custom, 'projects')]);
  assert.deepEqual(codexSessionDirs({}, home), []);
  assert.deepEqual(codexSessionDirs({ CODEX_HOME: custom }, home), [join(custom, 'sessions')]);
});
