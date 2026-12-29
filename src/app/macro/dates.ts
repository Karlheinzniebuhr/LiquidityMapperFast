import { language, tn } from '../i18n.ts';
import { DAY, type Grain } from './candles.ts';

/**
 * Dates as the Macro view writes them. Its candles are whole days, weeks and months in UTC, as the exchanges count them, so its axis is too,
 * whatever clock the page is on: a tick stands exactly at a candle's edge. Pure; tests/macro-dates.test.mts.
 */
export interface DateTick { readonly t: number; readonly text: string; /** The start of a year among months, of a month among days: written stronger. */ readonly strong: boolean }

const formats = new Map<string, Intl.DateTimeFormat>();
function written(t: number, options: Intl.DateTimeFormatOptions): string {
  const key = `${language()}|${JSON.stringify(options)}`; let f = formats.get(key);
  if (!f) formats.set(key, f = new Intl.DateTimeFormat(language(), { ...options, timeZone: 'UTC' }));
  return f.format(t);
}
const month = (t: number): string => written(t, { month: 'short' });

/** The axis' dates between two moments, at least `minPx` apart on a plot `width` px wide. */
export function dateTicks(t0: number, t1: number, width: number, minPx = 74): DateTick[] {
  if (!(t1 > t0) || !(width > 0)) return [];
  const need = (t1 - t0) * minPx / width, out: DateTick[] = [];
  const dayStep = [1, 2, 7, 14].find(n => n * DAY >= need);
  if (dayStep) {
    // Within a month: each step counted from the first, so the month's own start is always one; none closer than half a step to the next month.
    const d = new Date(t0); let start = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
    while (start <= t1) {
      const at = new Date(start), next = Date.UTC(at.getUTCFullYear(), at.getUTCMonth() + 1, 1);
      for (let t = start; t < next; t += dayStep * DAY) if (t >= t0 && t <= t1 && next - t > dayStep * DAY * 0.6) out.push({ t, text: t === start ? (at.getUTCMonth() === 0 ? String(at.getUTCFullYear()) : month(t)) : String(new Date(t).getUTCDate()), strong: t === start });
      start = next;
    }
    return out;
  }
  const months = [1, 2, 3, 6].find(n => n * 28 * DAY >= need), first = new Date(t0).getUTCFullYear();
  if (months) {
    for (let k = first * 12 + new Date(t0).getUTCMonth(); ; k++) {
      const t = Date.UTC(Math.floor(k / 12), k % 12, 1); if (t > t1) return out;
      if (k % 12 % months === 0 && t >= t0) out.push({ t, text: k % 12 === 0 ? String(k / 12) : month(t), strong: k % 12 === 0 });
    }
  }
  // A year's four figures need less room than a month's name beside a day.
  const years = [1, 2, 4, 10, 20].find(n => n * 365 * DAY >= need * Math.min(1, 50 / minPx)) ?? 50;
  for (let y = Math.ceil(first / years) * years; ; y += years) { const t = Date.UTC(y, 0, 1); if (t > t1) return out; if (t >= t0) out.push({ t, text: String(y), strong: true }); }
}

/** Where the axis writes its dates, those left out that would run over one another or over its ends. `wide`: how many pixels some words take. */
export function placeDates(ticks: readonly DateTick[], xOf: (t: number) => number, wide: (text: string, strong: boolean) => number, width: number): { readonly x: number; readonly text: string; readonly strong: boolean }[] {
  const fits = (k: DateTick, text: string, strong = k.strong): boolean => { const x = xOf(k.t), half = wide(text, strong) / 2; return x - half >= 4 && x + half <= width - 4; };
  // Where no year is named, one date names it, and its month: the first of a month if one is there. Bare days could be of any month.
  const year = (k: DateTick): boolean => k.text === String(new Date(k.t).getUTCFullYear()), whole = (k: DateTick): string => new Date(k.t).getUTCDate() === 1 ? monthWords(k.t) : dayWords(k.t), able = (k: DateTick): boolean => fits(k, whole(k), true);
  const named = ticks.some(k => year(k) && fits(k, k.text)) ? undefined : ticks.find(k => k.strong && able(k)) ?? ticks.find(able), out: { x: number; text: string; strong: boolean }[] = []; let right = -Infinity;
  const from = named ? xOf(named.t) - wide(whole(named), true) / 2 : Infinity;
  for (const k of ticks) {
    const text = k === named ? whole(k) : k.text, strong = k.strong || k === named, x = xOf(k.t), half = wide(text, strong) / 2; if (!fits(k, text, strong) || x - half < right + 10 || (named && k.t < named.t && x + half > from - 10)) continue;
    out.push({ x, text, strong }); right = x + half;
  }
  return out;
}

/** A day in words: "Nov 10, 2021", as the language writes it. */
export const dayWords = (t: number): string => written(t, { year: 'numeric', month: 'short', day: 'numeric' });
/** A day short, as seen from `from`: "Nov 20" within eleven months of it, "Mar 2021" further away. */
export const nearDay = (t: number, from: number): string => written(t, Math.abs(from - t) < 335 * DAY ? { month: 'short', day: 'numeric' } : { year: 'numeric', month: 'short' });
/** Its month: "Mar 2021". */
export const monthWords = (t: number): string => written(t, { year: 'numeric', month: 'short' });
/** The candle that starts at `t` in words: its day, the week from its Monday, or its month. */
export function barWords(t: number, grain: Grain): string {
  if (grain === 'month') return written(t, { year: 'numeric', month: 'long' });
  return grain === 'day' ? written(t, { weekday: 'short', year: 'numeric', month: 'short', day: 'numeric' }) : dayWords(t);
}
/** A day as the files and addresses write it: 2021-11-10. */
export const isoDay = (t: number): string => new Date(t).toISOString().slice(0, 10);

/** A length of time in the largest unit that says it well: days under two months, months under three years, then years. */
export function lengthOf(days: number): { n: number; unit: 'day' | 'month' | 'year' } {
  const d = Math.abs(days);
  if (d < 60) return { n: Math.round(d), unit: 'day' };
  if (d < 1096) return { n: Math.round(d / 30.4375), unit: 'month' };
  return { n: Math.round(d / 36.525) / 10, unit: 'year' };
}

/** A length of time in words: "5 months". */
export function lengthWords(days: number): string {
  const { n, unit } = lengthOf(days); return unit === 'day' ? tn(n, '{n} day', '{n} days') : unit === 'month' ? tn(n, '{n} month', '{n} months') : tn(n, '{n} year', '{n} years');
}

/** What the chart's prices are counted in: dollars, or another coin they are divided by (pair.ts); prices far under a bitcoin in its hundred-millionths, as traders count them. */
interface Unit { readonly before: string; readonly after: string; readonly times: number; readonly as: Counted }
/** A price; what many coins are worth together, in millions, billions and trillions; or a share in per cent. */
export type Counted = 'price' | 'value' | 'share';
/** What figures are counted in: `by` a coin, '' nothing that has a name, null dollars; `times`: what they are multiplied by to be written so; `most`: what no figure can be over, the whole of what it is a share of. */
export interface Count { readonly by: string | null; readonly as: Counted; readonly times?: number; readonly most?: number }
const unitOf = ({ by, as, times = 1 }: Count, close: number): Unit => as === 'price' && by === 'BTC' && close < 1e-4 ? { before: '', after: '\u00a0sats', times: 1e8, as } : { before: by === null && as !== 'share' ? '$' : '', after: as === 'share' ? '\u00a0%' : by ? `\u00a0${by}` : '', times, as };
let unit = unitOf({ by: null, as: 'price' }, 1);
/** From here on prices are written in this; `close`: about how much one costs. There is one chart at a time, so one for the page. */
export function countIn(by: string | null | Count, close = 1): void { const c = typeof by === 'object' && by ? by : { by, as: 'price' as const }; unit = unitOf(c, close); most = c.most ?? Infinity; }
let most = Infinity;
/** What no figure of the chart can be over: the scale names nothing above it. */
export const mostOf = (): number => most;
/** A figure written in a count of its own, whatever the chart's is. */
export function writtenIn(count: Count, p: number): string { const was = unit; unit = unitOf(count, p); try { return macroPrice(p); } finally { unit = was; } }
/** A price written as short as it reads well over sixteen years: $0.07, $294, $3,122, $68,789; in another coin 0.0352 BTC. A sum of values: $1.77T, 2.89M BTC; a share: 12.6 %. */
export function macroPrice(p: number): string { return Number.isFinite(p) && p > 0 ? `${unit.before}${unit.as === 'value' ? large(p * unit.times, 3, true) : unit.as === 'share' ? percent(p * unit.times) : barePrice(p)}${unit.after}` : '–'; }
/** An amount in the largest of thousands, millions, billions and trillions, to so many figures; `whole`: with the noughts at its end, so that figures in a row are as long. */
function large(v: number, figures: number, whole = false): string {
  const r = Number(v.toPrecision(figures)), [k, u] = r >= 1e12 ? [1e12, 'T'] as const : r >= 1e9 ? [1e9, 'B'] as const : r >= 1e6 ? [1e6, 'M'] as const : r >= 1e3 ? [1e3, 'K'] as const : [1, ''] as const, text = (r / k).toPrecision(figures); return `${whole && !text.includes('e') ? text : String(Number(text))}${u}`;
}
const percent = (p: number): string => numbers(p >= 10 ? 1 : p >= 1 ? 2 : Math.min(6, Math.ceil(-Math.log10(p)) + 1)).format(p);
/** The same without what it is counted in, for the axis; a sum with the one figure more that its file has, a share with its sign. */
export function barePrice(price: number): string {
  const p = price * unit.times; if (!Number.isFinite(p) || !(p > 0)) return '–'; if (unit.as !== 'price') return unit.as === 'value' ? large(p, 4) : `${percent(p)}${unit.after}`;
  return numbers(p >= 1000 ? 0 : p >= 100 ? 1 : p >= 1 ? 2 : Math.min(10, Math.ceil(-Math.log10(p)) + 2)).format(p);
}
/** A price of the axis standing alone, without a coin's name: $20K. */
export const levelPrice = (p: number): string => `${unit.before}${axisPrice(p)}`;
const fixed: Intl.NumberFormat[] = [];
const numbers = (decimals: number): Intl.NumberFormat => fixed[decimals] ??= new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
/** An axis price: no more decimals than the step between its lines needs; `slim`: for a phone's narrow axis, in thousands from the first on, to three figures. */
export function axisPrice(price: number, slim = false): string {
  const p = price * unit.times; if (unit.as === 'share') return `${Number(p.toPrecision(slim ? 3 : 4))}${slim ? '' : '\u00a0'}%`; if (unit.as === 'value') return large(p, slim ? 3 : 4);
  if (p >= 1e6) return `${Number((p / 1e6).toPrecision(3))}M`;
  if (slim && p >= 1000) return `${Number((p / 1e3).toPrecision(3))}K`;
  if (p >= 10_000) return `${Number((p / 1e3).toPrecision(4))}K`;
  if (p >= 1) return numbers(Number.isInteger(Number(p.toFixed(6))) ? 0 : p < 10 ? 2 : p < 100 ? 1 : 0).format(p);
  return p < 1e-6 ? numbers(10).format(p) : String(Number(p.toPrecision(3)));
}
/** A multiple: ×0.82, ×4, ×23.4, ×180. */
export const multipleText = (k: number): string => !Number.isFinite(k) ? '–' : `×${k >= 100 ? numbers(0).format(k) : String(Number(k.toPrecision(3)))}`;
/** Where a price came to, and how far that is from the one it is counted from. */
export const movedTo = (from: number, to: number): string => `${macroPrice(to)} · ${changeText(to / from - 1)}`;
/** A share as a signed percentage without needless digits: +1,240 %, −77 %, +3.4 %. */
export function changeText(share: number): string {
  if (!Number.isFinite(share)) return '–';
  if (Math.abs(share) < 0.0005) return '0\u00a0%';
  // A fall never reads as the whole of it: down 99.93 % is not down 100 %.
  const a = share < 0 && share > -1 && share < -0.995 ? 100 - Math.max(0.05, (1 + share) * 100) : Math.abs(share) * 100; if (share < 0 && a >= 99.5 && a < 100) return `−${numbers(1).format(Math.min(99.9, a))}\u00a0%`; return `${share >= 0 ? '+' : '−'}${numbers(a >= 100 ? 0 : a >= 10 ? 0 : 1).format(a)}\u00a0%`;
}
/**
 * How far a price is from the current one, which it is `k` times, as people say it: +100 %, −50 %; with `times` (a log scale) from ten times on ×10 and from
 * a thousandth down ÷1,000, where per cents are only noughts and nines. `tick`: a round figure of the axis, without needless digits. `slim`: for a phone's axis.
 */
export function awayText(k: number, times: boolean, tick = false, slim = false): string {
  if (!(k > 0) || !Number.isFinite(k)) return '–'; const short = (v: number): string => v >= 9999.5 ? large(v, 3) : numbers(v >= 100 || Math.abs(v - Math.round(v)) < 0.005 ? 0 : 1).format(v);
  if (times && k > 9.9995) return `×${short(k)}`; if (times && k < 0.0010005) return `÷${short(1 / k)}`;
  const p = Number(((k - 1) * 100).toPrecision(9)), a = Math.abs(p); if (a < (tick ? 1e-7 : 0.005)) return slim ? '0%' : '0\u00a0%';
  // Near the whole of it, as many decimals as what is left needs.
  const left = k < 0.1 ? Math.max(0, 1 - Math.floor(Math.log10(k * 100))) : 0, d = Math.min(8, Math.max(left, tick ? a < 1 ? 4 : 2 : a < 1 ? 2 : a < 100 ? 1 : 0)), text = tick || slim ? Number(a.toFixed(slim && !tick ? left : d)).toLocaleString('en-US', { maximumFractionDigits: d }) : numbers(d).format(a);
  return `${p < 0 ? '−' : '+'}${text}${slim ? '' : '\u00a0'}%`;
}
/** A share in per cent, with one decimal where it is `fine`. */
export const shareAs = (share: number, fine: boolean): string => !Number.isFinite(share) ? '–' : `${numbers(fine ? 1 : 0).format(share * 100)}\u00a0%`;
export const shareText = (share: number): string => shareAs(share, share * 100 < 10 && share !== 0);
/** An amount of coins: 0.4, 812, 34.9K, 1.52M. */
export function coinsText(n: number): string {
  if (!Number.isFinite(n)) return '–';
  const a = Math.abs(n);
  return a >= 1e6 ? `${Number((n / 1e6).toPrecision(a >= 1e7 ? 4 : 3))}M` : a >= 1e3 ? `${Number((n / 1e3).toPrecision(3))}K` : String(Number(n.toPrecision(3)));
}
