import { DAY, type Days } from './candles.ts';
import type { Part, PriceFile } from './data.ts';

/**
 * One coin divided by another, from the dollar days of both: how many of the second one of the first costs. The days both have. An open is one open over the
 * other, a close one close over the other, which is within a tenth of a per cent of what the exchange's own market of such a pair says. How far it went
 * within a day two dollar days do not say: both coins mostly turn at the same hours, so the highest is taken as the high over the high, and the lowest as
 * the low over the low (on most days within half a per cent of that market, where there is one). Pure; tests/macro-pair.test.mts.
 */
export function divided(a: Days, b: Days): Days {
  const from = Math.max(a.from, b.from), n = Math.max(0, Math.round((Math.min(a.from + a.n * DAY, b.from + b.n * DAY) - from) / DAY)), i0 = Math.round((from - a.from) / DAY), j0 = Math.round((from - b.from) / DAY);
  const o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n), c = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const i = i0 + k, j = j0 + k, open = o[k] = a.o[i]! / b.o[j]!, close = c[k] = a.c[i]! / b.c[j]!, high = a.h[i]! / b.h[j]!, low = a.l[i]! / b.l[j]!;
    h[k] = Math.max(open, close, high, low); l[k] = Math.min(open, close, high, low);
  }
  return { from, n, o, h, l, c, v: a.v.slice(i0, i0 + n) };
}
/** The file of a pair, from the two coins' own: its sources are those of either that reach into its days. */
export function pairFile(a: PriceFile, b: PriceFile): PriceFile | null {
  const days = divided(a.days, b.days); if (days.n < 2) return null;
  const parts = [a, b].flatMap(({ parts: all }): Part[] => all.filter((_, i) => (all[i + 1]?.from ?? Infinity) > days.from)).map(q => ({ ...q, from: Math.max(q.from, days.from) })).sort((p, q) => p.from - q.from);
  return { coin: `${a.coin}/${b.coin}`, days, parts, decimals: 10, cut: new Map() };
}
