import { BACK, type ByDay, type Side } from './streaks.ts';

/**
 * What followed the earlier times: the price has crossed a line (or a reading a level), and here is where it went each time it had crossed it that way before,
 * day by day, to be laid on this time's day and price (followed-view.ts). Pure; tests/macro-followed.test.mts.
 *
 * A moment is the first day on one side after `BACK` days in a row on the other. That can be told on the day itself, whatever comes after it, and a price
 * that goes to and fro about its line for weeks makes one of them, not twenty. Those that led nowhere count like the rest: left out, only the ones that
 * lasted would be shown. Of an earlier time nothing is taken from after the day this one began, so a moment of the past shows what was known on its day.
 */
export interface Moment { readonly day: number; /** The side it went to. */ readonly to: Side }

/** The days a price has behind it before a moment counts: with fewer there is little to say of how much it moves. */
const LEAD = 180;
const sideOf = (a: number, b: number): Side | null => a < b ? 'below' : a > b ? 'above' : null;

/** Every moment of the first `n` days, both ways, the oldest first. A day without a reading is passed over. */
export function momentsOf(read: ByDay, line: ByDay, n: number): Moment[] {
  const out: Moment[] = []; let side: Side | null = null, run = 0;
  for (let i = 0; i < n; i++) {
    const to = sideOf(read(i), line(i)); if (!to) continue; if (to === side) { run++; continue; }
    if (side && run >= BACK && i >= LEAD) out.push({ day: i, to }); side = to; run = 1;
  }
  return out;
}
/** The last of them to one side, on a day or before it. */
export function momentOn(moments: readonly Moment[], day: number, to: Side): Moment | null { let on: Moment | null = null; for (const m of moments) { if (m.day > day) break; if (m.to === to) on = m; } return on; }

/** The day a moment was over: the first of `BACK` days in a row back on the side it had come from; -1 where the first `n` days do not hold that. */
export function overOn(read: ByDay, line: ByDay, m: Moment, n: number): number {
  let run = 0, first = -1; for (let i = m.day; i < n; i++) { const on = sideOf(read(i), line(i)); if (!on) continue; if (on === m.to) { run = 0; continue; } if (!run++) first = i; if (run >= BACK) return first; } return -1;
}

/** How much a price moves from one day to the next: the spread of its daily growth over the year up to a day. */
export function swingsOn(close: Float64Array, day: number): number {
  let n = 0, sum = 0, all = 0; for (let i = Math.max(1, day - 364); i <= day; i++) { const g = Math.log(close[i]! / close[i - 1]!); if (!Number.isFinite(g)) continue; n++; sum += g; all += g * g; } return n > 1 ? Math.sqrt(Math.max(0, (all - sum * sum / n) / (n - 1))) : NaN;
}

/**
 * An earlier time: the day it began; the price on each day from the one it is laid on, as a multiple of that one's (1 on the day itself); how many days
 * after that one the close was lowest and highest; and how many days after it began it was over (-1: not by the day this one began).
 */
export interface Path { readonly day: number; readonly grew: Float64Array; readonly low: number; readonly high: number; readonly over: number }
/** The most earlier times shown, the newest: more lines than these are not told apart. */
export const MOST_PATHS = 8;
export interface Asking {
  readonly read: ByDay; readonly line: ByDay; readonly close: Float64Array;
  /** How many days on, and whether each time's growth is brought to how much the price moves now; and so many days after it began each is laid on this one: 0, the day it began itself. */
  readonly days: number; readonly scaled: boolean; readonly since?: number;
}

/** The earlier times that went the same way as `at`, the oldest first, and how many there were in all. One that has no day after the one it would be laid on is not among them. */
export function pathsOf(q: Asking, moments: readonly Moment[], at: Moment): { readonly paths: readonly Path[]; readonly all: number } {
  const { close, since = 0 } = q, mine = moments.filter(m => m.to === at.to && m.day < at.day), now = q.scaled ? swingsOn(close, at.day) : 1;
  return { all: mine.length, paths: mine.filter(m => !since || at.day - m.day > since).slice(-MOST_PATHS).map(m => {
    const by = q.scaled ? now / swingsOn(close, m.day) : 1, k = Number.isFinite(by) && by > 0 ? by : 1, from = m.day + since, base = close[from]!, grew = new Float64Array(Math.min(q.days, at.day - from) + 1), end = overOn(q.read, q.line, m, at.day + 1); let low = 0, high = 0;
    for (let i = 0; i < grew.length; i++) { const p = close[from + i]!; grew[i] = p > 0 ? (p / base) ** k : grew[i - 1] ?? 1; if (grew[i]! < grew[low]!) low = i; if (grew[i]! > grew[high]!) high = i; }
    return { day: m.day, grew, low, high, over: end < 0 ? -1 : end - m.day };
  }) };
}

/** Of the times that are known so many days on, how many stood higher than they had begun, and how many lower. */
export function countOn(paths: readonly Path[], day: number): { readonly up: number; readonly down: number; readonly of: number } {
  let up = 0, down = 0, of = 0; for (const { grew } of paths) { const g = grew[day]; if (g === undefined) continue; of++; if (g > 1) up++; else if (g < 1) down++; } return { up, down, of };
}

/** The same of any day at all, from `first` on, whose price so many days on was known by the day `last`: what a count of a few times is held against. */
export function anyOn(close: Float64Array, first: number, last: number, on: number): { readonly up: number; readonly of: number } {
  let up = 0, of = 0; for (let i = first; i + on <= last; i++) { const a = close[i]!, b = close[i + on]!; if (!(a > 0) || !(b > 0)) continue; of++; if (b > a) up++; } return { up, of };
}

/**
 * The lowest and the highest multiple between two days on, for the chart's scale. One time that ran far away from all the others (more than half as far
 * again as the next, in growth) leaves the picture at the top rather than press the rest flat; and none widens it beyond `most`.
 */
export function reachOf(paths: readonly Path[], from: number, to: number, most: number): { readonly lo: number; readonly hi: number } | null {
  let lo = Infinity; const tops: number[] = [];
  for (const { grew } of paths) { let top = 0; for (let i = Math.max(0, Math.floor(from)); i <= Math.min(grew.length - 1, to); i++) { if (grew[i]! < lo) lo = grew[i]!; if (grew[i]! > top) top = grew[i]!; } if (top) tops.push(top); }
  if (!tops.length) return null; tops.sort((a, b) => b - a); const [first, next = first!] = tops, far = tops.length > 2 && Math.log(first!) > 1.5 * Math.max(0.35, Math.log(next)); return { lo, hi: Math.max(1, Math.min(most, far ? next : first!)) };
}
