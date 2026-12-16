# how-far

How far has your AI coding taken you? `how-far` turns your Claude Code and Codex token usage into distance travelled from Earth: past the Moon, Mars, Jupiter and beyond.

Everything runs on your computer. Nothing is sent anywhere.

**[Website and live demo](https://hardeepasrani.github.io/how-far/)**

```
$ npx how-far

  🚀 HOW FAR · 16 Dec 2026

  Today           848k km   ▸ 2.2× the distance to the Moon
  This week        45M km   ▸ past Venus at its closest
  This month      171M km   ▸ past the Sun's distance (1 AU)
  All time        410M km   ▸ past Mars at its farthest
               since 15 Apr 2026

  Mars at its farthest ━━━●──────────────────────────────── Jupiter
  Next: Jupiter · 177M km to go
```

Requires Node.js 22.15 or newer.

## Commands

| Command | What it shows |
|---|---|
| `how-far` | Today, this week, this month and all time |
| `how-far today` / `week` / `month` / `all` | One period, with the token breakdown |
| `how-far facts` | Every milestone you have passed, with a sourced fact for each |
| `how-far achievements` | Earned and remaining achievements, with progress |
| `how-far --web` | Opens the full page in your browser (a local file; no network) |
| `how-far --share` | Opens the page at the shareable image, with a "Save image" button |
| `how-far --json` | The summary as JSON |
| `how-far setup` | Adds the status line and hooks (see below) |
| `how-far setup --remove` | Undoes setup |
| `how-far sync` | Updates the history without showing anything else |
| `how-far codex-statusline` | The Codex status line provider (experimental; see below) |
| `how-far config` | Settings and file locations |

## Status line and automatic saving

```
npm install -g how-far
how-far setup
```

`setup` shows every change and asks before making it:

- **Claude Code status line:** `🚀 This session 636k km · All time 410M km · past Mars at its farthest`. If you already have a status line, you can keep it and show how-far below it (the default), replace it, or skip.
- **Claude Code `SessionEnd` hook** and **Codex `Stop` hook:** run `how-far sync --quiet` so your history keeps up even when you don't look at it.
- **Codex status line:** Codex doesn't run a command for its status line, so setup prints the steps for its experimental custom status line instead (see below).

Each changed file (`~/.claude/settings.json`, `~/.codex/hooks.json`) is backed up first as `<file>.how-far-backup-<time>`. `how-far setup --remove` removes everything setup added and puts back a status line it was combined with.

The status line runs often, so how-far must be installed (`npm install -g`) rather than run through `npx`. With its cache it takes about 0.15 s.

### Codex status line (experimental)

Codex 0.177 and later can show a custom status line from a small provider that runs alongside it. how-far includes one:

```
codex mcp add how-far -- how-far codex-statusline
```

Then start a new Codex session, open `/statusline`, choose **Choose a status line provider** and pick **how-far**. If how-far isn't in the list, turn on **Custom status line** in `/experimental` first; some Codex versions need it.

The footer shows `🚀 This thread 145k km · All time 409M km · past Mars at its farthest`. It updates as you work; the all-time figure refreshes about once a minute.

This feature is new and experimental in Codex, so it may change. Remove it with `codex mcp remove how-far`.

## How distance is calculated

1 weighted token = 1 km. Each kind of token counts differently, roughly in line with what it costs to process:

| Token | Weight |
|---|---|
| Output (including thinking/reasoning) | 1 |
| Fresh input | 0.25 |
| Cache write | 0.25 |
| Cache read | 0.025 |

Cache reads make up most raw tokens in agentic coding, so counting them fully would make the numbers meaningless.

You can change the weights; distance for all of your history is recalculated:

```
how-far config weights out=1 in=0.5 cw=0.25 cr=0.05
how-far config weights --reset
```

## Privacy: what is read and what is kept

`how-far` reads the logs Claude Code and Codex already write on your computer:

- Claude Code: `~/.claude/projects` (or `CLAUDE_CONFIG_DIR`)
- Codex: `~/.codex/sessions` and `~/.codex/archived_sessions` (or `CODEX_HOME`), including the `.jsonl.zst` files Codex compresses

From each log line it takes only token counts, a timestamp, a session id and a message id (to avoid counting the same message twice). Prompts, responses, code, file paths and project names are never kept.

It stores one file, `~/.how-far/history.json`, holding only dates and numbers:

```json
{
  "version": 1,
  "since": "2026-04-15",
  "archived": { "parts": { "in": 0, "out": 0, "cw": 0, "cr": 0 }, "through": "2026-09-17" },
  "days": { "2026-12-16": { "in": 196, "out": 95330, "cw": 130475, "cr": 25611355 } }
}
```

`~/.how-far/progress.json` holds only dates and ids: the days you used Claude Code or Codex (for streaks), when each milestone and achievement was reached, and which you have not been shown yet. `--web` writes `~/.how-far/how-far.html`, which makes no network requests (it sets a Content Security Policy that forbids them).

It also keeps `~/.how-far/cache.json`, so later runs only read new log lines. It holds per-message token counts, times, session ids and message ids, with log files identified by a hash of their path: no prompts, responses, code, paths or project names. Delete it any time; the next run rebuilds it.

Set `HOW_FAR_HOME` to keep these files somewhere else.

### Why a history file?

Claude Code deletes session logs after 30 days by default (the `cleanupPeriodDays` setting), and Codex removes old sessions too. `how-far` records daily totals each time it runs so your all-time distance keeps growing after the logs are gone. If you don't run it for more than 30 days, usage in that gap can be lost.

## Milestones and facts

26 milestones from the Kármán line (100 km) to Proxima Centauri, plus four out-of-reach horizons (Sirius, the centre of the Milky Way, Andromeda, the edge of the observable universe) shown with how long they would take at your pace. Distances are "distance travelled" equivalents: planets use their closest distance to Earth. Every fact links to its source, mostly NASA.

## Achievements

15 achievements: passing the Moon, Mars, the asteroid belt, Jupiter, Saturn, Neptune and the heliopause; the Moon's distance in one day or one session; Venus's distance in one day; using Claude Code and Codex on the same day; 7-, 30- and 100-day streaks; and your first run. They are permanent.

## Development

```
npm install
npm test
```

Tests use small fixture logs written to a temporary folder; they never read your real logs.

### Website

The site in `docs/` is served by GitHub Pages. `docs/index.html` is written by hand; `npm run site` rebuilds the demo page (`docs/demo.html`) from sample data. Set `CHROME` to a Chrome binary to also redraw the link preview image (`docs/og.png`).

## Credits

Thanks to [ccusage](https://github.com/ccusage/ccusage) (MIT), which showed where Claude Code and Codex keep their logs and how to read them, and whose totals helped check how-far's.

## Licence

MIT
