import { DAY, type Days } from './candles.ts';
import type { Part, PriceFile } from './data.ts';
import { isCoin, isShare, type Shown } from './state.ts';

/**
 * How the two of a pair move beside one another within a day, which their own days do not say:
 *  - `with`: two coins mostly turn at the same hours, so the highest is taken as the high over the high, and the lowest as the low over the low (on most days
 *    within half a per cent of what the exchange's own market of such a pair says, where there is one).
 *  - `against`: a share of the market mostly falls while prices rise, so a coin's high is taken over the share's lower value of the day and its low over the
 *    higher one. Of a share only the closes are known, so its two values are the close before and the day's own: the wick is the coin's, the share under it
 *    is one of those two.
 *  - `closes`: of a sum of market values only the closes are known too, and it turns when the coins do. A coin's wick over a value that has none would be a
 *    move nobody saw, so the candle is made of the two closes alone: it opens at the pair's close before, and its range is from there to its own.
 */
export type Beside = 'with' | 'against' | 'closes';
export const besides = (a: Shown, b: Shown): Beside => isCoin(a) && isCoin(b) ? 'with' : isCoin(a) && isShare(b) || isShare(a) && isCoin(b) ? 'against' : 'closes';
/**
 * One divided by another, from the days of both in dollars (or in per cent). The days both have, no more. An open is one open over the other, a close one
 * close over the other, which for two coins is within a tenth of a per cent of the exchange's own market of such a pair. A day one of them lacks (`lacks`:
 * nobody noted it down) stands still at the pair's close before, and none begins or ends with one. Pure; tests/macro-pair.test.mts.
 */
export function divided(a: Days, b: Days, how: Beside = 'with', lacks: ReadonlySet<number> = NONE): Days {
  let from = Math.max(a.from, b.from), to = Math.min(a.from + a.n * DAY, b.from + b.n * DAY); while (from < to && lacks.has(from)) from += DAY; while (to > from && lacks.has(to - DAY)) to -= DAY;
  const n = Math.max(0, Math.round((to - from) / DAY)), i0 = Math.round((from - a.from) / DAY), j0 = Math.round((from - b.from) / DAY);
  const o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), c = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const i = i0 + k, j = j0 + k; if (k && lacks.has(from + k * DAY)) { o[k] = h[k] = l[k] = c[k] = c[k - 1]!; continue; }
    const close = c[k] = a.c[i]! / b.c[j]!, open = o[k] = how !== 'closes' ? a.o[i]! / b.o[j]! : k ? c[k - 1]! : close;
    const [high, low] = how === 'closes' ? [open, close] : how === 'with' ? [a.h[i]! / b.h[j]!, a.l[i]! / b.l[j]!] : [a.h[i]! / b.l[j]!, a.l[i]! / b.h[j]!];
    h[k] = Math.max(open, close, high, low); l[k] = Math.min(open, close, high, low);
  }
  return { from, n, o, h, l, c, v: a.v.slice(i0, i0 + n), sides: [a, b] };
}
const NONE: ReadonlySet<number> = new Set();
/** The file of a pair, from the two's own: its sources are those of either that reach into its days. */
export function pairFile(a: PriceFile, b: PriceFile, how: Beside = 'with'): PriceFile | null {
  const lacks = a.lacks || b.lacks ? new Set([...a.lacks ?? [], ...b.lacks ?? []]) : undefined, days = divided(a.days, b.days, how, lacks); if (days.n < 2) return null;
  return { coin: `${a.coin}/${b.coin}`, days, parts: [a, b].flatMap(f => partsWithin(f.parts, days.from)).sort((p, q) => p.from - q.from), decimals: 10, cut: new Map() };
}
/** The sources that reach past a day, each from that day on at the earliest. */
export const partsWithin = (all: readonly Part[], from: number): Part[] => all.filter((p, i) => (all.slice(i + 1).find(q => q.of === p.of)?.from ?? Infinity) > from).map(p => ({ ...p, from: Math.max(p.from, from) }));
