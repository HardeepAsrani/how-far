import { existsSync } from 'node:fs';
import { join } from 'node:path';

export type Env = Record<string, string | undefined>;

/**
 * Claude Code project log folders. `CLAUDE_CONFIG_DIR` (comma-separated) replaces
 * the defaults; otherwise both the XDG and the classic location are checked.
 */
export function claudeProjectDirs(env: Env, home: string): string[] {
  const configured = env.CLAUDE_CONFIG_DIR?.split(',').map((d) => d.trim()).filter(Boolean);
  const roots = configured && configured.length > 0 ? configured : [join(home, '.config', 'claude'), join(home, '.claude')];
  return unique(roots.map((root) => join(root, 'projects'))).filter((d) => existsSync(d));
}

/** Codex session log folders, including sessions the user archived. */
export function codexSessionDirs(env: Env, home: string): string[] {
  const root = env.CODEX_HOME?.trim() || join(home, '.codex');
  return [join(root, 'sessions'), join(root, 'archived_sessions')].filter((d) => existsSync(d));
}

/** Claude Code's settings file: in the first `CLAUDE_CONFIG_DIR` folder, or `~/.claude`. */
export function claudeSettingsFile(env: Env, home: string): string {
  const first = env.CLAUDE_CONFIG_DIR?.split(',').map((d) => d.trim()).find(Boolean);
  return join(first || join(home, '.claude'), 'settings.json');
}

/** Codex's hooks file. */
export function codexHooksFile(env: Env, home: string): string {
  return join(env.CODEX_HOME?.trim() || join(home, '.codex'), 'hooks.json');
}

/** Where how-far keeps its own files. */
export function howFarHome(env: Env, home: string): string {
  return env.HOW_FAR_HOME?.trim() || join(home, '.how-far');
}

function unique(items: string[]): string[] {
  return [...new Set(items)];
}
