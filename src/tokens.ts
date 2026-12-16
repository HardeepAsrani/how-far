/**
 * Raw token counts, kept apart so distance can be recalculated whenever the
 * weights change.
 *
 * - `in`: fresh (uncached) input tokens
 * - `out`: output tokens, including reasoning/thinking tokens
 * - `cw`: cache write (cache creation) input tokens
 * - `cr`: cache read input tokens
 */
export interface TokenParts {
  in: number;
  out: number;
  cw: number;
  cr: number;
}

/** How much one token of each kind counts towards distance. */
export type Weights = TokenParts;

export const PART_KEYS = ['in', 'out', 'cw', 'cr'] as const;

/** Roughly proportional to API prices, so a weighted token means similar compute on any provider. */
export const DEFAULT_WEIGHTS: Readonly<Weights> = Object.freeze({ in: 0.25, out: 1, cw: 0.25, cr: 0.025 });

export function emptyParts(): TokenParts {
  return { in: 0, out: 0, cw: 0, cr: 0 };
}

export function addParts(a: TokenParts, b: TokenParts): TokenParts {
  return { in: a.in + b.in, out: a.out + b.out, cw: a.cw + b.cw, cr: a.cr + b.cr };
}

/** Field-by-field maximum, used so a day whose logs were partly deleted never shrinks. */
export function maxParts(a: TokenParts, b: TokenParts): TokenParts {
  return {
    in: Math.max(a.in, b.in),
    out: Math.max(a.out, b.out),
    cw: Math.max(a.cw, b.cw),
    cr: Math.max(a.cr, b.cr),
  };
}

export function totalParts(p: TokenParts): number {
  return p.in + p.out + p.cw + p.cr;
}

export function isZero(p: TokenParts): boolean {
  return totalParts(p) === 0;
}

export function weighted(p: TokenParts, w: Weights): number {
  return p.in * w.in + p.out * w.out + p.cw * w.cw + p.cr * w.cr;
}

/** A non-negative finite integer from an unknown log value, or 0. */
export function count(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0;
}

/** Parses stored parts, treating anything malformed as 0. */
export function partsFrom(value: unknown): TokenParts {
  const v = (value && typeof value === 'object' ? value : {}) as Record<string, unknown>;
  return { in: count(v.in), out: count(v.out), cw: count(v.cw), cr: count(v.cr) };
}
