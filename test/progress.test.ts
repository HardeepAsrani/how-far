import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ACHIEVEMENTS } from '../src/achievements.js';
import { addDays } from '../src/dates.js';
import { emptyHistory, mergeHistory } from '../src/history.js';
import { MILESTONES } from '../src/milestones.js';
import { currentStreak, emptyProgress, evaluate, loadProgress, longestStreak, ProgressError } from '../src/progress.js';
import type { UsageEvent } from '../src/readers/types.js';
import { DEFAULT_WEIGHTS, type TokenParts } from '../src/tokens.js';
import { setup, withUsage } from './cli-helpers.js';
import { claudeLine, tempDir, writeJsonl } from './helpers.js';

const out = (n: number): TokenParts => ({ in: 0, out: n, cw: 0, cr: 0 });
const TODAY = '2026-12-16';
const event = (provider: 'claude' | 'codex', iso: string, n: number, sessionId = 's'): UsageEvent => ({ provider, time: Date.parse(iso), sessionId, parts: out(n) });

function run(days: Record<string, TokenParts>, events: UsageEvent[] = [], previous = emptyProgress()) {
  const history = mergeHistory(emptyHistory(), days, TODAY);
  return evaluate(previous, { today: TODAY, history, events, weights: DEFAULT_WEIGHTS, timeZone: 'UTC' });
}

test('streaks', () => {
  assert.equal(longestStreak([]), 0);
  assert.equal(longestStreak(['2026-12-01', '2026-12-02', '2026-12-04', '2026-12-05', '2026-12-06']), 3);
  assert.equal(currentStreak(['2026-12-14', '2026-12-15'], TODAY), 2); // today not used yet
  assert.equal(currentStreak(['2026-12-14', '2026-12-15', TODAY], TODAY), 3);
  assert.equal(currentStreak(['2026-12-13'], TODAY), 0);
});

test('milestones and achievements are recorded once, with the day reached', () => {
  const first = run({ [TODAY]: out(400_000) });
  assert.equal(first.progress.milestones.moon, TODAY);
  assert.equal(first.progress.achievements.moonwalker, TODAY);
  assert.equal(first.progress.achievements['moonshot-day'], TODAY);
  assert.equal(first.progress.achievements.liftoff, TODAY);
  assert.ok(first.progress.unseen.includes('m:moon'));
  const again = evaluate({ ...first.progress, unseen: [] }, {
    today: '2026-12-17',
    history: mergeHistory(emptyHistory(), { [TODAY]: out(400_000) }, '2026-12-17'),
    events: [],
    weights: DEFAULT_WEIGHTS,
  });
  assert.equal(again.progress.milestones.moon, TODAY);
  assert.deepEqual(again.progress.unseen, []);
});

test('achievements are permanent even if distance later drops (e.g. weights lowered)', () => {
  const first = run({ [TODAY]: out(400_000) });
  const lower = evaluate(first.progress, {
    today: TODAY,
    history: mergeHistory(emptyHistory(), { [TODAY]: out(400_000) }, TODAY),
    events: [],
    weights: { ...DEFAULT_WEIGHTS, out: 0 },
  });
  assert.equal(lower.progress.achievements.moonwalker, TODAY);
});

test('streak achievements use every active day ever, beyond the 90-day window', () => {
  const days = Array.from({ length: 100 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 8, 1 + i));
    return d.toISOString().slice(0, 10);
  });
  const previous = { ...emptyProgress(), activeDays: days };
  const result = run({}, [], previous);
  assert.equal(result.context.bestStreak, 100);
  assert.ok(result.progress.achievements.century);
});

test('twin engines needs both tools on the same day', () => {
  assert.equal(run({}, [event('claude', '2026-12-15T10:00:00Z', 1), event('codex', '2026-12-16T10:00:00Z', 1)]).context.twinDay, false);
  assert.ok(run({}, [event('claude', '2026-12-16T01:00:00Z', 1), event('codex', '2026-12-16T22:00:00Z', 1)]).progress.achievements['twin-engines']);
});

test('best session adds up subagent and main usage with the same session id', () => {
  const result = run({}, [event('claude', '2026-12-16T01:00:00Z', 200_000, 'a'), event('claude', '2026-12-16T02:00:00Z', 200_000, 'a'), event('claude', '2026-12-16T03:00:00Z', 300_000, 'b')]);
  assert.equal(result.context.bestSessionKm, 400_000);
  assert.ok(result.progress.achievements['session-moon']);
});

test('every achievement and milestone has a unique id', () => {
  assert.equal(new Set(ACHIEVEMENTS.map((a) => a.id)).size, ACHIEVEMENTS.length);
  assert.equal(new Set(MILESTONES.map((m) => m.id)).size, MILESTONES.length);
});

test('a damaged progress file is reported and kept', () => {
  const file = join(tempDir(), 'progress.json');
  writeFileSync(file, 'nope');
  assert.throws(() => loadProgress(file), ProgressError);
});

test('summary announces new milestones once, then not again', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const first = (await exec([])).out;
  assert.match(first, /✨ New: passed the James Webb Space Telescope/);
  assert.match(first, /\+5 more passed · how-far facts/);
  assert.match(first, /\+1 more earned · how-far achievements/);
  assert.equal(first.split('\n').filter((l) => l.startsWith('  🏆 ') && l.includes(' · ')).length, 3);
  assert.match(first, /🏆 Liftoff/);
  assert.match(first, /🏆 \d+ of 15 achievements/);
  const second = (await exec([])).out;
  assert.doesNotMatch(second, /✨ New/);
  assert.doesNotMatch(second, /🏆 Liftoff ·/);
});

test('facts and achievements commands', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const facts = (await exec(['facts'])).out;
  assert.match(facts, /The Moon · 384k km · reached 1 Dec 2026/);
  assert.match(facts, /Next: Venus at its closest/);
  const achievements = (await exec(['achievements'])).out;
  assert.match(achievements, /✔ Moonwalker/);
  assert.match(achievements, /○ Red Planet · Travel past Mars at its closest · 3%/);
});

test('--json includes progress', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const data = JSON.parse((await exec(['--json'])).out);
  assert.equal(data.milestones.moon, '2026-12-01');
  assert.equal(data.achievements.liftoff, '2026-12-16');
  assert.deepEqual(data.streak, { current: 2, best: 2 });
});

test('a damaged progress file does not block the distance view', async () => {
  const { home, exec } = setup();
  withUsage(home);
  mkdirSync(join(home, '.how-far'), { recursive: true });
  writeFileSync(join(home, '.how-far', 'progress.json'), 'nope');
  const result = await exec([]);
  assert.equal(result.code, 0);
  assert.match(result.out, /All time\s+1\.9M km/);
  assert.match(result.err, /progress\.json is not valid JSON/);
  assert.equal(readFileSync(join(home, '.how-far', 'progress.json'), 'utf8'), 'nope');
});

test('progress holds only dates and ids', async () => {
  const { home, exec } = setup();
  writeJsonl(join(home, '.claude', 'projects', 'p', 's.jsonl'), [claudeLine({ id: 'a', usage: { out: 500_000 } })]);
  await exec([]);
  assert.doesNotMatch(readFileSync(join(home, '.how-far', 'progress.json'), 'utf8'), /secret|private|session-1|msg_/);
});

test('milestones passed inside the archived period are dated from the logs', () => {
  const scanned = { '2026-04-15': out(200), '2026-05-01': out(400_000), [TODAY]: out(10) };
  const history = mergeHistory(emptyHistory(), scanned, TODAY);
  assert.equal(history.archived.through, '2026-05-01');
  const result = evaluate(emptyProgress(), { today: TODAY, history, events: [], scannedDays: scanned, weights: DEFAULT_WEIGHTS });
  assert.equal(result.progress.milestones['karman-line'], '2026-04-15');
  assert.equal(result.progress.milestones.moon, '2026-05-01');
});

test('archived usage whose logs are gone is dated to the first day of history', () => {
  const history = mergeHistory(emptyHistory(), { '2026-04-15': out(400_000), [TODAY]: out(10) }, TODAY);
  const result = evaluate(emptyProgress(), { today: TODAY, history, events: [], scannedDays: { [TODAY]: out(10) }, weights: DEFAULT_WEIGHTS });
  assert.equal(result.progress.milestones.moon, '2026-04-15');
});

test('a first run counts streaks and best days from logs older than the 90-day window', () => {
  const days: Record<string, TokenParts> = {};
  for (let i = 0; i < 100; i++) days[addDays(TODAY, i - 99)] = out(i === 0 ? 400_000 : 1);
  const history = mergeHistory(emptyHistory(), days, TODAY);
  assert.ok(Object.keys(history.days).length <= 90, 'older days are archived');
  const result = evaluate(emptyProgress(), { today: TODAY, history, events: [], scannedDays: days, weights: DEFAULT_WEIGHTS, timeZone: 'UTC' });
  assert.equal(result.context.bestStreak, 100);
  assert.equal(result.currentStreak, 100);
  assert.ok(result.progress.achievements['century'], 'Century: 100 days in a row');
  assert.ok(result.progress.achievements['moonshot-day'], 'Moonshot Day: the 400k km day was archived');
  assert.equal(result.progress.activeDays.length, 100);
});
