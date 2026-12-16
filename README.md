<p align="center">
  <a href="https://hardeepasrani.github.io/how-far/"><img src="https://raw.githubusercontent.com/HardeepAsrani/how-far/main/docs/og.png" alt="how-far: How far has your AI coding taken you?" width="100%"></a>
</p>

<p align="center">
  <a href="https://www.npmjs.com/package/@hardeepasrani/how-far"><img src="https://img.shields.io/npm/v/@hardeepasrani/how-far?color=ff5a36&label=npm" alt="npm version"></a>
  <a href="https://github.com/HardeepAsrani/how-far/actions/workflows/test.yml"><img src="https://github.com/HardeepAsrani/how-far/actions/workflows/test.yml/badge.svg" alt="Tests"></a>
  <img src="https://img.shields.io/badge/dependencies-0-8fd3ff" alt="No dependencies">
  <img src="https://img.shields.io/badge/node-%E2%89%A522.15-8fd3ff" alt="Node 22.15 or newer">
  <a href="LICENSE"><img src="https://img.shields.io/badge/licence-MIT-8fd3ff" alt="MIT licence"></a>
</p>

<p align="center">
  <b><a href="https://hardeepasrani.github.io/how-far/">Website</a></b> ·
  <b><a href="https://hardeepasrani.github.io/how-far/demo.html">Live demo</a></b> ·
  <b><a href="#get-started">Get started</a></b>
</p>

---

You've spent millions of tokens with Claude Code and Codex. **How far is that?**

`how-far` turns every token into distance travelled from Earth. Your first session gets you past the International Space Station. A busy week reaches Venus. Keep going and you'll pass Mars, the Sun, Jupiter's storms and Saturn's rings, out to the edge of the solar system and the nearest star.

Every stop comes with a real, sourced fact. You earn achievements and streaks along the way. And it all runs on your computer: no account, no server, nothing uploaded.

```
$ npx @hardeepasrani/how-far

  🚀 HOW FAR · 16 Dec 2026

  Today           2.7M km   ▸ 7.2× the distance to the Moon
  This week        47M km   ▸ past Venus at its closest
  This month      173M km   ▸ past the Sun's distance (1 AU)
  All time        412M km   ▸ past Mars at its farthest
               since 15 Apr 2026

  Mars at its farthest ━━━●──────────────────────────────── Jupiter
  Next: Jupiter · 175M km to go

  🔥 3-day streak · 🏆 8 of 15 achievements
```

## Your journey, as a map

`how-far --web` opens your journey as a solar system you can explore. Drag to travel, scroll to zoom, click a planet to read its story. Only the places you've reached, and the next one, are shown. The rest of the trip stays a surprise.

<p align="center">
  <img src="https://raw.githubusercontent.com/HardeepAsrani/how-far/main/docs/images/map.png" alt="The how-far map: Earth, the Moon, the planets and your rocket on the way to Uranus" width="100%">
</p>

<table>
  <tr>
    <td width="50%"><img src="https://raw.githubusercontent.com/HardeepAsrani/how-far/main/docs/images/logbook.png" alt="Logbook: every stop you have passed, with the date"></td>
    <td width="50%"><img src="https://raw.githubusercontent.com/HardeepAsrani/how-far/main/docs/images/achievements.png" alt="Achievements: medals for distances, big days and streaks"></td>
  </tr>
  <tr>
    <td align="center"><b>Logbook</b>: every stop and when you reached it</td>
    <td align="center"><b>Achievements</b>: 15 medals, all permanent</td>
  </tr>
</table>

<img align="right" src="https://raw.githubusercontent.com/HardeepAsrani/how-far/main/docs/images/phone.png" alt="how-far on a phone-sized screen" width="260">

- **Today, week, month or all time:** move your rocket to see how far each would take you.
- **Share your trip:** one click makes an image of your journey. Post it to X or Facebook, use your system share sheet, or save it.
- **Works at any size,** from a wide monitor to a phone.
- **Private by design:** the page is a single local file that can't make network requests.

Screenshots use sample data. [Try the live demo](https://hardeepasrani.github.io/how-far/demo.html).

<br clear="right">

## Always on: in your status line

See your distance grow while you work.

**Claude Code**

```
🚀 This session 636k km · All time 412M km · past Mars at its farthest
```

**Codex** (experimental, Codex 0.177+)

```
🚀 This thread 145k km · All time 412M km · past Mars at its farthest
```

When you pass somewhere new, the status line says so: `✨ just passed Jupiter`.

## Get started

Requires Node.js 22.15 or newer.

**Just look:**

```
npx @hardeepasrani/how-far
```

**Install it, with the status line and automatic saving:**

```
npm install -g @hardeepasrani/how-far
how-far setup
```

`setup` shows every change and asks before making it:

- **Claude Code status line.** If you already have one, you can keep it and show how-far on the line below (the default), replace it, or skip.
- **Claude Code `SessionEnd` hook** and **Codex `Stop` hook:** they run `how-far sync --quiet`, so your history keeps up even when you don't look at it.
- **The Codex status line:** setup prints the two steps below.

Each changed file (`~/.claude/settings.json`, `~/.codex/hooks.json`) is backed up first as `<file>.how-far-backup-<time>`. `how-far setup --remove` removes everything setup added, and puts back a status line it was combined with.

The status line runs often, so how-far needs to be installed rather than run through `npx`. With its cache, it takes about 0.15 s.

### Codex status line

Codex doesn't run a command for its status line. Instead, Codex 0.177 and later can show one from a small provider running alongside it, and how-far includes one:

1. `codex mcp add how-far -- how-far codex-statusline`
2. Start a new Codex session, open `/statusline`, choose **Choose a status line provider** and pick **how-far**.

If how-far isn't in the list, turn on **Custom status line** in `/experimental` first; some Codex versions need it. The thread figure updates as you work, and the all-time figure refreshes about once a minute. This Codex feature is new and may change. Remove it with `codex mcp remove how-far`.

## Commands

| Command | What it shows |
|---|---|
| `how-far` | Today, this week, this month and all time, plus anything new |
| `how-far today` / `week` / `month` / `all` | One period, with the token breakdown |
| `how-far facts` | Every place you've passed, with its fact and the date you got there |
| `how-far achievements` | Medals earned and still to get, with your progress |
| `how-far --web` | The map, in your browser |
| `how-far --share` | The map, opened at the share image |
| `how-far --json` | The summary as JSON, for scripts |
| `how-far setup` | Adds the status line and hooks |
| `how-far setup --remove` | Undoes setup |
| `how-far sync` | Updates the history without showing anything |
| `how-far codex-statusline` | The Codex status line provider |
| `how-far config` | Settings and file locations |

## The journey

**26 stops** from the edge of space to Proxima Centauri, then four far horizons: Sirius, the centre of the Milky Way, Andromeda and the edge of the observable universe. Each far horizon shows how long it would take at your current pace. (Andromeda: a few billion years. Keep going.)

Every stop has a fact checked against its source, mostly NASA. We won't list the stops here. Finding them is half the fun.

A few details for the curious:

- **Distances are "distance travelled" equivalents,** not a real flight path. Planets use their closest distance to Earth, so the order is Venus, Mars, then Mercury. Mars appears a second time at its farthest.
- **Pluto** uses its average distance from the Sun, which keeps it after Neptune.
- **The map uses the cube root of each distance.** True scale would hide the Moon inside Earth; a log scale would make the Moon look as far as Neptune. The cube root keeps the Moon close and the outer planets properly far, while the solar system still fits on one screen. Planet sizes are enlarged.

## Achievements

15 medals: passing the Moon, Mars, the asteroid belt, Jupiter, Saturn, Neptune and the heliopause; the Moon's distance in one day or in one session; Venus's distance in one day; using Claude Code and Codex on the same day; 7-, 30- and 100-day streaks; and your first run. Once earned, they're yours for good.

## How distance is calculated

**1 weighted token = 1 km.** Each kind of token counts differently, roughly in line with what it costs to process:

| Token | Weight |
|---|---|
| Output (including thinking and reasoning) | 1 |
| Fresh input | 0.25 |
| Cache write | 0.25 |
| Cache read | 0.025 |

Cache reads make up most raw tokens in agentic coding, so counting them in full would make the numbers meaningless.

Prefer different weights? Your whole history is recalculated. Places you've already unlocked stay unlocked.

```
how-far config weights out=1 in=0.5 cw=0.25 cr=0.05
how-far config weights --reset
```

## Privacy: what's read and what's kept

`how-far` reads the logs Claude Code and Codex already write on your computer:

- **Claude Code:** `~/.claude/projects` (or `CLAUDE_CONFIG_DIR`)
- **Codex:** `~/.codex/sessions` and `~/.codex/archived_sessions` (or `CODEX_HOME`), including the `.jsonl.zst` files Codex compresses

From each log line it takes only token counts, a timestamp, a session id and a message id (so the same message is never counted twice). Prompts, responses, code, file paths and project names are never kept.

What it stores, all in `~/.how-far` (or `HOW_FAR_HOME`):

| File | What's in it |
|---|---|
| `history.json` | Token counts per day, and an archived total. Dates and numbers only. |
| `progress.json` | Dates and ids: active days for streaks, when each milestone and achievement was reached, and what you haven't been shown yet |
| `cache.json` | Per-message token counts, times and ids, so later runs only read new log lines. Log files are identified by a hash of their path. Delete it any time. |
| `how-far.html` | The map page. It sets a Content Security Policy that forbids network requests. |
| `config.json` | Your token weights and what setup changed |

`history.json` looks like this:

```json
{
  "version": 1,
  "since": "2026-04-15",
  "archived": { "parts": { "in": 0, "out": 0, "cw": 0, "cr": 0 }, "through": "2026-09-17" },
  "days": { "2026-12-16": { "in": 196, "out": 95330, "cw": 130475, "cr": 25611355 } }
}
```

### Why keep a history?

Claude Code deletes session logs after 30 days by default (the `cleanupPeriodDays` setting), and Codex removes old sessions too. `how-far` records daily totals each time it runs, so your all-time distance keeps growing after the logs are gone. With the hooks from `setup`, that happens automatically. Without them, run `how-far` at least once a month.

## Under the hood

- **TypeScript on Node.js, with zero runtime dependencies.** It reads Codex's compressed logs with Node's built-in zstd support, which is why it needs Node 22.15.
- **Fast:** an incremental cache reads only what's new in each log, so the status line takes about 0.15 s.
- **Careful counting:** Claude Code messages are de-duplicated by message and request id. Codex usage comes from per-response records where they exist, and from running totals otherwise, without double-counting forked sessions. All-time totals match [ccusage](https://github.com/ccusage/ccusage) to within 0.1%.
- **Safe with your settings:** setup backs files up, refuses to overwrite a file that changed while it was asking, and never touches a settings file it can't parse.
- **Tested** on macOS, Linux and Windows, with Node 22.15 and 24: 119 tests using small fixture logs in temporary folders. They never read your real logs.

## Development

```
npm install
npm test
```

The website in `docs/` is served by GitHub Pages. `docs/index.html` is written by hand, and `npm run site` rebuilds the demo page (`docs/demo.html`) from sample data. Set `CHROME` to a Chrome binary to also redraw the link preview image (`docs/og.png`).

## Credits

Thanks to [ccusage](https://github.com/ccusage/ccusage) (MIT), which showed where Claude Code and Codex keep their logs and how to read them, and whose totals helped check how-far's.

## Licence

MIT © [Hardeep Asrani](https://hardeepasrani.com) · [GitHub](https://github.com/HardeepAsrani) · [@HardeepAsrani on X](https://x.com/HardeepAsrani)
