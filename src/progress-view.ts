import { ACHIEVEMENTS } from './achievements.js';
import { formatDay } from './dates.js';
import { capitalise, formatKm, type Style } from './format.js';
import { MILESTONES } from './milestones.js';
import { unseenItems, type Evaluation } from './progress.js';

/** New achievements listed in the summary; the rest are counted. */
const MAX_LISTED = 3;

/** New milestones and achievements since the summary was last shown. */
export function renderNews(evaluation: Evaluation, s: Style): string[] {
  const { milestones, achievements } = unseenItems(evaluation.progress);
  const lines: string[] = [];
  const latest = milestones.at(-1);
  if (latest) {
    lines.push(`  ${s.bold(`✨ New: passed ${latest.name}`)}`);
    if (latest.fact) lines.push(...wrap(latest.fact, 70).map((l) => `     ${l}`));
    if (milestones.length > 1) lines.push(`     ${s.dim(`+${milestones.length - 1} more passed · how-far facts`)}`);
  }
  for (const id of achievements.slice(0, MAX_LISTED)) {
    const a = ACHIEVEMENTS.find((x) => x.id === id);
    if (a) lines.push(`  ${s.bold(`🏆 ${a.name}`)} ${s.dim(`· ${a.description}`)}`);
  }
  if (achievements.length > MAX_LISTED) lines.push(`     ${s.dim(`+${achievements.length - MAX_LISTED} more earned · how-far achievements`)}`);
  return lines;
}

/** e.g. "🔥 12-day streak · 🏆 9 of 15 achievements". */
export function renderStatus(evaluation: Evaluation, s: Style): string {
  const parts: string[] = [];
  if (evaluation.currentStreak >= 2) parts.push(`🔥 ${evaluation.currentStreak}-day streak`);
  parts.push(`🏆 ${Object.keys(evaluation.progress.achievements).length} of ${ACHIEVEMENTS.length} achievements`);
  return `  ${s.dim(parts.join(' · '))}`;
}

export function renderFacts(evaluation: Evaluation, allTimeKm: number, s: Style): string {
  const lines = ['', `  ${s.bold('✨ WHAT YOU HAVE PASSED')}`, ''];
  const reached = MILESTONES.filter((m) => evaluation.progress.milestones[m.id]);
  if (reached.length === 0) lines.push('  Nothing yet: keep going!', '');
  for (const m of reached) {
    lines.push(`  ${s.bold(capitalise(m.name))} ${s.dim(`· ${formatKm(m.km)} · reached ${formatDay(evaluation.progress.milestones[m.id] ?? '')}`)}`);
    if (m.fact) lines.push(...wrap(m.fact, 72).map((l) => `  ${l}`));
    if (m.source) lines.push(`  ${s.dim(m.source)}`);
    lines.push('');
  }
  const next = MILESTONES.find((m) => !evaluation.progress.milestones[m.id]);
  if (next) lines.push(`  ${s.dim(`Next: ${next.name} · ${formatKm(Math.max(0, next.km - allTimeKm))} to go`)}`, '');
  return lines.join('\n');
}

export function renderAchievements(evaluation: Evaluation, s: Style): string {
  const earned = evaluation.progress.achievements;
  const lines = ['', `  ${s.bold(`🏆 ACHIEVEMENTS · ${Object.keys(earned).length} of ${ACHIEVEMENTS.length}`)}`, ''];
  for (const a of ACHIEVEMENTS) {
    const date = earned[a.id];
    if (date) {
      lines.push(`  ✔ ${s.bold(a.name)} ${s.dim(`· ${a.description} · ${formatDay(date)}`)}`);
    } else {
      const progress = a.progress ? ` · ${Math.min(99, Math.floor(a.progress(evaluation.context) * 100))}%` : '';
      lines.push(`  ${s.dim(`○ ${a.name} · ${a.description}${progress}`)}`);
    }
  }
  if (evaluation.currentStreak >= 1) lines.push('', `  ${s.dim(`Current streak: ${evaluation.currentStreak} day${evaluation.currentStreak === 1 ? '' : 's'} · best: ${evaluation.context.bestStreak}`)}`);
  lines.push('');
  return lines.join('\n');
}

/** Word-wraps plain text to `width` columns. */
export function wrap(text: string, width: number): string[] {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);
  return lines;
}
