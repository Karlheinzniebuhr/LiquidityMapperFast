import type { Analysis } from '../script/lang/analysis.ts';
import type { BarInputs, ScriptTheme, SourceInputs } from '../script/inputs.ts';
import type { OptionValue } from '../script/types.ts';
import type { PlotOut, ScriptResult } from '../script/protocol.ts';
import { asksLog } from '../script/protocol.ts';
import { scaleIdOf } from '../script/paint.ts';
import { MACRO_NAMES, onCandles, type DailyRef } from '../script/daily.ts';
import { DAY, type Days } from './candles.ts';
import { indicator, type Made } from './catalog.ts';

/**
 * A person's script on this view's days, without a page: what a run is given, and what of its answer the chart takes. Pure, so that nothing being
 * read before its day can be checked without a browser.
 */

/** What a strip's name begins with that is a script's: it can never be an indicator's (state.ts). */
export const SCRIPT = 'script-';
export const stripId = (id: string): string => SCRIPT + id;
/** The script a strip or a line belongs to, or null. */
export const scriptOf = (id: string): string | null => id.startsWith(SCRIPT) ? id.slice(SCRIPT.length).split('|')[0]! : null;

/** The first `n` days of a history, as a script reads it: prices in dollars, the volume in coins as everywhere in scripts (this view counts it in dollars). */
export interface Asked { readonly days: Days; readonly n: number; readonly coin: string; readonly now: number; readonly theme: ScriptTheme; /** Whether a volume in dollars is known: not of a ratio, a market value or a share. */ readonly traded: boolean }
export function inputsOf({ days, n, coin, now, theme, traded }: Asked, daily: ReadonlyMap<string, ArrayLike<number> | null>): BarInputs {
  const none = (): Float64Array => new Float64Array(n).fill(NaN), first = (a: Float64Array): Float64Array => a.slice(0, n), time = Float64Array.from({ length: n }, (_, i) => days.from + i * DAY), own = Int32Array.from({ length: n }, (_, i) => i), close = first(days.c);
  // Nothing here knows who bought and who sold: not known is not none.
  const flow: SourceInputs = { vbuy: none(), vsell: none(), lbuy: none(), lsell: none(), recorded: none(), markets: 0 }, read: Record<string, Float64Array> = {};
  // The day under way is read as the last one known, also where the chart is cut at a day of the past: there, what came later is not looked at.
  for (const [key, a] of daily) if (a) read[key] = onCandles(cutTo(a, n), own);
  return { tf: DAY, time, open: first(days.o), high: first(days.h), low: first(days.l), close, volume: traded ? close.map((c, i) => days.v[i]! / c) : none(), sources: { '': flow }, forming: n > 0 && time[n - 1]! + DAY > now, theme, view: 'macro', coin, daily: read };
}
const cutTo = (a: ArrayLike<number>, n: number): ArrayLike<number> => a instanceof Float64Array ? a.subarray(0, n) : Array.prototype.slice.call(a, 0, n) as number[];

/** Another coin's days laid on this chart's, by date. */
export function onTheseDays(a: ArrayLike<number>, from: number, days: Days): Float64Array {
  const out = new Float64Array(days.n).fill(NaN), by = Math.round((days.from - from) / DAY); for (let i = Math.max(0, -by); i < days.n && i + by < a.length; i++) out[i] = a[i + by]!; return out;
}

/** The indicator a name is a line of: the further lines of one carry its name and a number. */
export const ownerOf = (name: string): string => indicator(name) ? name : name.replace(/\d$/, '');
/** What a name reads of its indicator: a line's dollars, or the figure its strip shows. */
export const seriesOf = (name: string, made: Made): Float64Array | null => MACRO_NAMES[name]?.line ? made.lines.find((l, k) => ownerOf(name) === name ? k === 0 : l.key === name)?.data ?? null : made.read;

/** The histories a coin does not have. */
export const lacking = (refs: ReadonlyMap<string, DailyRef>, has: (ref: DailyRef) => boolean): string[] => [...refs.values()].flatMap(r => r.of === 'macro' && !has(r) ? [r.name] : []);

/** The fields a plot of one value a day has, and whether it says something: not one figure all along, as a line at 70 does. */
const ONE: readonly PlotOut['kind'][] = ['line', 'area', 'baseline', 'histogram'];
const varies = (v: Float64Array): boolean => { let was = NaN; for (const x of v) { if (!Number.isFinite(x)) continue; if (Number.isFinite(was) && x !== was) return true; was = x; } return false; };
/** The plot a script is read by: what its strip says of a day, and which the strip's scale is made for. A line comes before bars, which say nothing of a day at nought. Null where it draws only shapes, or nothing that moves. */
export const mainOf = (plots: readonly PlotOut[]): PlotOut | null => { const all = plots.filter(p => ONE.includes(p.kind) && p.style.visible !== false && varies(p.fields.value!)); return all.find(p => p.kind !== 'histogram') ?? all[0] ?? null; };
/** The scale that is the strip's own, and the plots on it; the others stand on scales beside it. */
export function mainScale(plots: readonly PlotOut[], options: Readonly<Record<string, OptionValue>>): { id: string; plots: PlotOut[]; log: boolean } | null {
  const shown = plots.filter(p => p.style.visible !== false), lead = mainOf(shown) ?? shown[0]; if (!lead) return null; const id = scaleIdOf(lead, options), mine = shown.filter(p => scaleIdOf(p, options) === id); return { id, plots: mine, log: mine.some(asksLog) };
}

/** How many of a script's lines over the price have a tag on the price axis and answer the pointer: a ribbon of forty would cover it. */
export const MOST_LINES = 4;
export const priceLines = (plots: readonly PlotOut[], options: Readonly<Record<string, OptionValue>>): PlotOut[] => plots.filter(p => p.kind === 'line' && p.style.visible !== false && scaleIdOf(p, options) === 'right' && varies(p.fields.value!)).slice(0, MOST_LINES);

type Ran = Extract<ScriptResult, { ok: true }>;
/** An answer as far as day `n`. Made from more days than that, what holds for its last day alone, its levels and its table, is left out: it knew what came after. */
export function upTo(ran: Ran, had: number, n: number): Ran {
  if (n >= had) return ran; const { table: _table, ...rest } = ran;
  return { ...rest, plots: ran.plots.filter(p => p.kind !== 'level').map(p => ({ ...p, fields: Object.fromEntries(Object.entries(p.fields).map(([k, f]) => [k, f.subarray(0, n)])), colors: p.colors && p.colors.slice(0, n), ...(p.texts ? { texts: p.texts.slice(0, n) } : {}), ...(p.tips ? { tips: p.tips.slice(0, n) } : {}) })), ...(ran.candleColors ? { candleColors: ran.candleColors.slice(0, n) } : {}) };
}
