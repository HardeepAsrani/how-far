import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { defaultConfig, isCustomWeights, loadConfig, parseWeightArgs, saveConfig } from './config.js';
import { formatKm } from './format.js';
import { HistoryError } from './history.js';
import { describeDistance } from './milestones.js';
import type { Env } from './paths.js';
import { buildReport, PERIOD_KEYS, renderPeriod, renderSummary, reportJson, type PeriodKey } from './report.js';
import { loadProgress, saveProgress, unseenItems } from './progress.js';
import { renderAchievements, renderFacts, renderNews, renderStatus } from './progress-view.js';
import { style } from './format.js';
import { pageData, renderPage } from './web.js';
import { sessionTotal } from './scan.js';
import { runRemove, runSetup } from './setup-command.js';
import { serve } from './codex-statusline.js';
import { PART_KEYS, weighted } from './tokens.js';
import { howFarFiles, update, type Files } from './update.js';
import { KM_PER_TOKEN } from './milestones.js';

export interface RunOptions {
  argv: readonly string[];
  env: Env;
  home: string;
  now: Date;
  /** IANA zone for grouping days; the system zone when omitted. */
  timeZone?: string;
  color: boolean;
  width: number;
  version: string;
  /** True when a person is at the terminal and can answer questions. */
  interactive: boolean;
  /** Whether `how-far` can be run by name (installed globally). */
  onPath: boolean;
  stdout(text: string): void;
  stderr(text: string): void;
  /** Everything piped in on stdin ('' when nothing is). */
  readStdin(): string;
  /** Opens a file:// URL in the default browser. */
  openUrl(url: string): void;
  /** Runs a shell command with `input` on stdin and returns its stdout. */
  exec(command: string, input: string): string;
  ask(question: string): Promise<string>;
  /** stdin line by line, for the long-running Codex status line provider. */
  lines(): AsyncIterable<string>;
  /** Runs how-far with `args` in the background; calls `done` when it exits. */
  background(args: readonly string[], done: () => void): void;
}

const HELP = `how-far: how far has your AI coding taken you?

Usage
  how-far                  Summary: today, this week, this month, all time
  how-far today|week|month|all
                           Details for one period, with the token breakdown
  how-far facts            Everything you have passed, with a fact for each
  how-far achievements     Earned and remaining achievements
  how-far --web            Open the full page in your browser
  how-far --share          Open the page at the shareable image
  how-far --json           Summary as JSON

Setup
  how-far setup            Show your distance in the Claude Code status line and
                           save it automatically (asks before changing anything);
                           also explains the Codex status line
  how-far setup --remove   Undo setup
  how-far sync             Update the history without showing anything
  how-far codex-statusline The Codex status line (experimental, Codex 0.177+). Turn on with:
                             codex mcp add how-far -- how-far codex-statusline
                           then in a new Codex session: /statusline → pick how-far

Settings
  how-far config           Show settings and file locations
  how-far config weights [in=N out=N cw=N cr=N]
                           Show or change how much each kind of token counts
  how-far config weights --reset

Options
  --json         Machine-readable output
  --no-color     Plain text
  -h, --help     This help
  -v, --version  Version

Reads Claude Code and Codex logs on this computer. Nothing is sent anywhere.
`;


export async function run(options: RunOptions): Promise<number> {
  const argv = [...options.argv];
  const commandIndex = argv.indexOf('--command');
  const commandOverride = commandIndex >= 0 ? argv.splice(commandIndex, 2)[1] : undefined;
  const flags = new Set(argv.filter((a) => a.startsWith('-')));
  const args = argv.filter((a) => !a.startsWith('-'));
  const command = args[0];

  if (flags.has('-h') || flags.has('--help') || command === 'help') {
    options.stdout(HELP);
    return 0;
  }
  if (flags.has('-v') || flags.has('--version')) {
    options.stdout(`${options.version}\n`);
    return 0;
  }

  const files = howFarFiles(options.env, options.home);
  switch (command) {
    case 'config':
      return runConfig(args.slice(1), flags, files, options);
    case 'statusline':
      return runStatusLine(options);
    case 'codex-statusline':
      await serve(options.lines(), options.stdout, { files, now: () => new Date(), sync: (done) => options.background(['sync', '--quiet'], done) });
      return 0;
    case 'sync':
      return runSync(flags.has('--quiet'), options);
    case 'setup':
      return setup(flags, commandOverride, files, options);
    default:
      return runView(command, flags, options);
  }
}

const VIEWS: readonly string[] = [...PERIOD_KEYS, 'facts', 'achievements'];

function runView(command: string | undefined, flags: Set<string>, options: RunOptions): number {
  if (command !== undefined && !VIEWS.includes(command)) {
    options.stderr(`Unknown command "${command}". Run how-far --help.\n`);
    return 1;
  }
  const unknownFlag = [...flags].find((f) => !['--json', '--no-color', '--web', '--share'].includes(f));
  if (unknownFlag) {
    options.stderr(`Unknown option "${unknownFlag}". Run how-far --help.\n`);
    return 1;
  }
  const result = safeUpdate(options);
  if (!result) return 1;
  const { config, history, scan, today } = result;

  if (scan.sources.claude.length === 0 && scan.sources.codex.length === 0 && history.since === null) {
    options.stderr('No Claude Code or Codex logs found on this computer yet. Use one of them, then run how-far again.\n');
    return 0;
  }
  const report = buildReport(history, today, config.weights, isCustomWeights(config.weights));
  const render = { color: options.color && !flags.has('--no-color') && !options.env.NO_COLOR, width: options.width };
  const s = style(render.color);
  const { evaluation } = result;

  if (flags.has('--web') || flags.has('--share')) {
    const file = join(howFarFiles(options.env, options.home).home, 'how-far.html');
    writeFileSync(file, renderPage(pageData(report, evaluation)), 'utf8');
    const url = `${pathToFileURL(file).href}${flags.has('--share') ? '#share' : ''}`;
    options.stdout(`Opening ${url}\n`);
    options.openUrl(url);
  } else if (flags.has('--json')) {
    options.stdout(`${reportJson(report, evaluation)}\n`);
  } else if (command === 'facts' || command === 'achievements') {
    if (!evaluation) return 1;
    options.stdout(`${command === 'facts' ? renderFacts(evaluation, report.periods.all.km, s) : renderAchievements(evaluation, s)}\n`);
  } else if (command) {
    options.stdout(`${renderPeriod(report, command as PeriodKey, render)}\n`);
  } else {
    const extra = evaluation ? [...renderNews(evaluation, s), renderStatus(evaluation, s)] : [];
    options.stdout(`${renderSummary(report, render, extra)}\n`);
    if (evaluation && evaluation.progress.unseen.length > 0) markSeen(howFarFiles(options.env, options.home).progress, evaluation.progress.unseen);
  }
  return 0;
}

/** Clears announcements once the summary has shown them, keeping anything another run added meanwhile. */
function markSeen(file: string, shown: readonly string[]): void {
  try {
    const latest = loadProgress(file);
    latest.unseen = latest.unseen.filter((item) => !shown.includes(item));
    saveProgress(file, latest);
  } catch {
    // Announcements will simply show again next time.
  }
}

function safeUpdate(options: RunOptions): ReturnType<typeof update> | null {
  try {
    const result = update(options);
    for (const warning of result.warnings) options.stderr(`Warning: ${warning}\n`);
    return result;
  } catch (error) {
    if (error instanceof HistoryError) {
      options.stderr(`${error.message}\n`);
      return null;
    }
    throw error;
  }
}

/** Updates the history, for hooks. `--quiet` prints nothing at all. */
function runSync(quiet: boolean, options: RunOptions): number {
  const io = quiet ? { ...options, stdout: () => {}, stderr: () => {} } : options;
  const result = safeUpdate(io);
  if (!result) return quiet ? 0 : 1;
  if (!quiet) {
    const report = buildReport(result.history, result.today, result.config.weights, false);
    options.stdout(`All time ${formatKm(report.periods.all.km)}\n`);
  }
  return 0;
}

/**
 * Claude Code runs this after each update and passes session details as JSON on
 * stdin. Prints one line: this session's distance and the all-time distance.
 * Never fails loudly, so a problem here can't break the user's status line.
 */
function runStatusLine(options: RunOptions): number {
  const input = options.readStdin();
  let sessionId: string | null = null;
  try {
    const parsed = JSON.parse(input) as { session_id?: unknown };
    if (typeof parsed.session_id === 'string') sessionId = parsed.session_id;
  } catch {
    // No or invalid session details: show all time only.
  }

  const lines: string[] = [];
  const { config } = loadConfig(howFarFiles(options.env, options.home).config);
  const wrapped = config.wrappedStatusLine?.command;
  if (typeof wrapped === 'string') {
    try {
      const out = options.exec(wrapped, input).replace(/\s+$/, '');
      if (out) lines.push(out);
    } catch {
      // The other status line failed; still show ours.
    }
  }

  try {
    const { history, scan, today, evaluation } = update(options);
    const report = buildReport(history, today, config.weights, false);
    const all = report.periods.all.km;
    const parts = ['🚀'];
    if (sessionId) parts.push(`This session ${formatKm(weighted(sessionTotal(scan.events, sessionId), config.weights) * KM_PER_TOKEN)} ·`);
    const fresh = evaluation ? unseenItems(evaluation.progress).milestones.at(-1) : undefined;
    parts.push(`All time ${formatKm(all)} · ${fresh ? `✨ just passed ${fresh.name}` : describeDistance(all)}`);
    lines.push(parts.join(' '));
  } catch {
    lines.push('🚀 how-far: run `how-far` in a terminal to see what went wrong');
  }
  options.stdout(`${lines.join('\n')}\n`);
  return 0;
}

async function setup(flags: Set<string>, commandOverride: string | undefined, files: Files, options: RunOptions): Promise<number> {
  const command = commandOverride ?? (options.onPath ? 'how-far' : null);
  const io = {
    env: options.env,
    home: options.home,
    now: options.now,
    files,
    command: command ?? 'how-far',
    yes: flags.has('--yes') || flags.has('-y'),
    interactive: options.interactive,
    ask: options.ask,
    stdout: options.stdout,
    stderr: options.stderr,
  };
  if (flags.has('--remove')) return runRemove(io);
  if (!command) {
    options.stderr(
      'The status line and hooks run how-far often, so it needs to be installed rather than run through npx:\n\n' +
        '  npm install -g @hardeepasrani/how-far\n  how-far setup\n',
    );
    return 1;
  }
  return runSetup(io);
}

function runConfig(args: readonly string[], flags: Set<string>, files: Files, options: RunOptions): number {
  const [sub, ...rest] = args;
  const { config, warnings } = loadConfig(files.config);
  for (const warning of warnings) options.stderr(`Warning: ${warning}\n`);
  const showWeights = (): void => {
    const w = config.weights;
    options.stdout(`Weights${isCustomWeights(w) ? ' (custom)' : ' (default)'}: ${PART_KEYS.map((k) => `${k}=${w[k]}`).join(' ')}\n`);
  };

  if (sub === undefined) {
    showWeights();
    options.stdout(`Config:  ${files.config}\nHistory: ${files.history}\nCache:   ${files.cache}\n`);
    return 0;
  }
  if (sub !== 'weights') {
    options.stderr(`Unknown setting "${sub}". Run how-far --help.\n`);
    return 1;
  }
  if (flags.has('--reset')) {
    config.weights = defaultConfig().weights;
  } else if (rest.length > 0) {
    const parsed = parseWeightArgs(rest);
    if ('error' in parsed) {
      options.stderr(`${parsed.error}\n`);
      return 1;
    }
    config.weights = { ...config.weights, ...parsed.weights };
  } else {
    showWeights();
    return 0;
  }
  saveConfig(files.config, config);
  showWeights();
  return 0;
}
