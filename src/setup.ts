import { copyFileSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Config } from './config.js';

type Json = Record<string, unknown>;

interface HookItem {
  type?: unknown;
  command?: unknown;
  [key: string]: unknown;
}

interface HookGroup {
  matcher?: unknown;
  hooks?: unknown;
  [key: string]: unknown;
}

/** Recognises how-far commands even if installed by another version or path. */
const OUR_COMMAND = /(^|[\s/\\"'])how-far(\.js|\.cmd)?["']?\s+(statusline|sync)\b/;

export function isOurCommand(command: unknown, installed: readonly string[] = []): boolean {
  return typeof command === 'string' && (installed.includes(command) || OUR_COMMAND.test(command));
}

// ── JSON settings files ──────────────────────────────────────────────────────

export type JsonFile = { ok: true; exists: boolean; data: Json; text: string | null } | { ok: false; error: string };

/** Reads a settings file. A missing file is an empty object; a damaged one is an error and is never written. */
export function readJsonFile(file: string): JsonFile {
  if (!existsSync(file)) return { ok: true, exists: false, data: {}, text: null };
  try {
    const text = readFileSync(file, 'utf8');
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return { ok: false, error: `${file} does not contain a JSON object.` };
    return { ok: true, exists: true, data: parsed as Json, text };
  } catch {
    return { ok: false, error: `${file} is not valid JSON, so it was left unchanged.` };
  }
}

/** The file's current text, or null if it does not exist; compared before writing to detect changes made meanwhile. */
export function currentText(file: string): string | null {
  try {
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  } catch {
    return null;
  }
}

/** Writes a settings file, first copying the original to `<file>.how-far-backup-<stamp>`. Returns the backup path. */
export function writeJsonFile(file: string, data: Json, stamp: string): string | null {
  mkdirSync(dirname(file), { recursive: true });
  let backup: string | null = null;
  if (existsSync(file)) {
    backup = `${file}.how-far-backup-${stamp}`;
    copyFileSync(file, backup);
  }
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
  return backup;
}

// ── Hooks (same layout in Claude Code settings.json and Codex hooks.json) ────

function hookGroups(settings: Json, event: string): HookGroup[] {
  const hooks = settings.hooks;
  if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks)) return [];
  const groups = (hooks as Json)[event];
  return Array.isArray(groups) ? (groups as HookGroup[]) : [];
}

export function hasHook(settings: Json, event: string, installed: readonly string[] = []): boolean {
  return hookGroups(settings, event).some(
    (group) => Array.isArray(group.hooks) && (group.hooks as HookItem[]).some((item) => isOurCommand(item.command, installed)),
  );
}

/** Adds a command hook for `event` in its own group, leaving existing hooks untouched. */
export function addHook(settings: Json, event: string, command: string, timeout?: number): void {
  const hooks = settings.hooks && typeof settings.hooks === 'object' && !Array.isArray(settings.hooks) ? (settings.hooks as Json) : {};
  const groups = Array.isArray(hooks[event]) ? (hooks[event] as HookGroup[]) : [];
  const item: HookItem = { type: 'command', command, ...(timeout ? { timeout } : {}) };
  hooks[event] = [...groups, { hooks: [item] }];
  settings.hooks = hooks;
}

/** Removes every how-far hook, and any group or event left empty by that. Returns how many were removed. */
export function removeHooks(settings: Json, installed: readonly string[] = []): number {
  const hooks = settings.hooks;
  if (!hooks || typeof hooks !== 'object' || Array.isArray(hooks)) return 0;
  let removed = 0;
  for (const [event, groups] of Object.entries(hooks as Json)) {
    if (!Array.isArray(groups)) continue;
    const kept: HookGroup[] = [];
    for (const group of groups as HookGroup[]) {
      if (!Array.isArray(group.hooks)) {
        kept.push(group);
        continue;
      }
      const items = (group.hooks as HookItem[]).filter((item) => !isOurCommand(item.command, installed));
      removed += group.hooks.length - items.length;
      if (items.length > 0) kept.push({ ...group, hooks: items });
    }
    if (kept.length > 0) (hooks as Json)[event] = kept;
    else delete (hooks as Json)[event];
  }
  if (Object.keys(hooks as Json).length === 0) delete settings.hooks;
  return removed;
}

// ── Claude Code status line ──────────────────────────────────────────────────

export type StatusLineState = { kind: 'none' } | { kind: 'ours' } | { kind: 'other'; command: string; value: Json };

export function statusLineState(settings: Json, installed: readonly string[] = []): StatusLineState {
  const value = settings.statusLine;
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { kind: 'none' };
  const command = (value as Json).command;
  if (isOurCommand(command, installed)) return { kind: 'ours' };
  return { kind: 'other', command: typeof command === 'string' ? command : JSON.stringify(value), value: value as Json };
}

export function setStatusLine(settings: Json, command: string): void {
  const previous = settings.statusLine && typeof settings.statusLine === 'object' ? (settings.statusLine as Json) : {};
  settings.statusLine = { type: 'command', command, ...(typeof previous.padding === 'number' ? { padding: previous.padding } : {}) };
}

/** Removes our status line, putting back the one it was combined with, if any. */
export function removeStatusLine(settings: Json, config: Config): boolean {
  if (statusLineState(settings, config.installed).kind !== 'ours') return false;
  if (config.wrappedStatusLine) settings.statusLine = config.wrappedStatusLine;
  else delete settings.statusLine;
  return true;
}
