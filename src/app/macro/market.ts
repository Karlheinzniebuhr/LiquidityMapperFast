import { DAY, type Days } from './candles.ts';
import type { MarketFile, PriceFile, SupplyFile } from './data.ts';
import { partsWithin } from './pair.ts';
import type { Market } from './state.ts';

/**
 * The charts of the whole market, all worked out in the page from the one file of values at each day's end (data.ts, `readMarket`), as TradingView defines
 * those of the same names:
 *  - TOTAL: what the 125 largest coins are worth together.
 *  - TOTALES: TOTAL without USDT, USDC and DAI until 18 May 2025, and without every stablecoin among the 125 since: the file has a row of those from then on.
 *  - OTHERS: TOTAL without the ten largest coins of the day. OTHERS.D: its share of TOTAL, in per cent.
 *  - USDT.D: the share of USDT; STABLES.D: that of USDT, USDC and DAI together. Each from the first day there is one of them.
 * And a coin's market cap: its price times the coins in circulation that day. Pure; tests/macro-market.test.mts.
 */
const of = (v: number): number => Number.isNaN(v) ? 0 : v;
/** One chart's value at the end of each of the file's days: NaN on a day the file lacks, and before the chart begins. */
export function valuesOf(name: Market, { n, rows: { total, others, usdt, usdc, dai, stables } }: MarketFile): Float64Array {
  const three = (i: number): number => of(usdt[i]!) + of(usdc[i]!) + of(dai[i]!), value: Record<Market, (i: number) => number> = {
    'TOTAL': i => total[i]!, 'OTHERS': i => others[i]!, 'TOTALES': i => total[i]! - (Number.isNaN(stables[i]) ? three(i) : stables[i]!),
    'OTHERS.D': i => 100 * others[i]! / total[i]!, 'USDT.D': i => 100 * usdt[i]! / total[i]!, 'STABLES.D': i => 100 * three(i) / total[i]!,
  };
  return Float64Array.from({ length: n }, (_, i) => { const v = value[name](i); return v > 0 ? v : NaN; });
}

/**
 * Candles from closes, where nobody noted down more: a day opens at the close before it, and its high and its low are the larger and the smaller of the two.
 * Weeks and months get their true range from their days. On a day that is lacking the close before it stands still and the next day's candle spans both, so
 * that a day's place is its date and nothing is told of a day that nobody knows, not even by what came after it.
 */
export function daysOfCloses(from: number, closes: Float64Array): Days {
  const first = Math.max(0, closes.findIndex(v => !Number.isNaN(v))), c = closes.slice(first), n = c.length, o = new Float64Array(n), h = new Float64Array(n), l = new Float64Array(n);
  for (let i = 0; i < n; i++) { const was = i ? c[i - 1]! : c[0]!; if (Number.isNaN(c[i])) c[i] = was; o[i] = was; h[i] = Math.max(was, c[i]!); l[i] = Math.min(was, c[i]!); }
  return { from: from + first * DAY, n, o, h, l, c, v: new Float64Array(n) };
}

/** A chart of the market as the page holds any coin's: in dollars, or in per cent. Null where there are not two days of it. */
export function marketPrices(name: Market, file: MarketFile): PriceFile | null {
  const values = valuesOf(name, file); if (values.filter(v => !Number.isNaN(v)).length < 2) return null;
  const days = daysOfCloses(file.from, values), lacks = new Set<number>(); values.forEach((v, i) => { const day = file.from + i * DAY; if (Number.isNaN(v) && day >= days.from) lacks.add(day); });
  return { coin: name, days, parts: partsWithin(file.parts, days.from), decimals: 0, cut: new Map(), ...(lacks.size ? { lacks } : {}) };
}

/** How many of a coin were in circulation on each of `n` days: NaN before the first day that is known, the last number held after the last. */
export function supplyOn({ t, coins }: { readonly t: readonly number[]; readonly coins: readonly number[] }, from: number, n: number): Float64Array {
  const out = new Float64Array(n); let k = -1;
  for (let i = 0; i < n; i++) {
    const day = from + i * DAY; while (k + 1 < t.length && t[k + 1]! <= day) k++;
    out[i] = k < 0 ? NaN : k + 1 === t.length ? coins[k]! : coins[k]! + (coins[k + 1]! - coins[k]!) * (day - t[k]!) / (t[k + 1]! - t[k]!);
  }
  return out;
}
/** A coin by its market cap: each day's candle times the coins in circulation that day, from the first day both are known. */
export function capPrices(f: PriceFile, supply: SupplyFile): PriceFile | null {
  const own = supply.of.get(f.coin), { days } = f; if (!own) return null; const many = supplyOn(own, days.from, days.n), first = many.findIndex(v => !Number.isNaN(v)); if (first < 0 || days.n - first < 2) return null;
  const times = (a: Float64Array): Float64Array => a.slice(first).map((v, i) => v * many[first + i]!), from = days.from + first * DAY;
  return { coin: f.coin, days: { from, n: days.n - first, o: times(days.o), h: times(days.h), l: times(days.l), c: times(days.c), v: days.v.slice(first) }, parts: [...partsWithin(f.parts, from), ...supply.parts.map(name => ({ name, from, of: 'supply' as const }))], decimals: 0, cut: new Map() };
}
