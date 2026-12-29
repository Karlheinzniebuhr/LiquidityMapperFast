import { DAY } from './candles.ts';
import { isoDay } from './dates.ts';
import { lastOf } from './math.ts';
import { BACK, isBeyond, stretchesOf } from './streaks.ts';

/**
 * Bells on the Macro chart (Bitcoin): one on each of the two lines drawn across the reading of all signals. A bell rings for a finished day that closed past
 * its line after `BACK` days in a row on the other side, which is where a stretch of the day counts begins (streaks.ts), so the two always agree.
 *
 * A bell is kept without a word of any language and whole in itself: where it rings, and the first day it can ring for. Whoever has the day's readings can
 * judge it. Pure; tests/macro-bells.test.mts.
 */
export type End = 'high' | 'low';
/** In the order they are listed. */
export const ENDS: readonly End[] = ['high', 'low'];

export interface Bells {
  /** Where the two lines stand on the scale of all signals, in whole hundredths. They keep their place while their bells are off. */
  readonly high: number; readonly low: number;
  /** The bells that are on, each with the first day it can ring for (UTC, as 2026-12-24): on days before it only would have. */
  readonly on: Readonly<Partial<Record<End, string>>>;
}
export const BELLS_OFF: Bells = { high: 80, low: 20, on: {} };
/** How far each line can be moved, in hundredths. Neither comes near the middle, where the reading passes again and again and a ring would say nothing. */
export const REACH: Readonly<Record<End, readonly [number, number]>> = { high: [60, 98], low: [2, 40] };

const whole = (v: unknown, [lo, hi]: readonly [number, number], or: number): number => typeof v === 'number' && Number.isInteger(v) && v >= lo && v <= hi ? v : or;
/** Bells from storage, read field by field like all settings: what is missing or cannot be is as on a first visit. */
export function readBells(saved: unknown): Bells {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>, o = (s.on && typeof s.on === 'object' ? s.on : {}) as Record<string, unknown>, on: Partial<Record<End, string>> = {};
  for (const end of ENDS) { const day = o[end]; if (typeof day === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(day) && Number.isFinite(Date.parse(day))) on[end] = day; }
  return { high: whole(s.high, REACH.high, BELLS_OFF.high), low: whole(s.low, REACH.low, BELLS_OFF.low), on };
}

// ---- setting them ------------------------------------------------------------------------------------------------------------------------

/** A bell on or off. It counts from the day under way: that one's close is the first that can ring. */
export function withBell(b: Bells, end: End, on: boolean, now: number): Bells { const { [end]: _, ...rest } = b.on; return { ...b, on: on ? { ...rest, [end]: isoDay(now) } : rest }; }
/** A line at another height: it stops at the ends of its reach. A bell that hangs on it counts anew from today, for it is another bell now. */
export function withLine(b: Bells, end: End, at: number, now: number): Bells {
  const [lo, hi] = REACH[end], to = Math.max(lo, Math.min(hi, Math.round(at))); if (to === b[end]) return b; const next = { ...b, [end]: to }; return b.on[end] ? withBell(next, end, true, now) : next;
}

// ---- what they did -----------------------------------------------------------------------------------------------------------------------

/** What bells are judged by, on days counted from `from`. */
export interface Figures {
  /** The start of the first day, and how many days are over: no other can ring. */
  readonly from: number; readonly n: number;
  /** The reading of all signals by day; null while it is not worked out. */
  readonly read: ArrayLike<number> | null;
}
/**
 * How a bell stands after the last day it was judged on: the next day past its line rings it; the days are past it still, since it rang; or they are back, not
 * yet for long enough, and `again` is the first day it can ring for.
 */
export type Stand = { readonly kind: 'ready' } | { readonly kind: 'past'; readonly since: number } | { readonly kind: 'back'; readonly again: number };
/** All a bell would have done and has done: the days of its rings, the oldest first; the first day it could have rung on and the last it was judged on; and how it stands. */
export interface Past { readonly rings: readonly number[]; readonly first: number; readonly until: number; readonly stand: Stand }

const firstOf = (a: ArrayLike<number>): number => { let i = 0; while (i < a.length && !Number.isFinite(a[i]!)) i++; return i; };
/** What a bell did up to the last finished day; null while its figures are not here. */
export function pastOf(end: End, b: Bells, { read, n }: Figures): Past | null {
  const until = read ? lastOf(read, n - 1)?.i ?? -1 : -1; if (!read || until < 0) return null;
  const first = firstOf(read), list = stretchesOf(isBeyond(d => read[d]!, () => b[end] / 100, end === 'high' ? 'above' : 'below'), until + 1), last = list[list.length - 1], back = last ? until - last.to : Infinity;
  // The record may begin past the line: nobody knows then of 30 days on the other side, so that stretch rang no bell.
  return { rings: list.filter(s => s.from - first >= BACK).map(s => s.from), first: first + BACK, until, stand: !last || back >= BACK ? { kind: 'ready' } : back ? { kind: 'back', again: last.to + BACK + 1 } : { kind: 'past', since: last.from } };
}
/** The longest a bell kept quiet, in days: before its first ring, between two, or since the last. */
export function quietOf(p: Past): number { let most = 0, from = p.first; for (const day of p.rings) { most = Math.max(most, day - from); from = day; } return Math.max(most, p.until - from); }

// ---- since the last look -----------------------------------------------------------------------------------------------------------------

/** A ring as it is kept until it has been read: which bell, the day, where the line stood, and what the day read (0 to 100). */
export interface Rang { readonly end: End; readonly day: string; readonly line: number; readonly read: number }
/** By bell: the last day it was judged on. */
export type Seen = Readonly<Partial<Record<End, string>>>;
/**
 * What rang on the days a bell has not been judged on yet, day by day in order; and up to where each has been judged now. A day whose figures are not all here
 * is not judged: it is held back until they are, and none is left out.
 */
export function rangSince(b: Bells, f: Figures, seen: Seen): { rang: Rang[]; seen: Seen } {
  const rang: Rang[] = [], next: Partial<Record<End, string>> = {}, dayAt = (day: string): number => Math.round((Date.parse(day) - f.from) / DAY);
  for (const end of ENDS) {
    const from = b.on[end], was = seen[end]; if (!from) continue; if (was) next[end] = was; const p = pastOf(end, b, f); if (!p) continue; const until = isoDay(f.from + p.until * DAY); if (!was || until > was) next[end] = until;
    for (const day of p.rings) if (day >= dayAt(from) && (!was || day > dayAt(was))) rang.push(rangOf(end, b, f, day));
  }
  // No day is past both lines.
  return { rang: rang.sort((x, y) => x.day < y.day ? -1 : 1), seen: next };
}
/** A ring as it is told: with the numbers of its day. */
export const rangOf = (end: End, b: Bells, f: Figures, day: number): Rang => ({ end, day: isoDay(f.from + day * DAY), line: b[end], read: Math.round(f.read![day]! * 1000) / 10 });
