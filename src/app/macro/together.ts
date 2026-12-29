import { t } from '../i18n.ts';
import { INDICATORS, groupName, leansOf, type Group, type Indicator } from './catalog.ts';
import { lastOf, standing } from './math.ts';

/**
 * All the signals in one reading: how high the price stands by the indicators together. Each of them is asked for its place, the share of its own
 * days so far that read lower, turned round where a high reading says the price is low. They are averaged within their family, and the families
 * among each other: the price's own past, what the coins cost, their holders, and the miners have one vote each, however many indicators they
 * are asked through. Many of those are made from the same prices, so a plain count would be the price's opinion fourteen times over.
 *
 * Nothing in it was fitted: no weight, no window and no threshold was chosen by what it would have shown. The rule was written down on 2026-12-23,
 * before it was worked out for a single day. Bitcoin has all four families; any other coin its price alone (`juryOf`). Pure; tests/macro-together.test.mts.
 */
export const FAMILIES = ['price', 'cost', 'moves', 'miners'] as const satisfies readonly Group[];
export type Family = (typeof FAMILIES)[number];

/** Indicators that are another one under a second name (a line over the price and the price divided by it): the other votes for both. */
export const TWICE: Readonly<Record<string, string>> = { sma200d: 'mayer', realized: 'mvrv', nupl: 'mvrv', sthcost: 'sth', lthcost: 'lthmvrv', tmm: 'aviv' };

/** Whether an indicator votes, or why it does not: it says nothing of the price, it is a curve fitted to the past it would judge, or it is there already. */
export type Vote = 'votes' | 'neither' | 'curve' | 'twice';
export const voteOf = (i: Pick<Indicator, 'id' | 'group'>): Vote => leansOf(i.id) === 0 ? 'neither' : i.group === 'curves' ? 'curve' : TWICE[i.id] ? 'twice' : 'votes';
export const VOTERS: readonly Indicator[] = INDICATORS.filter(i => voteOf(i) === 'votes');
export const votersOf = (f: Family): readonly Indicator[] => VOTERS.filter(i => i.group === f);

/** Who votes on a coin, and how many of a family need a year behind them for it to vote. */
export interface Jury { readonly families: readonly Family[]; readonly voters: readonly Indicator[]; readonly least: number }
const ALL_FOUR: Jury = { families: FAMILIES, voters: VOTERS, least: 1 }, BY_PRICE: Jury = { families: ['price'], voters: votersOf('price'), least: Math.ceil(votersOf('price').length / 2) };
/**
 * Bitcoin's is all four families. No other coin's chain is read here, so theirs is the price alone: the average of its ten signals, from the day on which
 * half of them have a place. That was written down on 2026-12-28, before it was worked out for any coin.
 */
export const juryOf = (coin: string): Jury => coin === 'BTC' ? ALL_FOUR : BY_PRICE;

export interface Together {
  readonly jury: Jury;
  /** Each family's vote by day, in the order of the jury's: 0 the price stands as low as it ever has by all of its indicators, 1 as high. */
  readonly votes: readonly Float64Array[];
  /** The lowest and the highest of the families by day. */
  readonly low: Float64Array; readonly high: Float64Array;
  /** The reading: the average of the families, on the days all of them have a vote. */
  readonly read: Float64Array;
  /** Where the reading stood among all of its own days so far. */
  readonly place: Float64Array;
}

/** A series this many days behind the newest is not waited for any more. */
const BEHIND = 10;
/** Up to which day several series have all spoken, from the last day of each: one that stopped coming is left out. */
export function spokenTo(ends: readonly number[]): number { const newest = Math.max(...ends); return Math.min(...ends.filter(d => d >= newest - BEHIND)); }

/** The reading of `n` days from each voter's places (`standing` of its reading), or null while one of them is not worked out yet. */
export function together(n: number, placeOf: (id: string) => ArrayLike<number> | null | undefined, jury: Jury = ALL_FOUR): Together | null {
  const { families, voters, least } = jury, places = new Map<string, ArrayLike<number>>(); for (const i of voters) { const p = placeOf(i.id); if (!p) return null; places.set(i.id, p); }
  // The chain's figures of a day come after its price, and not all at once: a day counts from when the last of them is here, so that no needle moves for a missing one.
  const end = spokenTo(voters.map(i => lastOf(places.get(i.id)!, n - 1)?.i ?? -1)) + 1;
  const votes = families.map(f => {
    const sum = new Float64Array(n), of = new Float64Array(n);
    for (const i of votersOf(f)) { const p = places.get(i.id)!, turned = leansOf(i.id) < 0; for (let d = 0; d < end; d++) { const v = p[d]!; if (Number.isFinite(v)) { sum[d]! += turned ? 1 - v : v; of[d]!++; } } }
    return sum.map((s, d) => of[d]! >= least ? s / of[d]! : NaN);
  });
  const of = (f: (v: number[]) => number): Float64Array => Float64Array.from({ length: n }, (_, d) => f(votes.map(v => v[d]!))), read = of(v => v.reduce((s, x) => s + x, 0) / v.length);
  return { jury, votes, low: of(v => Math.min(...v)), high: of(v => Math.max(...v)), read, place: standing(read) };
}

/**
 * From where on a reading of a day is among the highest twentieth of all until then, and up to where among the lowest: the ends of the gauge's
 * scale. They are where `standing` says so, day by day. Null before a year of readings.
 */
export function edgesOn(read: ArrayLike<number>, day: number, least = 365): { readonly low: number; readonly high: number } | null {
  const seen: number[] = []; for (let d = 0; d <= day && d < read.length; d++) if (Number.isFinite(read[d]!)) seen.push(read[d]!);
  const n = seen.length; if (n < least) return null; const s = Float64Array.from(seen).sort(); return { low: s[Math.floor(0.05 * n - 0.5)]!, high: s[Math.ceil(0.95 * n - 0.5)]! };
}

/** The family that stands lowest on a day and the one that stands highest, and on what share of the days so far they stood further apart than that. */
export function spanOn(q: Together, day: number): { readonly low: Family; readonly high: Family; readonly from: number; readonly to: number; readonly closer: number } | null {
  const v = q.votes.map(x => x[day]!), from = q.low[day]!, to = q.high[day]!; if (!Number.isFinite(from + to)) return null;
  let further = 0, of = 0; for (let d = 0; d < day; d++) { const s = q.high[d]! - q.low[d]!; if (!Number.isFinite(s)) continue; of++; if (s > to - from) further++; }
  return { low: q.jury.families[v.indexOf(from)]!, high: q.jury.families[v.indexOf(to)]!, from, to, closer: of ? further / of : NaN };
}

/** The reading as its strip, its gauge and its pop-up need it: made of indicators, and so not one of them. */
export const TOGETHER = 'together';
export const ALL_SIGNALS: Indicator = {
  id: TOGETHER, group: 'price', over: false, chain: [...new Set(VOTERS.flatMap(i => i.chain))], btc: true,
  name: () => t('All signals'), short: () => t('All signals'), asks: () => t('How high does the price stand across all signals together?'),
  how: () => t('Each signal shows where it stands among all its own days so far: 0 is the lowest it has ever been, and 100 is the highest. Signals are averaged within each group, then the four groups are averaged together, so the ten signals made from the price alone count no more than the two about miners. Nothing was fitted to the past: no weights, no limits.'),
  since: { at: Date.UTC(2026, 11, 23), by: 'LiquidityMapperFast', sure: 'day' }, color: ['#1c2430', '#eef2f8'], marks: [0.5], say: hundred, make: () => ({ lines: [], read: new Float64Array(0) }),
};
/** The same of a coin whose price alone is read. */
const PRICE_SIGNALS: Indicator = {
  ...ALL_SIGNALS, chain: [], btc: false, since: { at: Date.UTC(2026, 11, 28), by: 'LiquidityMapperFast', sure: 'day' },
  how: () => t('Each signal shows where it stands among all its own days so far: 0 is the lowest it has ever been, and 100 is the highest. The reading is the plain average of the ten signals based on the price, starting on the first day when at least five of them have a year of readings. On-chain signals are available for Bitcoin only. Nothing was fitted to the past: no weights, no limits.'),
};
export const allSignals = (coin: string): Indicator => coin === 'BTC' ? ALL_SIGNALS : PRICE_SIGNALS;
/** A share as a whole number of a hundred: the scale of this reading, which has no other unit. */
export function hundred(v: number): string { return Number.isFinite(v) ? String(Math.round(v * 100)) : '–'; }
/** The votes by name; of one alone, which is the reading itself, that there are no others. */
export const votesSaid = (votes: readonly number[]): string => votes.length < 2 ? t('price signals only') : FAMILIES.map((f, i) => `${groupName(f)} ${hundred(votes[i]!)}`).join(' · ');

/** All the signals on a day: the reading, where it stood among its own days, the votes in the order of the jury's families, and whether the day is from before the rule. */
export interface AllOn { readonly day: number; readonly read: number; readonly place: number; readonly votes: readonly number[]; readonly early: boolean; /** Where its lowest and its highest twentieth begin; null before a year of readings. */ readonly ends: { readonly low: number; readonly high: number } | null }
