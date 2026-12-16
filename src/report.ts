import { formatDay, monthStart, weekStart } from './dates.js';
import { bar, capitalise, compactNumber, formatKm, pad, style, type Style } from './format.js';
import type { History } from './history.js';
import { describeDistance, KM_PER_TOKEN, positionAt, type Position } from './milestones.js';
import type { Evaluation } from './progress.js';
import { addParts, emptyParts, weighted, type TokenParts, type Weights } from './tokens.js';

export type PeriodKey = 'today' | 'week' | 'month' | 'all';

/** One quiet line at the foot of the summary. */
export const CREDIT = 'how-far by Hardeep Asrani · hardeepasrani.com · @HardeepAsrani on X';

export const PERIOD_KEYS: readonly PeriodKey[] = ['today', 'week', 'month', 'all'];

const LABELS: Record<PeriodKey, string> = { today: 'Today', week: 'This week', month: 'This month', all: 'All time' };

export interface PeriodStat {
  key: PeriodKey;
  label: string;
  /** First day counted; null for all time with no history. */
  from: string | null;
  parts: TokenParts;
  weighted: number;
  km: number;
}

export interface Report {
  today: string;
  since: string | null;
  periods: Record<PeriodKey, PeriodStat>;
  /** Position of the all-time journey. */
  position: Position;
  weights: Weights;
  customWeights: boolean;
}

export function buildReport(history: History, today: string, weights: Weights, customWeights: boolean): Report {
  const starts: Record<Exclude<PeriodKey, 'all'>, string> = {
    today,
    week: weekStart(today),
    month: monthStart(today),
  };
  const stat = (key: PeriodKey, from: string | null, parts: TokenParts): PeriodStat => {
    const w = weighted(parts, weights);
    return { key, label: LABELS[key], from, parts, weighted: w, km: w * KM_PER_TOKEN };
  };
  const sumFrom = (from: string): TokenParts =>
    Object.entries(history.days)
      .filter(([day]) => day >= from && day <= today)
      .reduce((sum, [, parts]) => addParts(sum, parts), emptyParts());
  const allParts = Object.values(history.days).reduce((sum, parts) => addParts(sum, parts), { ...history.archived.parts });

  const periods: Record<PeriodKey, PeriodStat> = {
    today: stat('today', starts.today, sumFrom(starts.today)),
    week: stat('week', starts.week, sumFrom(starts.week)),
    month: stat('month', starts.month, sumFrom(starts.month)),
    all: stat('all', history.since, allParts),
  };
  return { today, since: history.since, periods, position: positionAt(periods.all.km), weights, customWeights };
}

export interface RenderOptions {
  color: boolean;
  width: number;
}

export function renderSummary(report: Report, options: RenderOptions, extra: readonly string[] = []): string {
  const s = style(options.color);
  const lines = ['', `  ${s.bold(`🚀 HOW FAR · ${formatDay(report.today)}`)}`, ''];
  for (const key of PERIOD_KEYS) {
    const p = report.periods[key];
    lines.push(`  ${pad(p.label, 12)} ${pad(s.bold(formatKm(p.km)), 10, 'right')}   ${s.dim('▸')} ${describeDistance(p.km)}`);
  }
  if (report.since) lines.push(`  ${' '.repeat(12)} ${s.dim(`since ${formatDay(report.since)}`)}`);
  lines.push('', ...journey(report, options, s));
  if (extra.length > 0) lines.push('', ...extra);
  lines.push(
    '',
    `  ${s.dim(`Details: how-far today|week|month|all${report.customWeights ? ' · custom weights' : ''}`)}`,
    `  ${s.dim(CREDIT)}`,
    '',
  );
  return lines.join('\n');
}

function journey(report: Report, options: RenderOptions, s: Style): string[] {
  const km = report.periods.all.km;
  const { passed, next } = report.position;
  if (!next) return [`  ${s.accent('You are beyond the nearest star.')}`];
  const fromName = passed ? capitalise(passed.name) : 'Earth';
  const fromKm = passed?.km ?? 0;
  const toName = capitalise(next.name);
  const width = Math.max(10, Math.min(40, options.width - fromName.length - toName.length - 8));
  const fraction = (km - fromKm) / (next.km - fromKm);
  return [
    `  ${fromName} ${s.accent(bar(fraction, width, options.color))} ${toName}`,
    `  ${s.dim(`Next: ${next.name} · ${formatKm(next.km - km)} to go`)}`,
  ];
}

export function renderPeriod(report: Report, key: PeriodKey, options: RenderOptions): string {
  const s = style(options.color);
  const p = report.periods[key];
  const range = p.from === null ? 'no usage yet' : p.from === report.today ? formatDay(p.from) : `${formatDay(p.from)} – ${formatDay(report.today)}`;
  const w = report.weights;
  const rows: [string, number, number][] = [
    ['Output', p.parts.out, w.out],
    ['Fresh input', p.parts.in, w.in],
    ['Cache write', p.parts.cw, w.cw],
    ['Cache read', p.parts.cr, w.cr],
  ];
  const lines = [
    '',
    `  ${s.bold(`🚀 ${p.label.toUpperCase()}`)} ${s.dim(`· ${range}`)}`,
    '',
    `  ${s.bold(formatKm(p.km))}  ${s.dim('▸')} ${describeDistance(p.km)}`,
    '',
    `  ${s.dim(`${pad('Tokens', 13)}${pad('raw', 9, 'right')}${pad('weight', 9, 'right')}${pad('weighted', 11, 'right')}`)}`,
  ];
  for (const [name, raw, weight] of rows) {
    lines.push(`  ${pad(name, 13)}${pad(compactNumber(raw), 9, 'right')}${pad(`× ${weight}`, 9, 'right')}${pad(compactNumber(raw * weight), 11, 'right')}`);
  }
  const raw = p.parts.in + p.parts.out + p.parts.cw + p.parts.cr;
  lines.push(`  ${pad('Total', 13)}${pad(compactNumber(raw), 9, 'right')}${' '.repeat(9)}${pad(s.bold(compactNumber(p.weighted)), 11, 'right')}`);
  lines.push('', `  ${s.dim(`1 weighted token = ${KM_PER_TOKEN} km${report.customWeights ? ' · custom weights' : ''}`)}`, '');
  return lines.join('\n');
}

export function reportJson(report: Report, evaluation: Evaluation | null = null): string {
  const periods = Object.fromEntries(
    PERIOD_KEYS.map((key) => {
      const p = report.periods[key];
      return [key, { from: p.from, km: p.km, weightedTokens: p.weighted, tokens: p.parts }];
    }),
  );
  return JSON.stringify(
    {
      today: report.today,
      since: report.since,
      periods,
      position: {
        passed: report.position.passed && { id: report.position.passed.id, km: report.position.passed.km },
        next: report.position.next && { id: report.position.next.id, km: report.position.next.km },
      },
      kmPerWeightedToken: KM_PER_TOKEN,
      weights: report.weights,
      customWeights: report.customWeights,
      ...(evaluation && {
        milestones: evaluation.progress.milestones,
        achievements: evaluation.progress.achievements,
        streak: { current: evaluation.currentStreak, best: evaluation.context.bestStreak },
      }),
    },
    null,
    2,
  );
}
