import { join } from 'node:path';
import { loadCache, saveCache } from './cache.js';
import { loadConfig, type Config } from './config.js';
import { dayKey } from './dates.js';
import { loadHistory, mergeHistory, saveHistory, type History } from './history.js';
import { howFarHome, type Env } from './paths.js';
import { evaluate, loadProgress, ProgressError, saveProgress, type Evaluation } from './progress.js';
import { scanUsage, type ScanResult } from './scan.js';

export interface Files {
  home: string;
  config: string;
  history: string;
  cache: string;
  progress: string;
}

export function howFarFiles(env: Env, home: string): Files {
  const dir = howFarHome(env, home);
  return {
    home: dir,
    config: join(dir, 'config.json'),
    history: join(dir, 'history.json'),
    cache: join(dir, 'cache.json'),
    progress: join(dir, 'progress.json'),
  };
}

export interface UpdateResult {
  config: Config;
  history: History;
  scan: ScanResult;
  today: string;
  /** The zone days are counted in (the history's, once it has one). */
  timeZone: string;
  /** Milestones, achievements and streaks; null if progress.json is damaged. */
  evaluation: Evaluation | null;
  warnings: string[];
}

/**
 * The step every view shares: read new log lines, merge them into the history
 * and save both history and cache. Throws `HistoryError` for a damaged history
 * file, which is never overwritten.
 */
export function update(opts: {
  env: Env;
  home: string;
  now: Date;
  timeZone?: string;
  /** Test hook: runs after scanning, before saving, to simulate another run saving meanwhile. */
  afterScan?: () => void;
}): UpdateResult {
  const files = howFarFiles(opts.env, opts.home);
  const { config, warnings } = loadConfig(files.config);
  const timeZone = loadHistory(files.history).timeZone ?? opts.timeZone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;
  const today = dayKey(opts.now, timeZone);

  const scan = scanUsage(opts.env, opts.home, timeZone, loadCache(files.cache));
  opts.afterScan?.();
  // Another run (a status line or hook) may have saved while this one was
  // scanning. Merging is order-independent, so merge into the latest copy
  // rather than overwrite it with an older one.
  const base = loadHistory(files.history);
  const history = mergeHistory(base, scan.days, today);
  history.timeZone = base.timeZone ?? timeZone;
  history.updatedAt = opts.now.toISOString();
  try {
    saveHistory(files.history, history);
  } catch (error) {
    warnings.push(`could not save ${files.history}: ${(error as Error).message}`);
  }
  try {
    saveCache(files.cache, scan.cache);
  } catch {
    // The cache only saves time; the next run rebuilds it.
  }
  let evaluation: Evaluation | null = null;
  try {
    evaluation = evaluate(loadProgress(files.progress), { today, history, events: scan.events, scannedDays: scan.days, weights: config.weights, timeZone });
  } catch (error) {
    if (!(error instanceof ProgressError)) throw error;
    warnings.push(error.message);
  }
  if (evaluation) {
    try {
      saveProgress(files.progress, evaluation.progress);
    } catch (error) {
      warnings.push(`could not save ${files.progress}: ${(error as Error).message}`);
    }
  }
  return { config, history, scan, today, timeZone, evaluation, warnings };
}

