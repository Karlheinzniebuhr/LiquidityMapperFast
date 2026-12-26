import type { Days } from './candles.ts';

/**
 * Which highs and lows matter. A turn is measured as a mountain is: a high by how far price had climbed into it and how far it fell after it
 * before going higher, whichever is less (its prominence), as a growth, so 2011 and 2025 are measured alike. The magnet pulls harder toward a
 * larger one, the Fibonacci tool finds the swing under the pointer by it, and the labels on the chart are the largest of them. A high made
 * yesterday is small until price has fallen from it: nothing here knows what comes next. Pure; tests/macro-turns.test.mts.
 */
export interface Turn { readonly day: number; readonly side: 'high' | 'low'; readonly p: number; /** Its size as a growth: 0.69 is a doubling into it and a halving after. Of a line of readings counted in steps (`turnsOn`), that many of them. */ readonly size: number }

/** Every day's high and low by size, in the order of the days; `size` 0 where the day turned nothing. */
export function turnSizes(days: Days): { high: Float64Array; low: Float64Array } {
  const n = days.n, lh = new Float64Array(n), ll = new Float64Array(n);
  for (let i = 0; i < n; i++) { lh[i] = Math.log(days.h[i]!); ll[i] = -Math.log(days.l[i]!); }
  // A low is a high of the chart turned over.
  return { high: prominence(lh, i => -ll[i]!), low: prominence(ll, i => -lh[i]!) };
}

/** Each peak of `top` by its prominence, the valleys between peaks read from `foot` (the day's other end, the same way up). */
function prominence(top: Float64Array, foot: (i: number) => number): Float64Array {
  const n = top.length, left = new Float64Array(n), out = new Float64Array(n), stack: { i: number; since: number }[] = [];
  // Left: the lowest foot since the last day that stood higher (the whole past where none did).
  for (let i = 0; i < n; i++) {
    let low = Infinity;
    while (stack.length && top[stack[stack.length - 1]!.i]! <= top[i]!) low = Math.min(low, stack.pop()!.since);
    // `since`: the lowest foot from just after the one below it in the stack up to and with this day.
    const own = foot(i); left[i] = low === Infinity ? 0 : top[i]! - low;
    if (stack.length === 0 && i === 0) left[i] = 0;
    stack.push({ i, since: Math.min(low, own) });
  }
  // Right: the lowest foot until the next day that stands higher (so far, where none has).
  stack.length = 0;
  for (let i = n - 1; i >= 0; i--) {
    let low = Infinity;
    while (stack.length && top[stack[stack.length - 1]!.i]! < top[i]!) low = Math.min(low, stack.pop()!.since);
    out[i] = Math.max(0, Math.min(left[i]!, low === Infinity ? 0 : top[i]! - low));
    stack.push({ i, since: Math.min(low, foot(i)) });
  }
  return out;
}

/** The turns at least `least` large, oldest first. */
export function turnsOf(days: Days, least: number, sizes = turnSizes(days)): Turn[] {
  const out: Turn[] = [];
  for (let i = 0; i < days.n; i++) {
    if (sizes.high[i]! >= least) out.push({ day: i, side: 'high', p: days.h[i]!, size: sizes.high[i]! });
    if (sizes.low[i]! >= least) out.push({ day: i, side: 'low', p: days.l[i]!, size: sizes.low[i]! });
  }
  return out;
}

/**
 * The highs and lows of a line of readings, an indicator's in its strip, by the same measure: as a growth where the strip counts in growth, else in
 * its own steps. A gap in it ends nothing; of days that stand level the last is the turn. `share`: the smallest that counts, as a part of all the
 * line has ever covered.
 */
export function turnsOn(data: Float64Array, growth: boolean, share: number): Turn[] {
  const at: number[] = [], out: Turn[] = []; for (let i = 0; i < data.length; i++) if (Number.isFinite(data[i]!) && (!growth || data[i]! > 0)) at.push(i); if (at.length < 3) return out;
  const up = Float64Array.from(at, i => growth ? Math.log(data[i]!) : data[i]!), down = up.map(v => -v), high = prominence(up, i => up[i]!), low = prominence(down, i => down[i]!); let lo = Infinity, hi = -Infinity; for (const v of up) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const least = Math.max(1e-12, share * (hi - lo)); at.forEach((day, k) => { if (high[k]! >= least) out.push({ day, side: 'high', p: data[day]!, size: high[k]! }); if (low[k]! >= least) out.push({ day, side: 'low', p: data[day]!, size: low[k]! }); }); return out;
}

/**
 * How far from a turn the pointer may be for the magnet to take it, in shares of the mode's own reach: a day's ripple from half of it, a halving
 * of the price from about two and a half times it. The pull grows with the size, so on a crowded chart the top that matters wins over the noise around it.
 */
export const pullOf = (size: number): number => 0.5 + 2 * Math.min(1, Math.sqrt(Math.max(0, size) / Math.LN2));
