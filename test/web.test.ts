import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { emptyHistory, mergeHistory } from '../src/history.js';
import { buildReport } from '../src/report.js';
import { emptyProgress } from '../src/progress.js';
import { DEFAULT_WEIGHTS, type Weights } from '../src/tokens.js';
import { pageData, renderPage } from '../src/web.js';
import { setup, withUsage } from './cli-helpers.js';

test('--web writes a self-contained page and opens it', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const opened: string[] = [];
  const { code, out } = await exec(['--web'], { openUrl: (url) => opened.push(url) });
  assert.equal(code, 0);
  const file = join(home, '.how-far', 'how-far.html');
  assert.deepEqual(opened, [pathToFileURL(file).href]);
  assert.match(out, /Opening file:/);
  const html = readFileSync(file, 'utf8');
  assert.match(html, /"text":"1\.9M km"/);
  assert.match(html, /Content-Security-Policy" content="default-src 'none'/);
  assert.doesNotMatch(html, /<link|<script src|<img src="http|@import|url\(http/);
  assert.doesNotMatch(html, /secret|private prompt|session-1|msg_/);
  // 1.9M km: everything up to the Webb telescope is reached, Venus is next, nothing after it is shown.
  for (const id of ['karman-line', 'moon', 'jwst', 'venus']) assert.match(html, new RegExp(`"id":"${id}"`));
  for (const id of ['mars-closest', 'jupiter', 'pluto', 'proxima', 'andromeda']) assert.doesNotMatch(html, new RegExp(`"id":"${id}"`));
  assert.doesNotMatch(html, /moon-and-back/);
  assert.match(html, /https:\/\/hardeepasrani\.com/);
  assert.match(html, /https:\/\/github\.com\/HardeepAsrani/);
  assert.match(html, /https:\/\/x\.com\/HardeepAsrani/);
  assert.match(html, /"totalStops":30/);
  assert.match(html, /"shareUrl":"https:\/\/hardeepasrani\.github\.io\/how-far\/"/);
  assert.match(html, /https:\/\/x\.com\/intent\/post\?text=/);
  assert.match(html, /https:\/\/www\.facebook\.com\/sharer\/sharer\.php\?u=/);
});

test('--share opens the page at the image', async () => {
  const { home, exec } = setup();
  withUsage(home);
  const opened: string[] = [];
  await exec(['--share'], { openUrl: (url) => opened.push(url) });
  assert.match(opened[0] ?? '', /how-far\.html#share$/);
});

test('past the last milestone, the horizons appear one at a time', () => {
  const history = mergeHistory(emptyHistory(), { '2026-12-16': { in: 0, out: 5e13, cw: 0, cr: 0 } }, '2026-12-16');
  const data = pageData(buildReport(history, '2026-12-16', DEFAULT_WEIGHTS, false), null);
  assert.equal(data.milestones.at(-1)?.id, 'proxima');
  assert.deepEqual(data.horizons.map((h) => h.id), ['sirius']);
});

test('embedded data cannot break out of the script element', () => {
  const history = mergeHistory(emptyHistory(), {}, '2026-12-16');
  const data = pageData(buildReport(history, '2026-12-16', DEFAULT_WEIGHTS, false), null);
  data.milestones[0]!.fact = '</script><script>alert(1)</script>';
  const html = renderPage(data);
  assert.equal(html.split('</script>').length, 2, 'only the closing tag of the real script');
  assert.match(html, /\\u003c\/script\\u003e/);
});

test('stops already unlocked stay on the page after the weights are lowered', () => {
  const history = mergeHistory(emptyHistory(), { '2026-12-16': { in: 0, out: 400_000, cw: 0, cr: 0 } }, '2026-12-16');
  const reached = { 'karman-line': '2026-12-16', iss: '2026-12-16', gps: '2026-12-16', geostationary: '2026-12-16', moon: '2026-12-16' };
  const evaluation = { progress: { ...emptyProgress(), milestones: reached }, context: {} as never, currentStreak: 1 };
  const weights: Weights = { ...DEFAULT_WEIGHTS, out: 0.0005 }; // 400k tokens is now only 200 km
  const data = pageData(buildReport(history, '2026-12-16', weights, true), evaluation);
  assert.ok(data.allTimeKm < 400);
  assert.deepEqual(data.milestones.map((m) => m.id), ['karman-line', 'iss', 'gps', 'geostationary', 'moon', 'jwst']);
  assert.deepEqual(data.milestones.map((m) => m.unlocked), [true, true, true, true, true, false]);
  assert.match(renderPage(data), /The Moon is drifting away/, 'the unlocked fact is still there');
});
