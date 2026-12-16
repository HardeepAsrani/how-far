import { ACHIEVEMENTS } from './achievements.js';
import { formatDay } from './dates.js';
import { capitalise, formatKm } from './format.js';
import { describeDistance, HORIZONS, MILESTONES } from './milestones.js';
import type { Evaluation } from './progress.js';
import { PERIOD_KEYS, type Report } from './report.js';

/** Data embedded in the page. Only numbers, dates and the public milestone texts. */
export interface PageData {
  today: string;
  since: string | null;
  periods: { key: string; label: string; km: number; text: string; describe: string }[];
  allTimeKm: number;
  passedName: string | null;
  nextName: string | null;
  nextKm: number | null;
  streak: number;
  /** This month's average km per day, for "at your pace" estimates. */
  pacePerDay: number;
  /** `unlocked`: reached now, or reached before (unlocks are permanent, even if the weights are lowered later). */
  milestones: { id: string; name: string; km: number; text: string; fact: string; source: string; reached: string | null; unlocked: boolean }[];
  /** Every stop on the journey, including the ones not shown yet. */
  totalStops: number;
  horizons: { id: string; name: string; km: number; text: string; fact: string; source: string }[];
  achievements: { name: string; description: string; earned: string | null }[];
  customWeights: boolean;
  shareUrl: string;
  /** Sample data for the project site's demo, labelled as such. */
  demo?: boolean;
  /** Replaces the share card's text (used to make the site's link preview image). */
  card?: { kicker: string; big: string; sub: string };
}

export function pageData(report: Report, evaluation: Evaluation | null): PageData {
  const reached = evaluation?.progress.milestones ?? {};
  const earned = evaluation?.progress.achievements ?? {};
  const all = report.periods.all.km;
  // Only stops already reached, plus the next one: the rest of the journey stays a surprise.
  const unlocked = (m: { id: string; km: number }) => m.km <= all || Boolean(reached[m.id]);
  const nextMilestone = MILESTONES.findIndex((m, i) => !MILESTONES.slice(i).some(unlocked));
  const milestones = nextMilestone < 0 ? MILESTONES : MILESTONES.slice(0, nextMilestone + 1);
  const nextHorizon = HORIZONS.findIndex((h) => h.km > all);
  const horizons = nextMilestone >= 0 ? [] : nextHorizon < 0 ? HORIZONS : HORIZONS.slice(0, nextHorizon + 1);
  return {
    today: formatDay(report.today),
    since: report.since ? formatDay(report.since) : null,
    periods: PERIOD_KEYS.map((key) => {
      const p = report.periods[key];
      return { key, label: p.label, km: p.km, text: formatKm(p.km), describe: describeDistance(p.km) };
    }),
    allTimeKm: all,
    passedName: report.position.passed ? capitalise(report.position.passed.name) : null,
    nextName: report.position.next ? capitalise(report.position.next.name) : null,
    nextKm: report.position.next?.km ?? null,
    streak: evaluation?.currentStreak ?? 0,
    pacePerDay: report.periods.month.km / Number(report.today.slice(8, 10)),
    milestones: milestones.map((m) => ({
      id: m.id,
      name: capitalise(m.name),
      km: m.km,
      text: formatKm(m.km),
      fact: m.fact ?? '',
      source: m.source ?? '',
      reached: reached[m.id] ? formatDay(reached[m.id] ?? '') : null,
      unlocked: unlocked(m),
    })),
    totalStops: MILESTONES.length + HORIZONS.length,
    horizons: horizons.map((h) => ({ id: h.id, name: capitalise(h.name), km: h.km, text: formatKm(h.km), fact: h.fact ?? '', source: h.source ?? '' })),
    achievements: ACHIEVEMENTS.map((a) => ({ name: a.name, description: a.description, earned: earned[a.id] ? formatDay(earned[a.id] ?? '') : null })),
    customWeights: report.customWeights,
    shareUrl: SHARE_URL,
  };
}

/** Where shared posts link to: the project site (GitHub Pages), which has a preview image for link cards. */
export const SHARE_URL = 'https://hardeepasrani.github.io/how-far/';

/** JSON safe to place inside a <script> element. */
function scriptJson(value: unknown): string {
  return JSON.stringify(value).replace(/</g, '\\u003c').replace(/>/g, '\\u003e').replace(/&/g, '\\u0026').replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
}

/**
 * A self-contained page: no external requests of any kind. The journey is drawn
 * as a route out from Earth on a logarithmic scale (each step ten times farther,
 * in the spirit of "Powers of Ten"), with every stop drawn as the body it is.
 * Drag to pan, scroll or pinch-free buttons to zoom, click a body for its fact.
 */
export function renderPage(data: PageData): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; img-src data: blob:">
<meta name="color-scheme" content="dark">
<title>How far · ${data.today}</title>
<style>
:root {
  --void:#04060c; --deep:#0a0f1d; --panel:rgba(10,15,29,.78); --line:rgba(160,180,220,.16);
  --ink:#eef1f7; --dim:#8590a6; --flare:#ff5a36; --ice:#8fd3ff; --gold:#ffcf6e;
  --display: "Avenir Next Condensed", "DIN Condensed", "Futura", "Helvetica Neue", "Arial Narrow", sans-serif;
  --text: "Avenir Next", "Avenir", "Segoe UI", "Helvetica Neue", sans-serif;
}
* { box-sizing: border-box; }
html, body { margin:0; height:100%; overflow:hidden; background:var(--void); color:var(--ink); font: 15px/1.5 var(--text); }
button { font: inherit; color: inherit; cursor: pointer; }
.stage { position: relative; height: 100vh; height: 100dvh; overflow: hidden; }
.viewport { position: absolute; inset: 0; }
canvas#space { display:block; width:100%; height:100%; cursor: grab; touch-action: none; outline: none; }
canvas#space.dragging { cursor: grabbing; }
canvas#space.pointing { cursor: pointer; }

.hud { position:absolute; top:28px; left:32px; pointer-events:none; max-width: 46ch; }
.brand { font: 600 12px/1 var(--display); letter-spacing:.32em; text-transform:uppercase; color:var(--dim); }
.brand b { color: var(--flare); font-weight: 700; }
.big { font: 700 clamp(56px, 9vw, 112px)/.92 var(--display); letter-spacing:-.01em; margin: 14px 0 10px; text-shadow: 0 0 40px rgba(255,90,54,.25); }
.big small { font-size: .32em; letter-spacing: .08em; color: var(--dim); margin-left: .25em; text-transform: uppercase; }
.hud .line { font-size: 17px; }
.hud .line b { color: var(--ice); font-weight: 600; }
.hud .next { color: var(--dim); margin-top: 2px; }
.hud .next b { color: var(--gold); font-weight: 600; }

.bar { position:absolute; top:28px; right:32px; display:flex; flex-direction:column; align-items:flex-end; gap:10px; }
.menu { display:flex; gap:8px; }
.menu button { background: var(--panel); border:1px solid var(--line); border-radius:999px; height:34px; padding:0 14px; backdrop-filter: blur(10px);
  font: 600 12px/1 var(--display); letter-spacing:.14em; text-transform:uppercase; }
.menu button:hover { border-color: var(--ice); }
.menu button span { color: var(--gold); margin-left: 4px; }
.periods { display:flex; gap:2px; padding:3px; border-radius: 999px; background: var(--panel); border:1px solid var(--line); backdrop-filter: blur(10px); }
.periods button { border:0; background:none; padding: 7px 14px; border-radius:999px; font: 600 12px/1 var(--display); letter-spacing:.14em; text-transform:uppercase; color: var(--dim); }
.periods button[aria-pressed="true"] { background: var(--ink); color: var(--void); }

.info { position:absolute; left:32px; bottom:32px; width: min(380px, calc(100% - 64px)); background: var(--panel); border:1px solid var(--line);
  border-radius: 18px; padding: 18px 20px 14px; backdrop-filter: blur(14px); box-shadow: 0 20px 60px rgba(0,0,0,.45); }
.kicker { font: 600 11px/1 var(--display); letter-spacing:.24em; text-transform:uppercase; color: var(--ice); }
.kicker.next { color: var(--gold); } .kicker.ahead, .kicker.beyond { color: var(--dim); }
.info h2 { font: 700 30px/1.05 var(--display); margin: 8px 0 2px; }
.info .dist { color: var(--dim); font-size: 14px; }
.info p { margin: 10px 0 0; font-size: 14.5px; }
.info p.locked { color: var(--dim); font-style: italic; }
.info a { color: var(--dim); font-size: 12px; }
.stepper { display:flex; align-items:center; justify-content: space-between; margin-top: 14px; padding-top: 10px; border-top: 1px solid var(--line); }
.stepper button:disabled { opacity: .3; cursor: default; }
.stepper button { background: none; border: 1px solid var(--line); border-radius: 999px; width: 34px; height: 34px; font-size: 14px; }
.stepper button:hover, .controls button:hover { border-color: var(--ice); }
.stepper span { font: 600 11px/1 var(--display); letter-spacing:.2em; color: var(--dim); text-transform: uppercase; }

.controls { position:absolute; right:32px; bottom:32px; display:flex; gap:8px; align-items: center; }
.controls button { background: var(--panel); border:1px solid var(--line); border-radius: 999px; height: 38px; min-width: 38px; padding: 0 14px; backdrop-filter: blur(10px);
  font: 600 12px/1 var(--display); letter-spacing:.14em; text-transform: uppercase; }
.controls button.zoom { font-size: 18px; padding: 0; letter-spacing: 0; }
.hint { position:absolute; right:32px; bottom:80px; max-width: 46ch; font-size: 12px; color: var(--dim); text-align: right; pointer-events:none; }

dialog { background: #0b1120; color: var(--ink); border: 1px solid var(--line); border-radius: 20px; padding: 26px 28px 28px; width: min(920px, calc(100vw - 32px));
  max-height: calc(100dvh - 48px); box-shadow: 0 30px 90px rgba(0,0,0,.6); }
dialog::backdrop { background: rgba(2,4,10,.66); backdrop-filter: blur(4px); }
dialog header { display:flex; justify-content: space-between; align-items: center; margin-bottom: 22px; }
dialog h3 { font: 700 14px/1 var(--display); letter-spacing:.32em; text-transform:uppercase; color: var(--dim); margin: 0; }
dialog .close { background:none; border:1px solid var(--line); border-radius:999px; width:34px; height:34px; font-size:16px; }
dialog .close:hover { border-color: var(--ice); }
.badges { display:grid; grid-template-columns: repeat(auto-fill, minmax(118px, 1fr)); gap: 24px 12px; }
.badge { text-align:center; }
.medal { width: 64px; height: 64px; margin: 0 auto 10px; border-radius: 50%; position: relative; }
.badge.on .medal { box-shadow: 0 0 0 2px rgba(255,255,255,.08), 0 0 24px var(--glow); }
.badge.on .medal::after { content:''; position:absolute; inset:-6px; border-radius:50%; border:1px solid var(--glow); opacity:.55; }
.badge.off .medal { background: none !important; border: 1px dashed rgba(160,180,220,.3); }
.badge b { display:block; font: 700 15px/1.15 var(--display); letter-spacing: .02em; }
.badge span { display:block; color: var(--dim); font-size: 12px; margin-top: 3px; }
.badge.off b { color: var(--dim); }
.share canvas { display:block; width: 100%; height: auto; border-radius: 14px; border: 1px solid var(--line); }
.share .row { display:flex; justify-content: space-between; align-items:center; gap: 16px; margin-top: 16px; flex-wrap: wrap; }
.share p { color: var(--dim); margin: 0; }
.share .actions { display:flex; gap: 8px; flex-wrap: wrap; }
.share .actions a, .share .actions button { display:inline-flex; align-items:center; gap: 8px; border: 1px solid var(--line); background: none; color: var(--ink); border-radius: 999px;
  padding: 11px 18px; font: 700 12px/1 var(--display); letter-spacing:.16em; text-transform: uppercase; text-decoration: none; cursor: pointer; }
.share .actions a:hover, .share .actions button:hover { border-color: var(--ice); }
.share .actions .primary { background: var(--flare); border-color: var(--flare); color: #fff; }
.share .actions svg { width: 14px; height: 14px; fill: currentColor; }
.share .note { min-height: 1.5em; margin-top: 10px; color: var(--gold); font-size: 13px; }
ol.log { list-style:none; margin:0; padding:0; columns: 2 300px; column-gap: 28px; }
ol.log li { break-inside: avoid; }
ol.log button { display:flex; width:100%; justify-content: space-between; gap: 12px; text-align:left; background:none; border:0; border-bottom:1px solid var(--line); padding: 9px 2px; }
ol.log button:hover b { color: var(--ice); }
ol.log b { font: 700 16px/1.2 var(--display); letter-spacing: .02em; }
ol.log span { color: var(--dim); font-size: 12.5px; white-space: nowrap; }
ol.log li.next b { color: var(--gold); }
.about { color: var(--dim); font-size: 12.5px; margin: 18px 0 0; }
.about a { color: var(--dim); }
.menu button.icon { width: 34px; padding: 0; font: italic 700 16px/1 Georgia, "Times New Roman", serif; letter-spacing: 0; text-transform: none; }
dialog.narrow { width: min(520px, calc(100vw - 32px)); }
dialog .lead { margin: 0 0 22px; color: #c7cfdf; font-size: 15px; }
.maker span { display:block; font: 600 11px/1 var(--display); letter-spacing:.24em; text-transform: uppercase; color: var(--dim); }
.maker .name { display:inline-block; margin-top: 8px; font: 700 34px/1 var(--display); color: var(--ink); text-decoration: none; }
.maker .name:hover { color: var(--ice); }
.links { display:flex; flex-wrap: wrap; gap: 8px; margin-top: 18px; }
.links a { display:inline-flex; align-items:center; gap: 8px; border:1px solid var(--line); border-radius: 999px; padding: 9px 14px; color: var(--ink); text-decoration: none;
  font: 600 12px/1 var(--display); letter-spacing: .12em; text-transform: uppercase; }
.links a:hover { border-color: var(--ice); }
.links svg { width: 15px; height: 15px; fill: currentColor; }
:focus-visible { outline: 2px solid var(--ice); outline-offset: 2px; }

@media (max-width: 760px) {
  .stage { display:flex; flex-direction:column; }
  .viewport { position: relative; flex: 1; min-height: 0; }
  .hud { top: 16px; left: 16px; right: 16px; }
  .hud .line { font-size: 14px; }
  .big { font-size: 54px; margin: 10px 0 6px; }
  .bar { position: static; flex-direction: column; align-items: stretch; gap: 8px; padding: 8px 12px 0; }
  .menu button, .periods button { flex: 1; padding: 0 6px; }
  .menu button.icon { flex: 0 0 34px; }
  .periods { justify-content: space-between; }
  .periods button { height: 30px; }
  .controls { bottom: 12px; right: 12px; flex-direction: column; }
  .controls .wide { display: none; }
  .hint { display: none; }
  .info { position: static; width: auto; margin: 8px 12px 12px; padding: 12px 16px 10px; max-height: 34dvh; overflow: auto; }
  .info h2 { font-size: 24px; }
  .info p { font-size: 13.5px; margin-top: 6px; }
  .stepper { margin-top: 8px; padding-top: 6px; }
  dialog { padding: 20px 18px 22px; }
}
</style>
</head>
<body>
<section class="stage">
  <div class="viewport">
    <canvas id="space" tabindex="0" role="img" aria-label="Map of your journey out from Earth, past the Moon and the planets. Use the arrow keys to move between stops."></canvas>
    <header class="hud">
      <div class="brand"><b>●</b>&nbsp; How far · ${data.demo ? 'Demo with sample data' : data.today}</div>
      <div class="big" id="big"></div>
      <div class="line" id="line"></div>
      <div class="line next" id="nextline"></div>
    </header>
    <div class="hint">Distances are scaled so the Moon is close and the planets are far · planets enlarged · drag to travel · scroll to zoom · click any planet</div>
    <div class="controls">
      <button class="zoom" id="zin" aria-label="Zoom in">+</button>
      <button class="zoom" id="zout" aria-label="Zoom out">−</button>
        <button class="wide" id="earth">Earth</button>
      <button id="me">Find me</button>
    </div>
  </div>
  <div class="bar">
    <nav class="periods" id="periods" aria-label="Period"></nav>
    <nav class="menu" aria-label="More">
      <button id="open-about" class="icon" aria-label="About how-far" title="About how-far">i</button>
      <button id="open-log">Logbook</button>
      <button id="open-ach">Achievements<span id="ach-count"></span></button>
      <button id="open-share">Share</button>
    </nav>
  </div>
  <aside class="info" id="info" aria-live="polite">
    <div class="kicker" id="i-kicker"></div>
    <h2 id="i-name"></h2>
    <div class="dist" id="i-dist"></div>
    <p id="i-fact"></p>
    <div class="stepper"><button id="prev" aria-label="Previous stop">◀</button><span id="i-pos"></span><button id="next" aria-label="Next stop">▶</button></div>
  </aside>
</section>

<dialog id="about-dialog" class="narrow" aria-labelledby="about-title">
  <header><h3 id="about-title">About how-far</h3><button class="close" aria-label="Close">✕</button></header>
  <p class="lead">How far has your AI coding taken you? how-far turns your Claude Code and Codex tokens into distance travelled from Earth.</p>
  <div class="maker">
    <span>Made by</span>
    <a class="name" href="https://hardeepasrani.com" target="_blank" rel="noopener">Hardeep Asrani</a>
  </div>
  <div class="links">
    <a href="https://hardeepasrani.com" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2a10 10 0 100 20 10 10 0 000-20zm6.9 6h-2.9a15.7 15.7 0 00-1.4-3.6A8 8 0 0118.9 8zM12 4c.8 1.1 1.5 2.5 1.9 4h-3.8c.4-1.5 1.1-2.9 1.9-4zM4.3 14a8.2 8.2 0 010-4h3.4a16.5 16.5 0 000 4H4.3zm.8 2h2.9c.3 1.3.8 2.5 1.4 3.6A8 8 0 015.1 16zM8 8H5.1a8 8 0 014.3-3.6C8.8 5.5 8.3 6.7 8 8zm4 12c-.8-1.1-1.5-2.5-1.9-4h3.8c-.4 1.5-1.1 2.9-1.9 4zm2.3-6H9.7a14.7 14.7 0 010-4h4.6a14.7 14.7 0 010 4zm.3 5.6c.6-1.1 1.1-2.3 1.4-3.6h2.9a8 8 0 01-4.3 3.6zM16.3 14a16.5 16.5 0 000-4h3.4a8.2 8.2 0 010 4h-3.4z"/></svg>hardeepasrani.com</a>
    <a href="https://github.com/HardeepAsrani" target="_blank" rel="noopener"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M8 0C3.58 0 0 3.58 0 8c0 3.54 2.29 6.53 5.47 7.59.4.07.55-.17.55-.38 0-.19-.01-.82-.01-1.49-2.01.37-2.53-.49-2.69-.94-.09-.23-.48-.94-.82-1.13-.28-.15-.68-.52-.01-.53.63-.01 1.08.58 1.23.82.72 1.21 1.87.87 2.33.66.07-.52.28-.87.51-1.07-1.78-.2-3.64-.89-3.64-3.95 0-.87.31-1.59.82-2.15-.08-.2-.36-1.02.08-2.12 0 0 .67-.21 2.2.82.64-.18 1.32-.27 2-.27.68 0 1.36.09 2 .27 1.53-1.04 2.2-.82 2.2-.82.44 1.1.16 1.92.08 2.12.51.56.82 1.27.82 2.15 0 3.07-1.87 3.75-3.65 3.95.29.25.54.73.54 1.48 0 1.07-.01 1.93-.01 2.2 0 .21.15.46.55.38A8.013 8.013 0 0016 8c0-4.42-3.58-8-8-8z"/></svg>GitHub</a>
    <a href="https://x.com/HardeepAsrani" target="_blank" rel="noopener"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.9-6.4L6.3 22H3.2l7.3-8.3L1 2h6.3l4.4 5.9L18.9 2zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20z"/></svg>@HardeepAsrani</a>
  </div>
  <p class="about"><a href="https://github.com/HardeepAsrani/how-far" target="_blank" rel="noopener">how-far on GitHub</a> · MIT licence</p>
  <p class="about">Made by how-far from Claude Code and Codex logs on this computer. Nothing on this page was sent anywhere. The map uses the cube root of each distance: the order and the sense of scale are right (the Moon is close, Neptune is far), but the largest distances are squeezed so the solar system fits on a screen. Planet sizes are enlarged.${data.customWeights ? ' Custom token weights are in use.' : ''}</p>
</dialog>
<dialog id="log-dialog" aria-labelledby="log-title">
  <header><h3 id="log-title">Logbook</h3><button class="close" aria-label="Close">✕</button></header>
  <ol class="log" id="stops"></ol>
</dialog>
<dialog id="ach-dialog" aria-labelledby="ach-title">
  <header><h3 id="ach-title">Achievements</h3><button class="close" aria-label="Close">✕</button></header>
  <div class="badges" id="badges"></div>
</dialog>
<dialog id="share-dialog" aria-labelledby="share-title">
  <header><h3 id="share-title">Share</h3><button class="close" aria-label="Close">✕</button></header>
  <div class="share">
    <canvas id="card" width="1200" height="630" aria-label="Share image"></canvas>
    <div class="row">
      <p>Made on this computer. Nothing is sent until you post it.</p>
      <div class="actions">
        <a id="post-x" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18.9 2H22l-6.8 7.8L23 22h-6.2l-4.9-6.4L6.3 22H3.2l7.3-8.3L1 2h6.3l4.4 5.9L18.9 2zm-1.1 18h1.7L6.3 3.9H4.5L17.8 20z"/></svg>Post on X</a>
        <a id="post-fb" target="_blank" rel="noopener noreferrer"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M13.5 22v-8h2.7l.4-3.2h-3.1V8.8c0-.9.3-1.6 1.6-1.6h1.7V4.4c-.3 0-1.3-.1-2.5-.1-2.5 0-4.1 1.5-4.1 4.2v2.3H7.5V14h2.7v8h3.3z"/></svg>Facebook</a>
        <button id="native-share" hidden>Share…</button>
        <button id="save" class="primary">Save image</button>
      </div>
    </div>
    <p class="note" id="share-note" aria-live="polite"></p>
  </div>
</dialog>
<script>
const DATA = ${scriptJson(data)};
const $ = (id) => document.getElementById(id);
const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text !== undefined) e.textContent = text; return e; };
const LG = (km) => Math.log10(Math.max(km, 1));
const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
const TAU = Math.PI * 2;
/**
 * Position along the route: the cube root of the distance. True scale would put
 * the Moon on top of Earth next to Pluto; a log scale makes the Moon look as far
 * from Earth as Pluto is from the Sun. The cube root sits between the two.
 */
const U = (km) => Math.cbrt(Math.max(0, km));
const KM = (u) => u * u * u;
/** How wide each belt is drawn, in route units. */
const BELT_U = { 'asteroid-belt': 120, 'kuiper-belt': 300, 'oort-cloud': 18000 };

// How each stop is drawn: [kind, short label, radius in km (sets size), light colour, dark colour].
const LOOK = {
  'karman-line': ['shell', 'Kármán line'], iss: ['craft', 'ISS'], gps: ['craft', 'GPS'], geostationary: ['craft', 'Geostationary'],
  moon: ['planet', 'Moon', 1737, '#ecebe6', '#5d5a55'], jwst: ['jwst', 'Webb telescope'],
  venus: ['planet', 'Venus', 6052, '#fbe9c0', '#b0803a'], 'mars-closest': ['planet', 'Mars', 3390, '#f4a07a', '#7f2c12'],
  mercury: ['planet', 'Mercury', 2440, '#d6cfc6', '#5a544e'], 'one-au': ['sun', 'Sun', 696000, '#fff8dc', '#ff9a2a'],
  'asteroid-belt': ['belt', 'Asteroid belt', 0, '#b8ad9c'], ceres: ['planet', 'Ceres', 470, '#c4beb4', '#4e4a44'],
  'mars-farthest': ['ghost', 'Mars, farthest', 3390, '#f4a07a'],
  jupiter: ['banded', 'Jupiter', 69911, '#f6e4c6', '#a06a40'], saturn: ['ringed', 'Saturn', 58232, '#f6e6bc', '#a78549'],
  uranus: ['tilted', 'Uranus', 25362, '#d5f7f6', '#4f9fae'], neptune: ['planet', 'Neptune', 24622, '#a5c0ff', '#1c3aa4'],
  'kuiper-belt': ['belt', 'Kuiper Belt', 0, '#a9d2e4'], pluto: ['planet', 'Pluto', 1188, '#f4e1cb', '#8c6a50'],
  arrokoth: ['snowman', 'Arrokoth', 18, '#d9906e', '#6e3020'], 'termination-shock': ['shell', 'Termination shock'],
  heliopause: ['shell', 'Heliopause'], 'light-day': ['shell', '1 light-day'], 'oort-cloud': ['belt', 'Oort Cloud', 0, '#bcd8ff'],
  'light-year': ['shell', '1 light-year'], proxima: ['star', 'Proxima Centauri', 0, '#ff9a6e'],
  sirius: ['star', 'Sirius', 0, '#d6e7ff'], 'galactic-centre': ['galaxy', 'Galactic centre', 0, '#ffe2b0'],
  andromeda: ['galaxy', 'Andromeda', 0, '#d8d0ff'], 'observable-universe': ['shell', 'Edge of the observable universe'],
};
const PRIORITY = { planet: 3, banded: 3, ringed: 3, tilted: 3, sun: 4, star: 3, galaxy: 3, craft: 2, jwst: 2, belt: 2, snowman: 2, shell: 1, ghost: 1 };

const STOPS = DATA.milestones.map((m) => ({ ...m, horizon: false }))
  .concat(DATA.horizons.map((h) => ({ ...h, reached: null, unlocked: h.km <= DATA.allTimeKm, horizon: true })))
  .map((s) => { const look = LOOK[s.id] || ['planet', s.name, 1000, '#ccc', '#555']; return { ...s, look, kind: look[0], label: look[1] }; });

const sizeOf = (s, k) => {
  if (s.kind === 'sun') return 19 * k;
  if (s.kind === 'snowman') return 3.2 * k;
  const r = s.look[2];
  return r ? Math.max(3, 3 + 4 * Math.log10(r / 100)) * k : 4 * k;
};

const state = { period: 3, shipKm: DATA.allTimeKm, selected: -1, hover: -1, t: 0 };
/** In the all-time view a stop counts as passed once unlocked, even if lower weights now put you short of it. */
const isPassed = (s) => s.km <= state.shipKm || (state.period === 3 && s.unlocked);
const firstAhead = () => STOPS.findIndex((s) => !isPassed(s));

// ----- Number formatting -----
function fmt(km) {
  if (km >= 9.4607e12) { const ly = km / 9.4607e12; return words(ly) + ' light-year' + (ly >= 1 && ly < 1.05 ? '' : 's'); }
  const units = [[1e9, 'B'], [1e6, 'M'], [1e3, 'k']];
  for (const [size, s] of units) if (km >= size) return trim(km / size) + s + ' km';
  return Math.round(km) + ' km';
}
function trim(n) { return String(n < 10 ? Math.floor(n * 10) / 10 : Math.floor(n)); }
function words(n) {
  const w = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million']];
  for (const [size, word] of w) if (n >= size) return trim(n / size) + ' ' + word;
  return n < 10 ? trim(n) : Math.floor(n).toLocaleString('en');
}
function fmtYears(y) {
  if (!isFinite(y)) return 'never';
  if (y < 1) return 'under a year';
  const w = [[1e12, 'trillion'], [1e9, 'billion'], [1e6, 'million'], [1e3, 'thousand']];
  for (const [size, word] of w) if (y >= size) return Math.round(y / size).toLocaleString('en') + ' ' + word + ' years';
  return Math.round(y).toLocaleString('en') + ' years';
}
function gridLabel(km) {
  if (km >= 9.4607e12) return words(km / 9.4607e12) + ' ly';
  return fmt(km).replace(' km', '') + ' km';
}

// ----- Starfield (fixed seed so the sky is the same every time) -----
let seed = 11;
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
const SKY = Array.from({ length: 520 }, () => ({ x: rnd(), y: rnd(), z: 0.15 + rnd() * 0.85, r: rnd() < 0.08 ? 1.5 : 0.4 + rnd() * 0.8, a: 0.25 + rnd() * 0.6, p: rnd() * TAU }));
const NEBULAE = [[0.18, 0.75, 0.55, '70,90,190'], [0.72, 0.2, 0.5, '160,60,110'], [0.95, 0.85, 0.45, '40,120,160']];
function beltDots(id, count) {
  let s = 0; for (const ch of id) s = (s * 31 + ch.charCodeAt(0)) % 2147483647;
  const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  return Array.from({ length: count }, () => ({ dx: r() - 0.5, dy: (r() + r() + r() - 1.5) / 1.5, rr: 0.5 + r() * 1.3, a: 0.25 + r() * 0.6 }));
}
const BELTS = {};
for (const s of STOPS) if (s.kind === 'belt') BELTS[s.id] = beltDots(s.id, s.id === 'oort-cloud' ? 260 : 150);

// ----- Drawing -----
function sphere(g, x, y, s, light, dark) {
  const body = g.createRadialGradient(x - s * 0.4, y - s * 0.45, s * 0.05, x, y, s * 1.05);
  body.addColorStop(0, light); body.addColorStop(1, dark);
  g.fillStyle = body; g.beginPath(); g.arc(x, y, s, 0, TAU); g.fill();
  const night = g.createLinearGradient(x - s, y - s * 0.3, x + s, y + s * 0.3);
  night.addColorStop(0.5, 'rgba(0,0,0,0)'); night.addColorStop(1, 'rgba(0,0,0,.6)');
  g.fillStyle = night; g.fill();
}
function earth(g, x, y, s) {
  const halo = g.createRadialGradient(x, y, s * 0.9, x, y, s * 1.6);
  halo.addColorStop(0, 'rgba(120,190,255,.45)'); halo.addColorStop(1, 'rgba(120,190,255,0)');
  g.fillStyle = halo; g.beginPath(); g.arc(x, y, s * 1.6, 0, TAU); g.fill();
  sphere(g, x, y, s, '#9fdcff', '#0d3577');
  g.save(); g.beginPath(); g.arc(x, y, s, 0, TAU); g.clip();
  g.fillStyle = 'rgba(92,160,90,.85)';
  for (const [dx, dy, rx, ry, rot] of [[-0.38, -0.18, 0.3, 0.2, 0.6], [-0.2, 0.3, 0.16, 0.3, -0.2], [0.3, -0.3, 0.26, 0.16, 0.3], [0.42, 0.2, 0.14, 0.22, 0.1]]) { g.beginPath(); g.ellipse(x + dx * s, y + dy * s, rx * s, ry * s, rot, 0, TAU); g.fill(); }
  g.fillStyle = 'rgba(255,255,255,.32)';
  for (const [dx, dy, rx, ry] of [[-0.1, -0.62, 0.5, 0.07], [0.2, 0.05, 0.45, 0.06], [-0.3, 0.6, 0.4, 0.06]]) { g.beginPath(); g.ellipse(x + dx * s, y + dy * s, rx * s, ry * s, -0.15, 0, TAU); g.fill(); }
  const night = g.createLinearGradient(x - s, y, x + s, y); night.addColorStop(0.55, 'rgba(0,0,0,0)'); night.addColorStop(1, 'rgba(0,0,0,.55)');
  g.fillStyle = night; g.fillRect(x - s, y - s, 2 * s, 2 * s);
  g.restore();
}
function glow(g, x, y, r, rgb, a) {
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, 'rgba(' + rgb + ',' + a + ')'); gr.addColorStop(1, 'rgba(' + rgb + ',0)');
  g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
}
const hexRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)).join(',');
function ring(g, x, y, s, rot, half, color, width) {
  g.strokeStyle = color; g.lineWidth = width;
  g.beginPath(); g.ellipse(x, y, s * 2.15, s * 0.55, rot, half ? Math.PI : 0, half ? TAU : Math.PI); g.stroke();
}

function drawBody(g, s, x, y, k, H, spreadOf, lit) {
  const [kind, , , c1, c2] = s.look;
  const size = sizeOf(s, k);
  g.globalAlpha = lit ? 1 : 0.5;
  switch (kind) {
    case 'planet': sphere(g, x, y, size, c1, c2); break;
    case 'banded':
      sphere(g, x, y, size, c1, c2);
      g.save(); g.beginPath(); g.arc(x, y, size, 0, TAU); g.clip();
      g.fillStyle = 'rgba(120,70,40,.32)';
      for (const b of [-0.62, -0.3, 0.05, 0.38, 0.66]) g.fillRect(x - size, y + b * size, 2 * size, size * 0.13);
      g.fillStyle = 'rgba(190,80,50,.7)'; g.beginPath(); g.ellipse(x + size * 0.25, y + size * 0.3, size * 0.2, size * 0.11, 0, 0, TAU); g.fill();
      g.restore(); break;
    case 'ringed':
      ring(g, x, y, size, -0.32, true, 'rgba(236,214,160,.75)', size * 0.22);
      sphere(g, x, y, size, c1, c2);
      ring(g, x, y, size, -0.32, false, 'rgba(236,214,160,.85)', size * 0.22);
      ring(g, x, y, size * 0.82, -0.32, false, 'rgba(255,240,200,.35)', size * 0.08); break;
    case 'tilted':
      ring(g, x, y, size * 0.75, 1.4, true, 'rgba(200,240,245,.45)', size * 0.06);
      sphere(g, x, y, size, c1, c2);
      ring(g, x, y, size * 0.75, 1.4, false, 'rgba(200,240,245,.6)', size * 0.06); break;
    case 'sun': {
      const pulse = REDUCED ? 1 : 1 + 0.04 * Math.sin(state.t * 1.3);
      glow(g, x, y, size * 6 * pulse, '255,170,60', 0.28);
      glow(g, x, y, size * 2.2, '255,220,140', 0.6);
      sphere(g, x, y, size, c1, c2); break;
    }
    case 'ghost':
      g.setLineDash([3, 4]); g.strokeStyle = c1; g.lineWidth = 1.2;
      g.beginPath(); g.arc(x, y, size, 0, TAU); g.stroke(); g.setLineDash([]); break;
    case 'snowman':
      sphere(g, x - size * 0.7, y, size, c1, c2); sphere(g, x + size * 0.9, y, size * 0.8, c1, c2); break;
    case 'craft':
      g.fillStyle = '#dfe6f2'; g.fillRect(x - 2 * k, y - 1.5 * k, 4 * k, 3 * k);
      g.fillStyle = '#4f7fd6'; g.fillRect(x - 9 * k, y - 2.5 * k, 5.5 * k, 5 * k); g.fillRect(x + 3.5 * k, y - 2.5 * k, 5.5 * k, 5 * k); break;
    case 'jwst': {
      g.fillStyle = 'rgba(200,170,230,.75)';
      g.beginPath(); g.moveTo(x - 9 * k, y + 2 * k); g.lineTo(x, y + 7 * k); g.lineTo(x + 9 * k, y + 2 * k); g.lineTo(x, y + 4 * k); g.fill();
      g.fillStyle = '#e8c15a';
      g.beginPath(); for (let i = 0; i < 6; i++) { const a = i * TAU / 6 + Math.PI / 6; g.lineTo(x + Math.cos(a) * 5 * k, y - 2 * k + Math.sin(a) * 5 * k); } g.fill();
      break;
    }
    case 'belt': {
      const spread = Math.max(14, spreadOf(s)), rgb = hexRgb(c1);
      for (const d of BELTS[s.id]) {
        g.fillStyle = 'rgba(' + rgb + ',' + d.a + ')';
        g.beginPath(); g.arc(x + d.dx * spread, y + d.dy * H * 0.32, d.rr * Math.min(k, 1.4), 0, TAU); g.fill();
      }
      break;
    }
    case 'shell': {
      const strong = s.id === 'heliopause' || s.id === 'observable-universe';
      g.strokeStyle = strong ? 'rgba(143,211,255,.55)' : 'rgba(143,211,255,.28)'; g.lineWidth = strong ? 1.6 : 1;
      g.setLineDash(strong ? [] : [2, 6]);
      g.beginPath(); g.moveTo(x - 10 * k, y - H * 0.4); g.quadraticCurveTo(x + 14 * k, y, x - 10 * k, y + H * 0.4); g.stroke();
      g.setLineDash([]);
      g.fillStyle = strong ? '#8fd3ff' : 'rgba(143,211,255,.6)'; g.beginPath(); g.arc(x + 2 * k, y, 2.2, 0, TAU); g.fill();
      break;
    }
    case 'star': {
      const rgb = hexRgb(c1);
      glow(g, x, y, 22 * k, rgb, 0.5);
      g.strokeStyle = 'rgba(' + rgb + ',.7)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x - 16 * k, y); g.lineTo(x + 16 * k, y); g.moveTo(x, y - 16 * k); g.lineTo(x, y + 16 * k); g.stroke();
      g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 2.6 * k, 0, TAU); g.fill(); break;
    }
    case 'galaxy': {
      const rgb = hexRgb(c1);
      g.save(); g.translate(x, y); g.rotate(-0.45); g.scale(1, 0.42);
      glow(g, 0, 0, 30 * k, rgb, 0.5);
      g.fillStyle = 'rgba(' + rgb + ',.55)';
      for (let arm = 0; arm < 2; arm++) for (let i = 0; i < 46; i++) {
        const t = i / 46, a = arm * Math.PI + t * 5.2, r = (3 + t * 26) * k;
        g.beginPath(); g.arc(Math.cos(a) * r, Math.sin(a) * r, (1.6 - t) * k, 0, TAU); g.fill();
      }
      g.fillStyle = '#fff8e8'; g.beginPath(); g.arc(0, 0, 3 * k, 0, TAU); g.fill();
      g.restore(); break;
    }
  }
  g.globalAlpha = 1;
  return Math.max(size, kind === 'galaxy' || kind === 'star' ? 14 * k : kind === 'craft' || kind === 'jwst' ? 9 * k : kind === 'shell' || kind === 'belt' ? 8 : size);
}

function rocket(g, x, y, k, t) {
  const flick = REDUCED ? 1 : 0.8 + 0.25 * Math.sin(t * 23) + 0.15 * Math.sin(t * 37);
  glow(g, x, y, 34 * k, '255,110,60', 0.35);
  const flame = g.createLinearGradient(x - 26 * k * flick, y, x - 8 * k, y);
  flame.addColorStop(0, 'rgba(255,90,54,0)'); flame.addColorStop(0.6, 'rgba(255,140,60,.9)'); flame.addColorStop(1, '#fff3c4');
  g.fillStyle = flame; g.beginPath(); g.moveTo(x - 8 * k, y - 4 * k); g.quadraticCurveTo(x - 30 * k * flick, y, x - 8 * k, y + 4 * k); g.fill();
  g.fillStyle = '#ff5a36';
  g.beginPath(); g.moveTo(x - 6 * k, y - 4.5 * k); g.lineTo(x - 11 * k, y - 10 * k); g.lineTo(x - 1 * k, y - 4.5 * k); g.fill();
  g.beginPath(); g.moveTo(x - 6 * k, y + 4.5 * k); g.lineTo(x - 11 * k, y + 10 * k); g.lineTo(x - 1 * k, y + 4.5 * k); g.fill();
  const hull = g.createLinearGradient(x, y - 5 * k, x, y + 5 * k); hull.addColorStop(0, '#ffffff'); hull.addColorStop(1, '#aab4c8');
  g.fillStyle = hull;
  g.beginPath(); g.moveTo(x - 9 * k, y - 5 * k); g.lineTo(x + 6 * k, y - 5 * k); g.quadraticCurveTo(x + 15 * k, y, x + 6 * k, y + 5 * k); g.lineTo(x - 9 * k, y + 5 * k); g.closePath(); g.fill();
  g.fillStyle = '#1b2b55'; g.beginPath(); g.arc(x + 3 * k, y, 2.2 * k, 0, TAU); g.fill();
}

/**
 * Draws the whole map for a camera: c is the centre and ppd the pixels per unit,
 * where the unit is a km (true scale) or a decade of km (compressed). Returns hit areas.
 */
function drawScene(g, W, H, cam, o) {
  const X = (u) => W / 2 + (u - cam.c) * cam.ppd;
  const XK = (km) => X(U(km));
  const k = 1.15 * (o.scale || 1);
  const spreadOf = (s) => (BELT_U[s.id] || 0) * cam.ppd;
  const y0 = o.y0;
  g.fillStyle = '#04060c'; g.fillRect(0, 0, W, H);
  for (const [nx, ny, nr, rgb] of NEBULAE) {
    const cx = ((nx * W * 1.6 - cam.c * cam.ppd * 0.05) % (W * 1.6) + W * 1.6) % (W * 1.6) - W * 0.3;
    glow(g, cx, ny * H, nr * Math.max(W, H), rgb, 0.09);
  }
  for (const s of SKY) {
    const sx = ((s.x * W - cam.c * cam.ppd * 0.04 * s.z) % W + W) % W;
    const tw = REDUCED ? 1 : 0.75 + 0.25 * Math.sin(state.t * (0.6 + s.z) + s.p);
    g.fillStyle = 'rgba(220,230,255,' + s.a * tw + ')';
    g.fillRect(sx, s.y * H, s.r, s.r);
  }

  // Grid at round distances (1, 2 and 5 × 10ⁿ km), skipping lines that would be too close together.
  const span = W / cam.ppd, uLo = Math.max(0, cam.c - span / 2), uHi = cam.c + span / 2;
  g.font = '600 10px ' + getComputedStyle(document.body).fontFamily;
  g.textAlign = 'center';
  let lastX = -Infinity;
  for (let n = Math.max(0, Math.floor(Math.log10(Math.max(1, KM(uLo))))); n <= Math.log10(KM(uHi)) + 1; n++) {
    for (const f of [1, 2, 5]) {
      const km = f * Math.pow(10, n), x = XK(km);
      if (x < 0 || x > W || x - lastX < 90 || x - X(0) < 60) continue;
      lastX = x;
      g.strokeStyle = 'rgba(160,180,220,.07)'; g.lineWidth = 1;
      g.beginPath(); g.moveTo(x, 0); g.lineTo(x, H); g.stroke();
      if (o.grid !== false) { g.fillStyle = 'rgba(160,180,220,.42)'; g.fillText(gridLabel(km).toUpperCase(), x, H - 14); }
    }
  }

  // The route.
  const earthX = X(0), shipX = XK(o.shipKm), earthR = 24 * k;
  // At true scale, stops this close to Earth would sit on top of it: zoom in to see them.
  const tooClose = (x) => Math.abs(x - earthX) < earthR + 10;
  g.strokeStyle = 'rgba(200,215,240,.16)'; g.lineWidth = 1; g.setLineDash([2, 7]);
  g.beginPath(); g.moveTo(Math.max(earthX, -10), y0); g.lineTo(W + 10, y0); g.stroke(); g.setLineDash([]);
  if (o.shipKm > 0 && shipX > -40) {
    const from = Math.max(earthX, -40);
    const trail = g.createLinearGradient(from, 0, shipX, 0);
    trail.addColorStop(0, 'rgba(255,90,54,.15)'); trail.addColorStop(0.85, 'rgba(255,110,60,.85)'); trail.addColorStop(1, '#ffd6b0');
    g.save(); g.shadowColor = 'rgba(255,90,54,.8)'; g.shadowBlur = 14;
    g.strokeStyle = trail; g.lineWidth = 2.5; g.beginPath(); g.moveTo(from, y0); g.lineTo(Math.min(shipX, W + 40), y0); g.stroke();
    g.restore();
  }

  const hits = [], labels = [], hidden = [];
  const order = STOPS.map((s, i) => i).sort((a, b) => (STOPS[a].kind === 'belt' || STOPS[a].kind === 'shell' ? -1 : 0) - (STOPS[b].kind === 'belt' || STOPS[b].kind === 'shell' ? -1 : 0));
  for (const i of order) {
    const s = STOPS[i], x = XK(s.km);
    const reach = s.kind === 'belt' ? spreadOf(s) : 40;
    if (x < -reach - 60 || x > W + reach + 60) continue;
    if (tooClose(x) && i !== o.selected) { hidden.push(s); continue; }
    const lit = s.km <= o.shipKm;
    const r = drawBody(g, s, x, y0, k, H, spreadOf, lit);
    hits.push({ i, x, r: Math.max(r, 10) });
    labels.push({ i, x, r, lit, pri: (PRIORITY[s.kind] || 1) + (i === o.selected ? 20 : i === o.hover ? 10 : i === o.next ? 15 : 0) });
  }
  if (earthX > -60) {
    earth(g, earthX, y0, earthR);
    const moonHidden = hidden.some((h) => h.id === 'moon');
    labels.push({ i: -1, x: earthX, r: earthR, lit: true, pri: 30, text: moonHidden ? 'Earth & Moon' : 'Earth' });
  }

  // Selection reticle.
  if (o.selected >= 0) {
    const hit = hits.find((h) => h.i === o.selected);
    if (hit) {
      g.save(); g.translate(hit.x, y0); g.rotate(REDUCED ? 0 : state.t * 0.4);
      g.strokeStyle = '#ffcf6e'; g.lineWidth = 1.5; g.setLineDash([6, 5]);
      g.beginPath(); g.arc(0, 0, hit.r + 9, 0, TAU); g.stroke(); g.restore();
    }
  }

  // Other periods as small markers on the trail.
  if (o.marks) for (const m of o.marks) {
    const mx = XK(m.km); if (m.km <= 0 || mx < 0 || mx > W || tooClose(mx)) continue;
    g.fillStyle = '#ffcf6e'; g.beginPath(); g.moveTo(mx, y0 - 5); g.lineTo(mx + 5, y0); g.lineTo(mx, y0 + 5); g.lineTo(mx - 5, y0); g.fill();
    labels.push({ i: -2, x: mx, r: 6, lit: true, pri: 0.5, text: m.label, color: 'rgba(255,207,110,.85)', lane: 'deep' });
  }

  if (o.shipKm > 0 && shipX > -40 && shipX < W + 40 && !(tooClose(shipX) && o.shipKm < 1e5)) rocket(g, shipX, y0, k * 1.15, state.t);
  const shipLabel = 'YOU · ' + fmt(o.shipKm).toUpperCase();
  if (o.shipKm > 0 && shipX >= 0 && shipX <= W) labels.push({ i: -3, x: shipX, r: 12 * k, lit: true, pri: 50, text: shipLabel, color: '#ff8a66', lane: 'below' });

  // Labels: highest priority first, above the route, then below; skipped if there is no room.
  if (o.labels !== false) {
    g.textAlign = 'center';
    const above = [], below = [], deep = [];
    const free = (lane, a, b) => lane.every(([p, q]) => b < p || a > q);
    labels.sort((a, b) => b.pri - a.pri);
    for (const lb of labels) {
      const text = lb.text || STOPS[lb.i].label;
      const strong = lb.pri >= 3;
      g.font = (strong ? '700 13px ' : '600 11px ') + getComputedStyle(document.body).fontFamily;
      const w = g.measureText(text).width + 14, a = lb.x - w / 2, b = lb.x + w / 2;
      let y = null;
      if (lb.lane === 'deep') { if (free(deep, a, b)) { deep.push([a, b]); y = y0 + 64 * Math.min(k, 1.3); } }
      else if (lb.lane !== 'below' && free(above, a, b)) { above.push([a, b]); y = y0 - lb.r - 14; }
      else if (free(below, a, b)) { below.push([a, b]); y = y0 + lb.r + 22; }
      else if (free(deep, a, b)) { deep.push([a, b]); y = y0 + 64 * Math.min(k, 1.3); }
      if (y === null) continue;
      g.fillStyle = lb.color || (lb.i === o.selected ? '#ffcf6e' : lb.lit ? '#eef1f7' : '#8590a6');
      g.fillText(text, lb.x, y);
    }
    g.font = '700 11px ' + getComputedStyle(document.body).fontFamily;
    if (o.shipKm > 0 && (shipX < 0 || shipX > W)) { g.fillStyle = '#ff8a66'; g.textAlign = shipX < 0 ? 'left' : 'right'; g.fillText(shipX < 0 ? '◀ ' + shipLabel : shipLabel + ' ▶', shipX < 0 ? 16 : W - 16, y0 - 64); }
    if (earthX < -60 && o.grid !== false) { g.textAlign = 'left'; g.fillStyle = 'rgba(160,180,220,.6)'; g.fillText('◀ EARTH', 16, y0 - 64 + (shipX < 0 ? 18 : 0)); }
  }
  return hits;
}

// ----- The live map -----
const canvas = $('space'), ctx = canvas.getContext('2d');
let W = 0, H = 0, hits = [];
const cam = { c: 3, ppd: 200 };
let tween = null;

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  W = canvas.clientWidth; H = canvas.clientHeight;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}
const MAX_U = U(STOPS[STOPS.length - 1].km) * 1.3;
/** The route's height: just above the stop card when the window is short, so the card never covers it. */
function routeY() {
  const info = $('info'), hud = document.querySelector('.hud');
  if (getComputedStyle(info).position !== 'absolute') return H * 0.58;
  const above = info.offsetTop - 80, below = hud.offsetTop + hud.offsetHeight + 70;
  return Math.max(below, Math.min(H * 0.58, above));
}
function clampCam(c, ppd) {
  ppd = Math.min(W / 12, Math.max((W * 0.5) / MAX_U, ppd));
  return { c: Math.min(MAX_U, Math.max(-(W * 0.45) / ppd, c)), ppd };
}
/** Fits a stretch of the route (in route units) to the screen. */
function fitView(u0, u1) { return clampCam((u0 + u1) / 2, (W * 0.8) / Math.max(1, u1 - u0)); }
/** Earth on the left, you, and the next stop on the right. */
function homeView() {
  const next = STOPS[firstAhead()];
  return fitView(0, U(Math.max(state.shipKm * 1.15, next ? next.km * 1.15 : 0, 5e5)));
}
/** From Earth out to a stop, so its distance always reads against Earth's. */
const stopView = (s) => fitView(0, U(s.km * 1.25));
const earthView = () => fitView(0, U(5e5));
function fly(to, ms) {
  to = clampCam(to.c, to.ppd);
  if (REDUCED || !ms) { cam.c = to.c; cam.ppd = to.ppd; tween = null; return; }
  tween = { from: { ...cam }, to, start: performance.now(), ms };
}
function frame(now) {
  state.t = now / 1000;
  if (tween) {
    const p = Math.min(1, (now - tween.start) / tween.ms), e = p < 0.5 ? 4 * p * p * p : 1 - Math.pow(-2 * p + 2, 3) / 2;
    cam.ppd = Math.exp(Math.log(tween.from.ppd) + (Math.log(tween.to.ppd) - Math.log(tween.from.ppd)) * e);
    // Move the centre in step with the change in visible width, so a big zoom keeps both ends in view.
    const s0 = 1 / tween.from.ppd, s1 = 1 / tween.to.ppd, sNow = 1 / cam.ppd;
    const f = Math.abs(s1 - s0) > Math.max(s0, s1) * 0.05 ? (sNow - s0) / (s1 - s0) : e;
    cam.c = tween.from.c + (tween.to.c - tween.from.c) * f;
    if (p >= 1) tween = null;
  }
  if (!document.hidden) {
    const marks = DATA.periods.filter((p, i) => i !== state.period).map((p) => ({ km: p.km, label: p.label.replace('This ', '').toUpperCase() }));
    hits = drawScene(ctx, W, H, cam, { y0: routeY(), shipKm: state.shipKm, selected: state.selected, hover: state.hover, next: firstAhead(), marks });
  }
  requestAnimationFrame(frame);
}

// HUD
function setPeriod(i) {
  state.period = i;
  const p = DATA.periods[i];
  state.shipKm = p.km;
  for (const b of $('periods').children) b.setAttribute('aria-pressed', String(b.dataset.i === String(i)));
  const big = $('big'); big.textContent = p.text.replace(/ km$/, ''); if (/ km$/.test(p.text)) big.append(el('small', '', 'km'));
  const line = $('line'); line.textContent = (i === 3 ? 'All time' + (DATA.since ? ' since ' + DATA.since : '') : p.label) + ' · ';
  line.append(el('b', '', p.describe));
  const n = STOPS[firstAhead()], next = $('nextline'); next.textContent = '';
  if (n) { next.append('Next stop: '); next.append(el('b', '', n.label)); next.append(' · ' + fmt(n.km - p.km) + ' to go'); }
  const passed = STOPS.filter((s) => s.km <= p.km).length;
  select(passed > 0 ? passed - 1 : 0, false);
  fly(homeView(), 1400);
}
DATA.periods.forEach((p, i) => {
  const b = el('button', '', p.label.replace('This ', '')); b.dataset.i = String(i); b.onclick = () => setPeriod(i);
  $('periods').append(b);
});

function select(i, move) {
  i = Math.max(0, Math.min(STOPS.length - 1, i));
  state.selected = i;
  const s = STOPS[i], ahead = firstAhead();
  const kicker = $('i-kicker'), fact = $('i-fact');
  const passed = isPassed(s);
  kicker.className = 'kicker ' + (s.horizon ? 'beyond' : passed ? 'passed' : i === ahead ? 'next' : 'ahead');
  kicker.textContent = s.horizon ? 'Beyond reach' : passed ? (state.period === 3 && s.reached ? 'Passed · ' + s.reached : 'Passed') : i === ahead ? 'Next stop' : 'Ahead';
  $('i-name').textContent = s.name;
  let dist = s.text + ' from Earth';
  if (s.horizon) {
    const years = DATA.pacePerDay > 0 ? (s.km - DATA.allTimeKm) / DATA.pacePerDay / 365.25 : Infinity;
    dist += ' · at this month\\'s pace, ' + fmtYears(years);
  } else if (!passed) dist += ' · ' + fmt(s.km - state.shipKm) + ' to go';
  $('i-dist').textContent = dist;
  fact.textContent = ''; fact.className = '';
  if (s.unlocked || s.horizon) {
    fact.textContent = s.fact + ' ';
    if (s.source) { const a = el('a', '', 'Source'); a.href = s.source; a.rel = 'noreferrer'; a.target = '_blank'; fact.append(a); }
  } else { fact.className = 'locked'; fact.textContent = 'Get there to unlock its story.'; }
  $('i-pos').textContent = 'Stop ' + (i + 1) + ' of ' + DATA.totalStops;
  $('next').disabled = i >= STOPS.length - 1;
  $('next').title = i >= STOPS.length - 1 && STOPS.length < DATA.totalStops ? 'Reach this stop to reveal the next' : '';
  if (move) fly(stopView(s), 1100);
}
$('prev').onclick = () => select(state.selected - 1, true);
$('next').onclick = () => select(state.selected + 1, true);
$('me').onclick = () => fly(homeView(), 1200);
$('earth').onclick = () => fly(earthView(), 1400);

$('zin').onclick = () => fly({ c: cam.c, ppd: cam.ppd * 1.8 }, 350);
$('zout').onclick = () => fly({ c: cam.c, ppd: cam.ppd / 1.8 }, 350);

// Pointer: drag to pan, click to select.
let drag = null;
const hitAt = (x) => { let best = -1, d = Infinity; for (const h of hits) { const dd = Math.abs(h.x - x); if (dd <= h.r + 6 && dd < d) { d = dd; best = h.i; } } return best; };
canvas.addEventListener('pointerdown', (e) => { drag = { x: e.clientX, c: cam.c, moved: false }; canvas.setPointerCapture(e.pointerId); tween = null; });
canvas.addEventListener('pointermove', (e) => {
  const rect = canvas.getBoundingClientRect(), x = e.clientX - rect.left, y = e.clientY - rect.top;
  if (drag) {
    if (Math.abs(e.clientX - drag.x) > 4) { drag.moved = true; canvas.classList.add('dragging'); }
    if (drag.moved) { const n = clampCam(drag.c - (e.clientX - drag.x) / cam.ppd, cam.ppd); cam.c = n.c; }
    return;
  }
  state.hover = Math.abs(y - routeY()) < 60 ? hitAt(x) : -1;
  canvas.classList.toggle('pointing', state.hover >= 0);
});
canvas.addEventListener('pointerup', (e) => {
  canvas.classList.remove('dragging');
  if (drag && !drag.moved) { const rect = canvas.getBoundingClientRect(); const i = hitAt(e.clientX - rect.left); if (i >= 0 && Math.abs(e.clientY - rect.top - routeY()) < 60) select(i, true); }
  drag = null;
});
canvas.addEventListener('wheel', (e) => {
  e.preventDefault(); tween = null;
  const rect = canvas.getBoundingClientRect(), px = e.clientX - rect.left;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) { cam.c = clampCam(cam.c + e.deltaX / cam.ppd, cam.ppd).c; return; }
  const at = cam.c + (px - W / 2) / cam.ppd;
  const n = clampCam(cam.c, cam.ppd * Math.exp(-e.deltaY * 0.0018));
  cam.ppd = n.ppd; cam.c = clampCam(at - (px - W / 2) / cam.ppd, cam.ppd).c;
}, { passive: false });
canvas.addEventListener('keydown', (e) => {
  if (e.key === 'ArrowRight') { select(state.selected + 1, true); e.preventDefault(); }
  else if (e.key === 'ArrowLeft') { select(state.selected - 1, true); e.preventDefault(); }
  else if (e.key === '+' || e.key === '=') $('zin').click();
  else if (e.key === '-') $('zout').click();
});

new ResizeObserver(() => resize()).observe(canvas);
resize();
// Opening shot: start at Earth, then pull back to where you are.
setPeriod(3);
if (!REDUCED) { tween = null; fly(earthView(), 0); setTimeout(() => fly(homeView(), 3000), 450); }
requestAnimationFrame(frame);

// ----- Achievements -----
const GLOWS = ['#8fd3ff', '#ffcf6e', '#ff8a66', '#b9a4ff', '#7fe0b0'];
DATA.achievements.forEach((a, i) => {
  const color = GLOWS[i % GLOWS.length];
  const d = el('div', 'badge ' + (a.earned ? 'on' : 'off'));
  const medal = el('div', 'medal');
  medal.style.setProperty('--glow', color);
  medal.style.background = 'radial-gradient(circle at 35% 30%, #fff 0, ' + color + ' 22%, #1a2340 78%)';
  d.title = a.description;
  d.append(medal, el('b', '', a.name), el('span', '', a.earned ? a.earned : a.description));
  $('badges').append(d);
});

$('ach-count').textContent = ' ' + DATA.achievements.filter((a) => a.earned).length + '/' + DATA.achievements.length;

// ----- Logbook: every stop reached, plus the next; click one to fly there -----
STOPS.forEach((s, i) => {
  const passed = s.unlocked;
  const li = el('li', passed ? 'done' : 'next');
  const b = el('button');
  b.append(el('b', '', s.name), el('span', '', passed ? (s.reached ? s.reached : s.text) : 'Next · ' + fmt(s.km - DATA.allTimeKm) + ' to go'));
  b.onclick = () => { $('log-dialog').close(); if (state.period !== 3) setPeriod(3); select(i, true); };
  li.append(b);
  $('stops').append(li);
});

// ----- Pop-ups -----
for (const [button, dialog] of [['open-about', 'about-dialog'], ['open-log', 'log-dialog'], ['open-ach', 'ach-dialog'], ['open-share', 'share-dialog']]) {
  const d = $(dialog);
  $(button).onclick = () => d.showModal();
  d.querySelector('.close').onclick = () => d.close();
  d.addEventListener('click', (e) => { if (e.target === d) d.close(); });
}

// ----- Share card -----
(function card() {
  const c = $('card'), g = c.getContext('2d');
  const all = DATA.periods[3], nextIndex = STOPS.findIndex((x) => x.km > all.km);
  const far = U(Math.max(all.km * 1.15, nextIndex >= 0 ? STOPS[nextIndex].km * 1.1 : 0, 5e5));
  const view = { c: far * 0.44, ppd: 1080 / far };
  drawScene(g, 1200, 630, view, { y0: 455, shipKm: all.km, selected: -1, hover: -1, next: nextIndex, grid: false, scale: 1.1 });
  const shade = g.createLinearGradient(0, 0, 0, 360); shade.addColorStop(0, 'rgba(4,6,12,.92)'); shade.addColorStop(1, 'rgba(4,6,12,0)');
  g.fillStyle = shade; g.fillRect(0, 0, 1200, 360);
  const font = (size, weight) => weight + ' ' + size + 'px ' + getComputedStyle(document.body).fontFamily;
  const display = (size) => '700 ' + size + 'px ' + getComputedStyle($('big')).fontFamily;
  g.textAlign = 'left';
  const words = DATA.card || { kicker: 'MY AI CODING HAS TRAVELLED', big: all.text, sub: all.describe.charAt(0).toUpperCase() + all.describe.slice(1) };
  g.fillStyle = '#8590a6'; g.font = font(22, 600); g.fillText(words.kicker, 72, 92);
  g.fillStyle = '#ffffff'; g.font = display(150); g.fillText(words.big, 64, 232);
  g.fillStyle = '#8fd3ff'; g.font = font(36, 600); g.fillText(words.sub, 72, 292);
  g.fillStyle = '#8590a6'; g.font = font(19, 500); g.textAlign = 'right';
  g.fillText('how-far · Claude Code + Codex · 1 token ≈ 1 km' + (DATA.customWeights ? ' · custom weights' : ''), 1160, 600);
  const fileName = 'how-far-' + all.text.replace(/\\s+/g, '') + '.png';
  const pngBlob = () => new Promise((resolve) => c.toBlob(resolve, 'image/png'));
  const note = (text) => { $('share-note').textContent = text; };
  const save = (blob) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = fileName;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  };
  $('save').onclick = () => pngBlob().then(save);

  // Social sites only take text and a link from a page like this, so the image goes on the clipboard
  // (or is saved, if the browser won't allow that) for the user to paste into the post.
  const text = 'My AI coding has travelled ' + all.text + ' (' + all.describe + ') 🚀 How far has yours gone?';
  $('post-x').href = 'https://x.com/intent/post?text=' + encodeURIComponent(text) + '&url=' + encodeURIComponent(DATA.shareUrl);
  $('post-fb').href = 'https://www.facebook.com/sharer/sharer.php?u=' + encodeURIComponent(DATA.shareUrl);
  const withImage = (site) => () => {
    pngBlob().then((blob) => {
      const copy = navigator.clipboard && window.ClipboardItem ? navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]) : Promise.reject();
      return copy.then(
        () => note('Image copied. Paste it into your ' + site + ' post.'),
        () => { save(blob); note('Image saved as ' + fileName + '. Attach it to your ' + site + ' post.'); },
      );
    });
  };
  $('post-x').addEventListener('click', withImage('X'));
  $('post-fb').addEventListener('click', withImage('Facebook'));

  // Where the system share sheet takes files (Safari, phones), offer it: it sends the image itself.
  pngBlob().then((blob) => {
    const file = new File([blob], fileName, { type: 'image/png' });
    const payload = { files: [file], text: text + ' ' + DATA.shareUrl };
    if (navigator.canShare && navigator.canShare(payload)) {
      const b = $('native-share');
      b.hidden = false;
      b.onclick = () => navigator.share(payload).catch(() => {});
    }
  });
  if (location.hash === '#share') $('share-dialog').showModal();
})();
</script>
</body>
</html>
`;
}
