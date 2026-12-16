import { MILESTONES, MOON_KM } from './milestones.js';

/** Facts about the player's usage that achievements are checked against. */
export interface AchievementContext {
  firstRun: boolean;
  allTimeKm: number;
  bestDayKm: number;
  bestSessionKm: number;
  /** Claude Code and Codex were both used on the same day. */
  twinDay: boolean;
  bestStreak: number;
}

export interface Achievement {
  id: string;
  name: string;
  description: string;
  earned(ctx: AchievementContext): boolean;
  /** Progress towards it, 0–1, for the achievements list. */
  progress?(ctx: AchievementContext): number;
}

function milestoneKm(id: string): number {
  const milestone = MILESTONES.find((m) => m.id === id);
  if (!milestone) throw new Error(`Unknown milestone ${id}`);
  return milestone.km;
}

const VENUS_KM = milestoneKm('venus');

/** Passing a milestone in all-time distance; distances come from the milestone list. */
const passed = (id: string, name: string, milestoneId: string): Achievement => {
  const milestone = MILESTONES.find((m) => m.id === milestoneId);
  const km = milestoneKm(milestoneId);
  return {
    id,
    name,
    description: `Travel past ${milestone?.name ?? milestoneId}`,
    earned: (ctx) => ctx.allTimeKm >= km,
    progress: (ctx) => ctx.allTimeKm / km,
  };
};

const streak = (id: string, name: string, days: number): Achievement => ({
  id,
  name,
  description: `Use Claude Code or Codex ${days} days in a row`,
  earned: (ctx) => ctx.bestStreak >= days,
  progress: (ctx) => ctx.bestStreak / days,
});

export const ACHIEVEMENTS: readonly Achievement[] = [
  { id: 'liftoff', name: 'Liftoff', description: 'Run how-far for the first time', earned: () => true },
  passed('moonwalker', 'Moonwalker', 'moon'),
  passed('red-planet', 'Red Planet', 'mars-closest'),
  passed('belt-runner', 'Belt Runner', 'asteroid-belt'),
  passed('giant-leap', 'Giant Leap', 'jupiter'),
  passed('ringside', 'Ringside', 'saturn'),
  passed('ice-giant', 'Ice Giant', 'neptune'),
  passed('interstellar', 'Interstellar', 'heliopause'),
  {
    id: 'moonshot-day',
    name: 'Moonshot Day',
    description: 'Travel the distance to the Moon in a single day',
    earned: (ctx) => ctx.bestDayKm >= MOON_KM,
    progress: (ctx) => ctx.bestDayKm / MOON_KM,
  },
  {
    id: 'venus-day',
    name: 'Venus Day',
    description: 'Travel the distance to Venus at its closest in a single day',
    earned: (ctx) => ctx.bestDayKm >= VENUS_KM,
    progress: (ctx) => ctx.bestDayKm / VENUS_KM,
  },
  {
    id: 'session-moon',
    name: 'One Session, One Moon',
    description: 'Travel the distance to the Moon in a single session',
    earned: (ctx) => ctx.bestSessionKm >= MOON_KM,
    progress: (ctx) => ctx.bestSessionKm / MOON_KM,
  },
  {
    id: 'twin-engines',
    name: 'Twin Engines',
    description: 'Use Claude Code and Codex on the same day',
    earned: (ctx) => ctx.twinDay,
  },
  streak('week-streak', 'Week Streak', 7),
  streak('month-streak', 'Month Streak', 30),
  streak('century', 'Century', 100),
];
