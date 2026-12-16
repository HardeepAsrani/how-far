import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { DEFAULT_WEIGHTS, PART_KEYS, type Weights } from './tokens.js';

export interface Config {
  weights: Weights;
  /** A status line that was already configured, shown above ours ("combine" in setup). */
  wrappedStatusLine?: Record<string, unknown>;
  /** Hook and status line commands `how-far setup` installed, so `setup --remove` can find them. */
  installed?: string[];
}

const ALIASES: Record<string, keyof Weights> = {
  in: 'in',
  input: 'in',
  out: 'out',
  output: 'out',
  cw: 'cw',
  cachewrite: 'cw',
  cr: 'cr',
  cacheread: 'cr',
};

export function defaultConfig(): Config {
  return { weights: { ...DEFAULT_WEIGHTS } };
}

/** Loads the config. Problems produce warnings and fall back to defaults; they never stop a run. */
export function loadConfig(file: string): { config: Config; warnings: string[] } {
  const config = defaultConfig();
  const warnings: string[] = [];
  if (!existsSync(file)) return { config, warnings };

  let raw: Record<string, unknown>;
  try {
    const parsed: unknown = JSON.parse(readFileSync(file, 'utf8'));
    raw = parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? (parsed as Record<string, unknown>) : {};
  } catch {
    warnings.push(`${file} is not valid JSON; using default settings.`);
    return { config, warnings };
  }

  const wrapped = raw.wrappedStatusLine;
  if (wrapped && typeof wrapped === 'object' && typeof (wrapped as Record<string, unknown>).command === 'string') {
    config.wrappedStatusLine = wrapped as Record<string, unknown>;
  }
  if (Array.isArray(raw.installed)) config.installed = raw.installed.filter((c): c is string => typeof c === 'string');

  const weights = raw.weights;
  if (weights === undefined) return { config, warnings };
  if (!weights || typeof weights !== 'object') {
    warnings.push(`"weights" in ${file} must be an object; using default weights.`);
    return { config, warnings };
  }
  for (const [name, value] of Object.entries(weights as Record<string, unknown>)) {
    const key = ALIASES[name.toLowerCase()];
    if (!key) {
      warnings.push(`Unknown weight "${name}" in ${file}; ignored.`);
    } else if (!isValidWeight(value)) {
      warnings.push(`Weight "${name}" in ${file} must be a number of 0 or more; using the default.`);
    } else {
      config.weights[key] = value;
    }
  }
  return { config, warnings };
}

export function saveConfig(file: string, config: Config): void {
  mkdirSync(dirname(file), { recursive: true });
  const temp = `${file}.${process.pid}.tmp`;
  writeFileSync(temp, `${JSON.stringify(config, null, 2)}\n`, 'utf8');
  renameSync(temp, file);
}

export function isCustomWeights(weights: Weights): boolean {
  return PART_KEYS.some((key) => weights[key] !== DEFAULT_WEIGHTS[key]);
}

/** Parses `out=1 cr=0.05` style arguments. */
export function parseWeightArgs(args: readonly string[]): { weights: Partial<Weights> } | { error: string } {
  const weights: Partial<Weights> = {};
  for (const arg of args) {
    const match = /^([a-zA-Z]+)=(.+)$/.exec(arg);
    const key = match ? ALIASES[(match[1] ?? '').toLowerCase()] : undefined;
    if (!match || !key) return { error: `Expected name=value with name one of in, out, cw, cr; got "${arg}".` };
    const value = Number(match[2]);
    if (!isValidWeight(value)) return { error: `Weight "${match[1]}" must be a number of 0 or more; got "${match[2]}".` };
    weights[key] = value;
  }
  return { weights };
}

function isValidWeight(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}
