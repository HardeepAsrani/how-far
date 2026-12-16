import { existsSync } from 'node:fs';
import { dirname } from 'node:path';
import { loadConfig, saveConfig, type Config } from './config.js';
import { claudeSettingsFile, codexHooksFile, type Env } from './paths.js';
import {
  addHook,
  currentText,
  hasHook,
  readJsonFile,
  removeHooks,
  removeStatusLine,
  setStatusLine,
  statusLineState,
  writeJsonFile,
} from './setup.js';
import type { Files } from './update.js';

export interface SetupIo {
  env: Env;
  home: string;
  now: Date;
  files: Files;
  /** The command that runs how-far, e.g. `how-far`. */
  command: string;
  yes: boolean;
  interactive: boolean;
  ask(question: string): Promise<string>;
  stdout(text: string): void;
  stderr(text: string): void;
}

interface Pending {
  file: string;
  data: Record<string, unknown>;
  /** The file as it was read, to refuse writing if it changed while setup waited. */
  original: string | null;
  changes: string[];
}

const CODEX_HOOK_TIMEOUT = 30;

/**
 * Adds the Claude Code status line, a Claude Code SessionEnd hook and a Codex
 * Stop hook. Shows every change and asks before writing; backs up each file it
 * changes. An existing status line is never replaced without asking.
 */
export async function runSetup(io: SetupIo): Promise<number> {
  const { config, warnings } = loadConfig(io.files.config);
  for (const warning of warnings) io.stderr(`Warning: ${warning}\n`);
  if (!io.yes && !io.interactive) {
    io.stderr('how-far setup changes your Claude Code and Codex settings. Run it in a terminal, or pass --yes to accept the defaults.\n');
    return 1;
  }

  const statusCommand = `${io.command} statusline`;
  const syncCommand = `${io.command} sync --quiet`;
  const pending: Pending[] = [];
  let wrapped: Record<string, unknown> | undefined;
  let statusLineChanged = false;

  const claudeFile = claudeSettingsFile(io.env, io.home);
  if (existsSync(dirname(claudeFile))) {
    const read = readJsonFile(claudeFile);
    if (!read.ok) {
      io.stderr(`Skipping Claude Code: ${read.error}\n`);
    } else {
      const changes: string[] = [];
      const state = statusLineState(read.data, config.installed);
      if (state.kind === 'none') {
        setStatusLine(read.data, statusCommand);
        statusLineChanged = true;
        changes.push('Add the how-far status line');
      } else if (state.kind === 'other') {
        const choice = await chooseStatusLine(io, state.command);
        if (choice !== 'skip') statusLineChanged = true;
        if (choice === 'combine') {
          wrapped = state.value;
          setStatusLine(read.data, statusCommand);
          changes.push(`Show how-far below your current status line (${state.command})`);
        } else if (choice === 'replace') {
          setStatusLine(read.data, statusCommand);
          changes.push(`Replace your status line (${state.command}) with how-far`);
        }
      }
      if (!hasHook(read.data, 'SessionEnd', config.installed)) {
        addHook(read.data, 'SessionEnd', syncCommand);
        changes.push('Save your distance when a session ends (SessionEnd hook)');
      }
      if (changes.length > 0) pending.push({ file: claudeFile, data: read.data, original: read.text, changes });
    }
  }

  const codexFile = codexHooksFile(io.env, io.home);
  if (existsSync(dirname(codexFile))) {
    const read = readJsonFile(codexFile);
    if (!read.ok) {
      io.stderr(`Skipping Codex: ${read.error}\n`);
    } else if (!hasHook(read.data, 'Stop', config.installed)) {
      addHook(read.data, 'Stop', syncCommand, CODEX_HOOK_TIMEOUT);
      pending.push({ file: codexFile, data: read.data, original: read.text, changes: ['Save your distance after each Codex turn (Stop hook)'] });
    }
  }

  if (pending.length === 0) {
    io.stdout('Nothing to change: how-far is already set up (or Claude Code and Codex were not found).\n');
    io.stdout(codexStatusLineTip(io.command));
    return 0;
  }

  io.stdout('how-far setup will make these changes:\n\n');
  for (const p of pending) {
    io.stdout(`  ${p.file}\n`);
    for (const change of p.changes) io.stdout(`    • ${change}\n`);
  }
  io.stdout('\nEach file is backed up first. Undo any time with: how-far setup --remove\n\n');
  if (!io.yes && !isYes(await io.ask('Apply these changes? [Y/n] '), true)) {
    io.stdout('No changes made.\n');
    return 0;
  }

  if (!unchangedSinceRead(pending, io)) return 1;
  const stamp = io.now.toISOString().replace(/[:.]/g, '-');
  for (const p of pending) {
    const backup = writeJsonFile(p.file, p.data, stamp);
    io.stdout(`Updated ${p.file}${backup ? ` (backup: ${backup})` : ''}\n`);
  }
  const next: Config = { ...config, installed: [...new Set([...(config.installed ?? []), statusCommand, syncCommand])] };
  // A new status line choice replaces any earlier combination: only "combine" keeps one.
  if (statusLineChanged) {
    if (wrapped) next.wrappedStatusLine = wrapped;
    else delete next.wrappedStatusLine;
  }
  saveConfig(io.files.config, next);
  io.stdout('\nDone. Your distance now appears in the Claude Code status line and updates as you work.\n');
  io.stdout(codexStatusLineTip(io.command));
  return 0;
}

/**
 * Codex has no command status line; its experimental custom status line is switched on inside
 * Codex, so setup explains the steps rather than making them.
 */
export function codexStatusLineTip(command: string): string {
  return [
    '',
    'Want it in Codex too? Codex 0.177+ has an experimental custom status line:',
    `  1. codex mcp add how-far -- ${command} codex-statusline`,
    '  2. Start a new Codex session, open /statusline, choose "Choose a status line provider" and pick how-far',
    '  (If how-far is not listed, turn on "Custom status line" in /experimental first.)',
    '',
  ].join('\n');
}

/** Removes everything setup added and puts back a status line it was combined with. */
export async function runRemove(io: SetupIo): Promise<number> {
  const { config } = loadConfig(io.files.config);
  const pending: Pending[] = [];

  const claudeFile = claudeSettingsFile(io.env, io.home);
  const claude = readJsonFile(claudeFile);
  let incomplete = !claude.ok;
  if (!claude.ok) io.stderr(`Skipping Claude Code: ${claude.error}\n`);
  else if (claude.exists) {
    const changes: string[] = [];
    if (removeStatusLine(claude.data, config)) {
      changes.push(config.wrappedStatusLine ? 'Restore your previous status line' : 'Remove the how-far status line');
    }
    const hooks = removeHooks(claude.data, config.installed);
    if (hooks > 0) changes.push(`Remove ${hooks} how-far hook${hooks === 1 ? '' : 's'}`);
    if (changes.length > 0) pending.push({ file: claudeFile, data: claude.data, original: claude.text, changes });
  }

  const codexFile = codexHooksFile(io.env, io.home);
  const codex = readJsonFile(codexFile);
  if (!codex.ok) incomplete = true;
  if (!codex.ok) io.stderr(`Skipping Codex: ${codex.error}\n`);
  else if (codex.exists) {
    const hooks = removeHooks(codex.data, config.installed);
    if (hooks > 0) pending.push({ file: codexFile, data: codex.data, original: codex.text, changes: [`Remove ${hooks} how-far hook${hooks === 1 ? '' : 's'}`] });
  }

  if (pending.length === 0) {
    io.stdout('Nothing to remove.\n');
  } else if (!unchangedSinceRead(pending, io)) {
    return 1;
  } else {
    for (const p of pending) {
      const backup = writeJsonFile(p.file, p.data, io.now.toISOString().replace(/[:.]/g, '-'));
      io.stdout(`Updated ${p.file}: ${p.changes.join('; ')}${backup ? ` (backup: ${backup})` : ''}\n`);
    }
  }
  // Keep what is needed to finish removal later if a settings file could not be read.
  if (incomplete) {
    io.stderr('Some settings could not be changed. Fix the file above and run how-far setup --remove again.\n');
    return 1;
  }
  if (config.installed || config.wrappedStatusLine) {
    const { installed: _installed, wrappedStatusLine: _wrapped, ...rest } = config;
    saveConfig(io.files.config, rest);
  }
  io.stdout(`Your history in ${io.files.home} was kept. Delete that folder to remove it too.\n`);
  return 0;
}

/** False (with a message) if any file changed after setup read it, e.g. while it waited for an answer. */
function unchangedSinceRead(pending: readonly Pending[], io: SetupIo): boolean {
  const changed = pending.filter((p) => currentText(p.file) !== p.original).map((p) => p.file);
  if (changed.length === 0) return true;
  io.stderr(`${changed.join(', ')} changed while setup was running, so nothing was written. Run it again.\n`);
  return false;
}

async function chooseStatusLine(io: SetupIo, current: string): Promise<'combine' | 'replace' | 'skip'> {
  if (io.yes) return 'combine';
  io.stdout(`You already have a Claude Code status line:\n  ${current}\n\n`);
  io.stdout('  [c] Combine: keep it and show how-far on a line below (recommended)\n');
  io.stdout('  [r] Replace it with how-far\n');
  io.stdout('  [s] Skip: leave your status line alone\n\n');
  const answer = (await io.ask('Choose [C/r/s] ')).trim().toLowerCase();
  if (answer.startsWith('r')) return 'replace';
  if (answer.startsWith('s')) return 'skip';
  return 'combine';
}

function isYes(answer: string, fallback: boolean): boolean {
  const a = answer.trim().toLowerCase();
  if (a === '') return fallback;
  return a === 'y' || a === 'yes';
}
