// Builds the project site's demo page (docs/demo.html) from sample data, never from real logs.
// With CHROME set to a Chrome or Chromium binary, also renders the link preview image (docs/og.png).
//
//   npm run site
//   CHROME="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" npm run site
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { addDays, dayKey } from '../dist/src/dates.js';
import { emptyHistory, mergeHistory } from '../dist/src/history.js';
import { emptyProgress, evaluate } from '../dist/src/progress.js';
import { buildReport } from '../dist/src/report.js';
import { DEFAULT_WEIGHTS } from '../dist/src/tokens.js';
import { pageData, renderPage } from '../dist/src/web.js';

const docs = join(dirname(fileURLToPath(import.meta.url)), '..', 'docs');
const today = dayKey(new Date(), 'UTC');

// 180 days of steadily growing use, with a day off now and then: about 1.33B km, just past Saturn.
const scanned = {};
for (let i = 0; i < 180; i++) {
  if (i % 9 === 8) continue;
  scanned[addDays(today, i - 179)] = { in: 40_000, out: 2_000_000 + i * 60_000, cw: 900_000, cr: 30_000_000 };
}
const history = mergeHistory(emptyHistory(), scanned, today);
const evaluation = evaluate(emptyProgress(), { today, history, events: [], scannedDays: scanned, weights: DEFAULT_WEIGHTS, timeZone: 'UTC' });
const data = pageData(buildReport(history, today, DEFAULT_WEIGHTS, false), evaluation);

writeFileSync(join(docs, 'demo.html'), renderPage({ ...data, demo: true }));
console.log(`docs/demo.html: ${data.periods[3].text}, ${data.periods[3].describe}`);

const chrome = process.env.CHROME;
if (chrome) {
  // Draw the share card with the site's own words, then read the canvas back as a PNG.
  const card = { kicker: 'HOW FAR HAS YOUR AI CODING TAKEN YOU?', big: 'how-far', sub: 'Claude Code + Codex tokens, as a trip through space' };
  const page = renderPage({ ...data, demo: true, card }).replace(
    '</body>',
    '<script>document.body.setAttribute("data-png", document.getElementById("card").toDataURL("image/png"))</script></body>',
  );
  const dir = mkdtempSync(join(tmpdir(), 'how-far-og-'));
  try {
    writeFileSync(join(dir, 'og.html'), page);
    const dom = execFileSync(chrome, ['--headless=new', '--disable-gpu', '--virtual-time-budget=3000', '--dump-dom', `file://${join(dir, 'og.html')}`], {
      encoding: 'utf8',
      maxBuffer: 64 * 1024 * 1024,
      stdio: ['ignore', 'pipe', 'ignore'],
    });
    const match = dom.match(/data-png="data:image\/png;base64,([^"]+)"/);
    if (!match) throw new Error('Chrome did not return the image');
    writeFileSync(join(docs, 'og.png'), Buffer.from(match[1], 'base64'));
    console.log('docs/og.png');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
