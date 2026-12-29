import { ROW_PX } from './ladder-zoom.ts';

/**
 * The order book's lanes (2026-12-24). The prices stand as a scale in the column, like the tape of an instrument: the orders at each price grow
 * from it to the left, the running totals grow from it to the right. Each lane has one job, so nothing lies over anything else (the bars, the
 * totals and the exchanges' lines shared one space until then). Pure: where the lanes are for a width, which prices the scale writes, where the
 * round distances fall and when the book follows the price; the pane draws it.
 */

/** The room at the column's edges, and the scale's inner margin where the signed marks of the cues stand. */
export const EDGE = 6, GUT_W = 12;
/** The pull/stack column at the far left, while it is on. */
export const PULL_W = 58;
/** The least a lane of orders is good for, the least one of totals, how much of the room the totals take beside the orders (a book under about 300 px has none: the orders need the room more), and the sizes' own column where no bars are drawn. */
export const ORDERS_MIN = 88, TOTALS_MIN = 64, TOTALS_SHARE = 0.32, FIGURES_W = 46;
/** The walls' distances stand in the totals' lane; without one they have a narrow lane of their own at the bars' far end, where this much is left for the bars. */
export const FAR_W = 38, FAR_LEAST = 160;
/** Aggregated: an exchange's column at the widest and the narrowest, the width from which its mark heads it, and the least the bar beside the columns takes. */
export const CELL_MAX = 46, CELL_MIN = 4, CELL_MARKED = 12, CELL_FIGURE = 40, CELL_BAR_MIN = 64;

export interface Lane { x: number; w: number }
/**
 * `orders`: its bars start at its right edge (`x + w`, the scale's left edge) and grow left. `totals`: grows right from its left edge. `cells`:
 * Aggregated's exchange columns, the first one nearest the bar (`x` is the block's left edge, `cw` a column's width, `n` how many). `far`: the
 * walls' distances where there is no totals' lane.
 */
export interface Lanes { pull: Lane | null; far: Lane | null; cells: (Lane & { cw: number; n: number }) | null; orders: Lane; scale: Lane; totals: Lane | null }
/** The lanes of a book that starts at `x` on the canvas. */
export function lanesAt(l: Lanes, x: number): Lanes {
  const at = <T extends Lane>(lane: T): T => ({ ...lane, x: lane.x + x });
  return x === 0 ? l : { pull: l.pull && at(l.pull), far: l.far && at(l.far), cells: l.cells && at(l.cells), orders: at(l.orders), scale: at(l.scale), totals: l.totals && at(l.totals) };
}

/**
 * The lanes in a book `w` px wide. `label` is the widest price the scale writes and `price` the live price in its window (px, as they are written);
 * `cells` how many exchange columns are asked for. The scale takes what its figures need; the rest is shared, and the totals leave first: under
 * `TOTALS_MIN` they say nothing, and the orders are never squeezed under `ORDERS_MIN` for them.
 */
export function layLanes(o: { w: number; label: number; price: number; show: 'both' | 'levels' | 'cumulative'; pull: boolean; cells?: number }): Lanes {
  const n = o.cells ?? 0, sw = 2 * Math.ceil(Math.max(o.label + 2 * GUT_W + 2, o.price + 12) / 2), pullW = o.pull ? PULL_W : 0;
  // Totals alone keep the sizes' figures beside the scale, without their bars.
  const bars = o.show !== 'cumulative', barMin = bars ? CELL_BAR_MIN : FIGURES_W;
  const room = Math.max(20, o.w - 2 * EDGE - sw - pullW), least = n ? Math.max(bars ? ORDERS_MIN : 0, n * CELL_MARKED + 4 + barMin) : bars ? ORDERS_MIN : FIGURES_W;
  let totalsW = o.show === 'levels' ? 0 : bars ? Math.min(Math.round(room * TOTALS_SHARE), room - least) : room - least;
  if (totalsW < TOTALS_MIN) totalsW = 0;
  const farW = totalsW === 0 && bars && room - FAR_W >= Math.max(least, FAR_LEAST) ? FAR_W : 0;
  const ordersW = room - totalsW - farW, pull = o.pull ? { x: EDGE, w: PULL_W } : null, x = EDGE + pullW + farW;
  let cells: Lanes['cells'] = null, orders: Lane = { x, w: ordersW };
  if (n) {
    const barW = bars ? Math.max(barMin, Math.round(ordersW * 0.3)) : barMin, cw = Math.max(CELL_MIN, Math.min(CELL_MAX, Math.floor((ordersW - barW - 4) / n)));
    cells = { x: x + ordersW - barW - 4 - n * cw, w: n * cw, cw, n };
    orders = { x: x + ordersW - barW, w: barW };
    // A wide book gives the bar what the columns leave.
    if (bars && cw === CELL_MAX) { cells.x = x; orders = { x: x + n * cw + 4, w: ordersW - n * cw - 4 }; }
  }
  const scale = { x: x + ordersW, w: sw };
  return { pull, far: farW ? { x: x - farW, w: farW } : null, cells, orders, scale, totals: totalsW > 0 ? { x: scale.x + sw, w: totalsW } : null };
}

/** How round a number reads: 1, 2 and 5 times a power of ten best, then 2.5, then the other whole digits and 1.5. */
function roundness(x: number): number {
  const m = x / 10 ** Math.floor(Math.log10(x) + 1e-9), near = (v: number): boolean => Math.abs(m - v) < 1e-6;
  return [1, 2, 5, 10].some(near) ? 0 : near(2.5) ? 1 : near(1.5) || Math.abs(m - Math.round(m)) < 1e-6 ? 2 : 3;
}
/** The least room (px) between two prices the scale writes. */
const LABEL_GAP = 60;
/** The scale writes a price on every so many rows: the roundest prices that stand at least `LABEL_GAP` apart (rows of `rowH`, `step` of the price each). */
export function scaleEvery(step: number, rowH = ROW_PX): number {
  const fits = [1, 2, 4, 5, 10].filter(m => m * rowH >= LABEL_GAP), wide = fits.filter(m => m * rowH <= 2 * LABEL_GAP), from = wide.length ? wide : fits.slice(0, 1);
  // Of two equally round, the closer one: more of the scale is written.
  return from.reduce((best, m) => roundness(m * step) < roundness(best * step) ? m : best, from[0] ?? 10);
}

/** The round distances from the price the totals are read at, in shares of it: 1, 2.5 and 5 times a power of ten, the closest that stand `least` px apart (`px`: the height of the whole price). */
export function distanceStep(px: number, least = 64): number {
  if (!(px > 0) || !Number.isFinite(px)) return 0;
  const want = least / px, p = 10 ** Math.floor(Math.log10(want) - 1e-9);
  return Number(([1, 2.5, 5, 10].map(m => m * p).find(s => s >= want * (1 - 1e-9)) ?? 10 * p).toPrecision(6));
}
/** How many decimals a distance of `share` needs to be written as it is: 0.25% two, 0.5% one, 1% none. */
export const distanceDigits = (share: number): number => String(Number((share * 100).toPrecision(6))).split('.')[1]?.length ?? 0;

/* ---- the book follows the price ----------------------------------------------------------------------------------------------------------- */

/**
 * The rows stand still while the price moves among them, and the price's window slides along the scale: rows that jumped at every step of the price
 * could not be read. Past `ZONE` rows from the middle the scale rolls back under it, at most once in `REST_MS` unless the price is `FAR` of the
 * rows away, so a fast market at a fine step is not a book that never rests.
 */
export const ZONE = 3, REST_MS = 2_000, FAR = 0.3;
/** How far the price stands from the middle line, in rows (positive: below it): `offset` is the book's (`bookFrame`), and the price has its place inside its row. */
export const driftOf = (mark: number, step: number, offset: number): number => offset + 0.5 - (mark / step - Math.floor(mark / step));
/** Whether a book that follows the price is due to roll back to it. */
export function dueToRoll(o: { drift: number; rows: number; sinceMs: number; zone?: number }): boolean {
  const d = Math.abs(o.drift);
  return d > (o.zone ?? ZONE) && (o.sinceMs >= REST_MS || d > Math.max(o.zone ?? ZONE, o.rows * FAR));
}
/** One frame of the roll: `offset` on its way to `to` (rows); there once it is within a fiftieth of a row. */
export function rollStep(offset: number, to: number, dtMs: number, tauMs = 70): number {
  const next = to + (offset - to) * Math.exp(-Math.max(0, dtMs) / tauMs);
  return Math.abs(next - to) < 0.02 ? to : next;
}
