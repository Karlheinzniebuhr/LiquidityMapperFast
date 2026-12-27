import type { ByDay, Side } from './streaks.ts';

/**
 * What kind of day a day is for a line or a level, and which earlier days were of the same kind (followed-view.ts draws what followed those). There are three:
 *
 * - it crossed: the first day on one side, after so many days in a row on the other;
 * - it came back to it: once it had been clear of it, the first day near it again or across, after so many days in a row on that side. One that turned round
 *   there and went away again counts like one that went through: on the day itself nobody could tell them apart;
 * - so many days after it had crossed, and still, or again, on that side.
 *
 * Near and clear are told in its own usual move from one day to the next, over the year up to that day: 2,000 dollars were far in 2015 and are nothing now.
 * Every day is told by what was known on it, closes alone, and nothing that came later changes it. Pure; tests/macro-ways.test.mts.
 */
export type Kind = 'cross' | 'back' | 'days';
/** `side`: where it had crossed to (cross, days), or where it came back from (back); `days`: how many after it had crossed, 0 for the others. */
export interface Way { readonly kind: Kind; readonly side: Side; readonly days: number }
/** A day of a kind, and how many days in a row it had been on the side before: of a crossing on the one it came from. */
export interface Time { readonly day: number; readonly stay: number }
interface Cross extends Time { readonly to: Side }
interface Back extends Time { readonly from: Side; /** The last day before it was clear of it again. */ until: number }

/** The least days in a row it was on the side before, to choose from; fewer are a flicker. */
export const STAYS = [5, 10, 20, 30] as const;
export type Stay = (typeof STAYS)[number];
/** The days a price has behind it before a day counts: with fewer there is little to say of how much it moves. */
export const LEAD = 180;
/** Near it: within so many usual moves of a day; clear of it: further away than so many. */
const NEAR = 2, CLEAR = 4, YEAR = 365;
export const otherSide = (s: Side): Side => s === 'below' ? 'above' : 'below';
function lastOf<T>(list: readonly T[], is: (q: T) => boolean): T | undefined { for (let i = list.length - 1; i >= 0; i--) if (is(list[i]!)) return list[i]; return undefined; }
const nameOf = (s: number): Side => s < 0 ? 'below' : 'above', signOf = (s: Side): number => s === 'below' ? -1 : 1;

/** What there is to know of a reading and its line by day: the side it was on and for how many days in a row, each crossing and each way back to it. */
export class Ways {
  readonly #side: Int8Array; readonly #run: Int32Array; readonly #cross: Cross[] = []; readonly #back: Back[] = [];
  /** `log`: what doubles is as far as what halves, as with a price; otherwise the distance is the difference. */
  constructor(read: ByDay, line: ByDay, private n: number, log: boolean) {
    const side = this.#side = new Int8Array(n), run = this.#run = new Int32Array(n), sums = new Float64Array(n + 1), counts = new Int32Array(n + 1); let on = 0, days = 0, before = 0, last = NaN, clear = 0, open: Back | null = null;
    for (let i = 0; i < n; i++) {
      const a = read(i), b = line(i), gap = log ? Math.log(a / b) : a - b, step = Math.abs(gap - last), had = Number.isFinite(step); sums[i + 1] = sums[i]! + (had ? step : 0); counts[i + 1] = counts[i]! + (had ? 1 : 0);
      if (!Number.isFinite(gap)) { side[i] = on; run[i] = days; continue; } last = gap; const to = Math.sign(gap);
      // On the line itself it is still on the side it came from.
      if (to && to !== on) { if (on && i >= LEAD) this.#cross.push({ day: i, to: nameOf(to), stay: days }); before = days; on = to; days = 1; } else if (to) days++; side[i] = on; run[i] = days;
      const since = Math.max(0, i + 1 - YEAR), usual = (sums[i + 1]! - sums[since]!) / (counts[i + 1]! - counts[since]!), off = Math.abs(gap) / usual;
      if (clear && (on !== clear || off <= NEAR)) { open = { day: i, from: nameOf(clear), stay: on !== clear ? before : days, until: n - 1 }; if (i >= LEAD) this.#back.push(open); clear = 0; }
      if (off > CLEAR) { clear = on; if (open) { open.until = i - 1; open = null; } }
    }
  }
  /** For how many days in a row it had been on a side by a day, or the last time it was there; 0: never. */
  stayOn(side: Side, day: number): number { return this.#side[day] === signOf(side) ? this.#run[day]! : lastOf(this.#cross, q => q.day <= day && q.to !== side)?.stay ?? 0; }
  /** The last time it had crossed to a side by a day, flickers on the other left out. */
  began(side: Side, day: number): Time | null { return lastOf(this.#cross, q => q.day <= day && q.to === side && q.stay >= STAYS[0]) ?? null; }
  /** For how many days it has been on a side by a day since it last crossed to it, the days of a flicker on the other left out; 0: never. */
  behind(side: Side, day: number): number { const from = this.began(side, day)?.day; if (from === undefined) return this.stayOn(side, day); const s = signOf(side); let days = 0; for (let i = from; i <= day; i++) if (this.#side[i] === s) days++; return days; }
  /** Of a kind the day that belongs to a day itself: the crossing its stay began with, on the side it is on or is only just coming back from, or the way back it is still part of; -1: none. */
  mine({ kind, side }: Way, day: number): number {
    const back = lastOf(this.#back, q => q.day <= day), at = back && day <= back.until ? back : null; if (kind === 'back') return at?.from === side ? at.day : -1;
    return kind === 'cross' && (this.#side[day] === signOf(side) || at?.from === side) ? this.began(side, day)?.day ?? -1 : -1;
  }
  /** What kind of day a day was; null where it had never crossed by then. */
  on(day: number): Way | null {
    const s = this.#side[day]; if (!s) return null; const side = nameOf(s), began = this.began(side, day); if (began?.day === day) return { kind: 'cross', side, days: 0 };
    const back = lastOf(this.#back, q => q.day <= day); if (back && day <= back.until && this.behind(back.from, day) >= STAYS[0]) return { kind: 'back', side: back.from, days: 0 };
    return began ? { kind: 'days', side, days: day - began.day } : null;
  }
  /** Every day of a kind there was, the oldest first, those to come after it too, that had been at least so long on the side before. */
  times({ kind, side, days }: Way, least: number): Time[] {
    if (kind === 'back') return this.#back.filter(q => q.from === side && q.stay >= least); const mine = this.#cross.filter(q => q.to === side && q.stay >= least); if (kind === 'cross') return mine;
    return mine.flatMap(({ day, stay }) => day + days < this.n && this.#side[day + days] === signOf(side) ? [{ day: day + days, stay }] : []);
  }
  /** The longest of the stays to choose from that a day had itself behind it. */
  stay({ kind, side }: Way, day: number): Stay { const own = kind === 'back' ? this.behind(side, day) : Math.max(this.stayOn(otherSide(side), day), kind === 'days' ? this.began(side, day)?.stay ?? 0 : 0); return lastOf(STAYS, q => q <= own) ?? STAYS[0]; }
  /** Of the days up to a reach on either side, the nearest on which it crossed or came back, a crossing before a way back as near; the day itself where there is none. */
  near(day: number, reach: number): number {
    let best = day, off = reach + 0.5; for (const list of [this.#cross, this.#back]) for (const q of list) { const d = Math.abs(q.day - day); if (q.stay >= STAYS[0] && d < off) { off = d; best = q.day; } } return best;
  }
}
