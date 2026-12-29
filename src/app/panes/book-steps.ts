import { usualAround } from './ladder-walls.ts';

/**
 * The order book by distance from the price, as numbers (2026-12-28): what "Both sides" and "Summary" draw. A row is a distance, the bids that far below
 * the price and the asks that far above it, so the two sides stand beside each other. Pure.
 *
 * The rows are steps of price on one fixed grid (every multiple of `step`), so an order stays in its row while the price ticks: the rows are counted from
 * the grid line nearest the price, and that line changes only once the price is well past half way to the next. Up to a fifth of the reach they are even;
 * past it each is worth several of the same steps, so the whole reach fits on the screen. A bar's length is the size per even step in both parts, so
 * nothing jumps where the rows grow wider.
 */

/** How far from the price the book is shown, in percent of it. */
export const REACHES = [1, 2, 5, 10] as const;
export type Reach = (typeof REACHES)[number];
export const DEFAULT_REACH: Reach = 5;
export const readReach = (saved: unknown): Reach => (REACHES as readonly unknown[]).includes(saved) ? saved as Reach : DEFAULT_REACH;
/** One step nearer (`by` negative) or further. */
export const stepReach = (reach: Reach, by: number): Reach => REACHES[Math.max(0, Math.min(REACHES.length - 1, REACHES.indexOf(reach) + by))]!;

/** The even rows reach this share of the way. */
export const NEAR_SHARE = 0.2;
const clean = (x: number): number => Number(x.toPrecision(6));
const ROUND = [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
/** The round step nearest to `want`, by ratio. */
export function roundStep(want: number): number {
  const p = 10 ** Math.floor(Math.log10(want) + 1e-9);
  return clean(ROUND.map(m => m * p).reduce((a, b) => Math.abs(Math.log(b / want)) < Math.abs(Math.log(a / want)) ? b : a));
}
/** The finest grid a step is made of: 1, 2 or 5 times a power of ten (its lines are prices one would write), a fourth of the step or less, so that what rests at one price is told from what rests around it. */
export function baseOf(step: number): number {
  const p = 10 ** Math.floor(Math.log10(step) + 1e-9);
  for (const b of [5, 2, 1, 0.5, 0.2, 0.1].map(m => m * p)) { const n = step / b; if (n >= 4 - 1e-6 && Math.abs(n - Math.round(n)) < 1e-6) return clean(b); }
  return clean(step / 10);
}
/** How many even steps a wide row may be worth. */
const WIDE = [2, 3, 4, 5, 6, 8, 10, 12, 15, 16, 20, 24, 25, 30, 40, 50, 60, 80, 100];

/** `step`: an even row's price step, `per` of the grid's `base` steps; `even` such rows, then `wides` rows worth `wide` of them each. */
export interface Steps { step: number; base: number; per: number; even: number; wide: number; wides: number }
export const unitsIn = (s: Pick<Steps, 'even' | 'wide' | 'wides'>): number => s.even + s.wide * s.wides;

/** The rows of a book `rows` high that reaches `reach` (a share of the price `mark`): about seven in ten even, the rest wide. */
export function planSteps(o: { mark: number; reach: number; rows: number }): Steps {
  const rows = Math.max(6, Math.floor(o.rows)), near = o.mark * o.reach * NEAR_SHARE, wanted = Math.max(4, rows - Math.max(2, Math.round(rows * 0.28)));
  const step = roundStep(near / wanted), even = Math.max(2, Math.min(rows - 2, Math.round(near / step))), rest = Math.max(1, o.mark * o.reach / step - even);
  // A last row that would hold only a sliver of the reach is left out rather than given a row.
  const need = (k: number): number => Math.max(1, Math.ceil(rest / k - 0.15)), wide = WIDE.find(k => need(k) <= rows - even) ?? WIDE.at(-1)!;
  return { step, base: baseOf(step), per: Math.round(step / baseOf(step)), even, wide, wides: Math.min(rows - even, need(wide)) };
}

/** How far past half way to the next line (in steps) the price goes before the rows are counted from that one; and how far while a hand holds a row. */
export const LINE_SLACK = 0.1, LINE_HELD = 2.4;
/** The grid line the rows are counted from (`line * step` is its price): the one held, until the price is clearly nearer another. */
export function lineAt(mark: number, step: number, held: number | null, hand = false): number {
  const at = mark / step;
  return held !== null && Math.abs(at - held) <= (hand ? LINE_HELD : 0.5 + LINE_SLACK) ? held : Math.round(at);
}

/** A row: the even steps `from` to `to` (exclusive) from the line. */
export interface Row { from: number; to: number; wide: boolean }
export function rowsOf(s: Pick<Steps, 'even' | 'wide' | 'wides'>): Row[] {
  return [...Array.from({ length: s.even }, (_, k): Row => ({ from: k, to: k + 1, wide: false })), ...Array.from({ length: s.wides }, (_, k): Row => ({ from: s.even + k * s.wide, to: s.even + (k + 1) * s.wide, wide: true }))];
}
/** The row that holds the even step `unit`, or -1 past the last. */
export function rowOfUnit(s: Pick<Steps, 'even' | 'wide' | 'wides'>, unit: number): number {
  if (unit < 0) return 0;
  if (unit < s.even) return unit;
  const k = Math.floor((unit - s.even) / s.wide); return k < s.wides ? s.even + k : -1;
}
/** Which even step from the line a price stands in, on its side. */
export const unitOf = (price: number, ask: boolean, line: number, step: number): number => Math.max(0, ask ? Math.floor(price / step - line + 1e-7) : Math.ceil(line - price / step - 1e-7) - 1);
/** The prices of a row on a side, the lower one first. */
export const pricesOf = (r: Row, ask: boolean, line: number, step: number): [number, number] => ask ? [clean12((line + r.from) * step), clean12((line + r.to) * step)] : [clean12((line - r.to) * step), clean12((line - r.from) * step)];
const clean12 = (x: number): number => Number(x.toPrecision(12));

/** A side of a grouping on the grid's `base` steps: what rests in each, the first one's index `bin0`. */
export interface Side { values: ArrayLike<number>; bin0: number }
/**
 * A side's sizes by even step from the line. The price is not on the line, so the first step also has what lies between the two: bids over the line where
 * the price is above it, asks under it where it is below.
 */
export function unitsOf(side: Side, ask: boolean, line: number, s: Steps): Float64Array {
  const n = unitsIn(s), out = new Float64Array(n), at = line * s.per - side.bin0, { values } = side;
  for (let i = 0; i < values.length; i++) { const u = ask ? Math.floor((i - at) / s.per) : Math.floor((at - 1 - i) / s.per); if (u < n) out[Math.max(0, u)]! += values[i]!; }
  return out;
}
/** How many even steps of price the first step really covers on a side: one, and what lies between the line and the price. */
export const firstWidth = (mark: number, line: number, step: number, ask: boolean): number => Math.max(0.3, 1 + (ask ? line - mark / step : mark / step - line));
/** How far out a row is, with as many digits as tell it from the next one, `apart` from it (both shares of the price). */
export const farText = (far: number, apart: number): string => `${(far * 100).toFixed(apart < 0.0000995 ? 3 : apart < 0.000995 || far < 0.00995 ? 2 : 1)}%`;
/** What the row holds, and that per even step of price. */
export const sizeOf = (units: ArrayLike<number>, r: Row): number => { let sum = 0; for (let u = r.from; u < r.to; u++) sum += units[u] ?? 0; return sum; };
export const perStep = (size: number, r: Row, first: number): number => size / (r.from === 0 ? r.to - 1 + first : r.to - r.from);

/** The price in a side's even step where most rests: the lower edge of the grid's step there. */
export function peakOf(side: Side, ask: boolean, unit: number, line: number, s: Steps): number {
  const from = (ask ? (line + unit) : (line - unit - 1)) * s.per - side.bin0;
  let best = from, most = -1;
  for (let i = from; i < from + s.per; i++) { const v = side.values[i] ?? 0; if (v > most) { most = v; best = i; } }
  return clean12((side.bin0 + best) * s.base);
}

/* ---- the scale --------------------------------------------------------------------------------------------------------------------------------- */

export function middle(values: readonly number[]): number {
  const v = values.filter(x => x > 0).sort((a, b) => a - b), n = v.length;
  return !n ? 0 : n % 2 ? v[n >> 1]! : (v[(n >> 1) - 1]! + v[n >> 1]!) / 2;
}
/** A full bar is worth at most this many usual rows (a longer one ends in a bright tip), and at least this many, so that a book of like rows does not fill the lanes. */
export const FULL_MOST = 4, FULL_LEAST = 2;
const FULLS = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
/**
 * What a full bar stands for: a round size that holds the largest bar, within the bounds above. The one held stays until it is clearly too small or too
 * large, so the bars do not breathe with every order.
 */
export function fullBar(usual: number, largest: number, held = 0): number {
  if (!(largest > 0)) return held || 1;
  const want = usual > 0 ? Math.min(Math.max(largest, FULL_LEAST * usual), FULL_MOST * usual) : largest;
  if (held > 0 && want <= held * 1.02 && want >= held * 0.68) return held;
  const p = 10 ** Math.floor(Math.log10(want) + 1e-9);
  return clean(FULLS.map(m => m * p).find(x => x >= want * (1 - 1e-6)) ?? 10 * p);
}

/* ---- the walls --------------------------------------------------------------------------------------------------------------------------------- */

/** A wall holds this many times what is usual around it (`hold`: to stay one) and this share of the usual row near the price. No more than `most` a side. */
export const STEP_WALL = Object.freeze({ times: 2.2, hold: 1.8, share: 0.5, near: 8, close: 3, most: 4, keeps: 1.15 });
export interface StepWall { unit: number; row: number; size: number; times: number }
/** The walls of one side, the largest first: even steps that hold far more than the steps around them, one a row. `held` says which are walls already. */
export function stepWalls(units: ArrayLike<number>, s: Steps, usual: number, held: (unit: number) => boolean = () => false, most: number = STEP_WALL.most): StepWall[] {
  const n = Math.min(units.length, unitsIn(s)), found: (StepWall & { rank: number })[] = [];
  // The last step anything rests in: past it a book has ended, and empty steps are not the neighbourhood of its last orders.
  let last = n - 1; while (last > 0 && !(units[last]! > 0)) last--;
  for (let u = 0; u <= last; u++) {
    const size = units[u] ?? 0, was = held(u); if (!(size >= usual * STEP_WALL.share) || !(size > 0)) continue;
    const around = Math.max(usualAround(units, u, 0, last, STEP_WALL.near), usualAround(units, u, 0, last, STEP_WALL.close)), times = around > 0 ? size / around : Infinity;
    if (times >= (was ? STEP_WALL.hold : STEP_WALL.times)) found.push({ unit: u, row: rowOfUnit(s, u), size, times, rank: size * (was ? STEP_WALL.keeps : 1) });
  }
  found.sort((a, b) => b.rank - a.rank || a.unit - b.unit);
  const out: StepWall[] = [];
  for (const { rank: _, ...w } of found) if (out.length < most && !out.some(o => o.row === w.row || Math.abs(o.unit - w.unit) < 2)) out.push(w);
  return out;
}

/* ---- by stretch -------------------------------------------------------------------------------------------------------------------------------- */

/** The stretches both sides are compared over, as shares of the price: the same ones in every view, whatever its zoom. */
export const STRETCHES: readonly number[] = [0.0025, 0.005, 0.01];
/** The headline compares this far. */
export const LEAD_SHARE = 0.01;
/** How much of a level (one price, or the band `lo` to `hi`, spread evenly) lies on the price's side of the edge at `edge`, between 0 and 1. */
export const partWithin = (lo: number, hi: number, edge: number, ask: boolean): number =>
  ask ? (lo > edge ? 0 : hi <= edge ? 1 : (edge - lo) / (hi - lo)) : hi < edge ? 0 : lo >= edge ? 1 : (hi - edge) / (hi - lo);
/** What each side holds on a stretch of the way out. */
export interface Stretch { from: number; to: number; bid: number; ask: number }
/** The reach that is worth showing: the one asked for, or less where the books end well before it (one exchange's may list a quarter of a percent). The one in use stays while it still fits. */
export function reachWorth(asked: number, covered: number, now: number | null): number {
  const list = [0.0025, 0.005, 0.01, 0.02, 0.05, 0.1].filter(r => r < asked), all = [...list, asked];
  if (!(covered > 0)) return asked;
  if (now !== null && all.includes(now) && covered <= now * 1.3 && (covered >= now * 0.4 || now === all[0])) return now;
  return all.find(r => covered <= r * 1.15) ?? asked;
}
