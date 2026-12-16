import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { setup, withUsage } from './cli-helpers.js';
import { claudeLine, tempDir, writeJsonl } from './helpers.js';
import { update } from '../src/update.js';

const historyFile = (home: string): string => join(home, '.how-far', 'history.json');

test('summary shows each period and the journey', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const { code, out, err } = await exec([]);
  assert.equal(code, 0, err);
  assert.match(out, /Today\s+384k km\s+▸ 1× the distance to the Moon/);
  assert.match(out, /This week\s+984k km/);
  assert.match(out, /All time\s+1\.9M km/);
  assert.match(out, /since 1 Dec 2026/);
  assert.match(out, /The James Webb Space Telescope >-+ Venus at its closest\n  Next: Venus at its closest · 36M km to go/);
  assert.match(out, /\n  how-far by Hardeep Asrani · hardeepasrani\.com · @HardeepAsrani on X\n/);
});

test('running twice does not double count', async () => {
  const { home, exec } = setup();
  withUsage(home);
  await exec([]);
  const first = readFileSync(historyFile(home), 'utf8');
  await exec([]);
  assert.equal(readFileSync(historyFile(home), 'utf8').replace(/"updatedAt".*/, ''), first.replace(/"updatedAt".*/, ''));
});

test('all time survives the logs being deleted', async () => {
  const { home, exec } = setup();
  withUsage(home);
  await exec([]);
  writeJsonl(join(home, '.claude', 'projects', 'p', 's.jsonl'), []);
  assert.match((await exec([])).out, /All time\s+1\.9M km/);
});

test('history contains only dates and numbers', async () => {
  const { home, exec } = setup();
  withUsage(home);
  await exec([]);
  const text = readFileSync(historyFile(home), 'utf8');
  assert.doesNotMatch(text, /secret|private|session|msg_|claude-test/);
});

test('the cache holds no log content', async () => {
  const { home, exec } = setup();
  withUsage(home);
  await exec([]);
  const text = readFileSync(join(home, '.how-far', 'cache.json'), 'utf8');
  assert.doesNotMatch(text, /secret|private prompt|claude-test|how-far-test|\.jsonl|projects/);
});

test('period detail shows the token breakdown', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const { out } = await exec(['week']);
  assert.match(out, /THIS WEEK · 14 Dec 2026 – 16 Dec 2026/);
  assert.match(out, /Output\s+984k\s+× 1\s+984k/);
});

test('--json is machine-readable', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const data = JSON.parse((await exec(['--json'])).out);
  assert.equal(data.periods.today.km, 384_400);
  assert.equal(data.periods.all.tokens.out, 1_984_400);
  assert.equal(data.position.passed.id, 'jwst');
  assert.equal(data.customWeights, false);
});

test('custom weights apply to all of history and are flagged', async () => {
  const { home, exec } = setup();
  withUsage(home);
  await exec([]);
  assert.equal((await exec(['config', 'weights', 'out=2'])).code, 0);
  const data = JSON.parse((await exec(['--json'])).out);
  assert.equal(data.periods.all.km, 3_968_800);
  assert.equal(data.customWeights, true);
  assert.match((await exec([])).out, /custom weights/);
  await exec(['config', 'weights', '--reset']);
  assert.equal(JSON.parse((await exec(['--json'])).out).customWeights, false);
});

test('invalid weights are rejected without saving', async () => {
  const { exec } = setup();
  const { code, err } = await exec(['config', 'weights', 'out=-3']);
  assert.equal(code, 1);
  assert.match(err, /0 or more/);
  assert.match((await exec(['config', 'weights'])).out, /\(default\)/);
});

test('a damaged history file is reported and left untouched', async () => {
  const { home, exec } = setup();
  withUsage(home);
  mkdirSync(join(home, '.how-far'), { recursive: true });
  writeFileSync(historyFile(home), 'broken');
  const { code, err } = await exec([]);
  assert.equal(code, 1);
  assert.match(err, /not valid JSON/);
  assert.equal(readFileSync(historyFile(home), 'utf8'), 'broken');
});

test('no logs at all gives a friendly message', async () => {
  const { exec } = setup();
  const { code, err, out } = await exec([]);
  assert.equal(code, 0);
  assert.equal(out, '');
  assert.match(err, /No Claude Code or Codex logs/);
});

test('HOW_FAR_HOME moves the history file', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const custom = join(tempDir(), 'hf');
  await exec([], { env: { HOW_FAR_HOME: custom } });
  assert.ok(JSON.parse(readFileSync(join(custom, 'history.json'), 'utf8')).days['2026-12-16']);
});

test('help, version, unknown and not-yet-available commands', async () => {
  const { exec } = setup();
  assert.match((await exec(['--help'])).out, /how-far setup --remove/);
  assert.equal((await exec(['-v'])).out, '0.0.0-test\n');
  assert.equal((await exec(['bogus'])).code, 1);
  assert.equal((await exec(['--bogus'])).code, 1);
});

test('sync updates history silently with --quiet', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const quiet = await exec(['sync', '--quiet']);
  assert.deepEqual(quiet, { code: 0, out: '', err: '' });
  assert.ok(JSON.parse(readFileSync(historyFile(home), 'utf8')).days['2026-12-16']);
  assert.equal((await exec(['sync'])).out, 'All time 1.9M km\n');
});

test('sync --quiet never fails a hook, even with a damaged history', async () => {
  const { home, exec } = setup();
  mkdirSync(join(home, '.how-far'), { recursive: true });
  writeFileSync(historyFile(home), 'broken');
  assert.deepEqual(await exec(['sync', '--quiet']), { code: 0, out: '', err: '' });
});

test('review: running in another time zone later does not double count', async () => {
  const { home, exec } = setup();
  writeJsonl(join(home, '.claude', 'projects', 'p', 's.jsonl'), [
    claudeLine({ id: 'late', timestamp: '2026-12-15T23:30:00Z', usage: { out: 100 } }),
  ]);
  await exec([], { timeZone: 'UTC' });
  const data = JSON.parse((await exec(['--json'], { timeZone: 'Asia/Kolkata' })).out);
  assert.equal(data.periods.all.km, 100);
  assert.equal(JSON.parse(readFileSync(historyFile(home), 'utf8')).timeZone, 'UTC');
});

test('review: a save from another run during the scan is merged, not overwritten', () => {
  const home = tempDir();
  withUsage(home);
  const opts = { env: {}, home, now: new Date('2026-12-16T12:00:00Z'), timeZone: 'UTC' };
  update(opts);
  update({
    ...opts,
    afterScan: () => {
      // Another process saves a day this run's logs no longer contain.
      const saved = JSON.parse(readFileSync(historyFile(home), 'utf8'));
      saved.days['2026-12-10'] = { in: 0, out: 5_000, cw: 0, cr: 0 };
      writeFileSync(historyFile(home), JSON.stringify(saved));
    },
  });
  assert.equal(JSON.parse(readFileSync(historyFile(home), 'utf8')).days['2026-12-10'].out, 5_000);
});
