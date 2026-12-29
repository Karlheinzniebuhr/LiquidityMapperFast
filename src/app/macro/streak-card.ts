import { HoverCard } from '../hovercard.ts';
import { t, tn } from '../i18n.ts';
import type { InfoLine } from '../infobox.ts';
import { DAY, type Days } from './candles.ts';
import type { ChartMark } from './chart.ts';
import { changeText, dayWords, macroPrice, monthWords, shareText } from './dates.ts';
import { BACK, middleOf, type Streak } from './streaks.ts';

/** What the pointer rests on: a line over the price, or a level across a strip, with how long the price or the reading had stayed beyond it by the day pointed at. */
export interface Asked {
  readonly name: string; readonly color: string;
  /** What it stood at that day, in words: the line's price, or the strip's reading; and the level's own, null for a line over the price, which is "this line". */
  readonly said: string; readonly level: string | null;
  readonly streak: Streak; readonly days: Days; readonly touch: boolean;
  /** Of a line over the price: how far the price was from it on that day, as a growth. */
  readonly off?: number;
  /** The line's id on the chart or the strip's, the level as a reading (null for a line), and the day pointed at: what a press on it is told (followed-view.ts). */
  readonly id: string; readonly at: number | null; readonly day: number;
  /** Where it is on the chart (px), and whether the card goes under that: on the side of a line where the price is not. */
  readonly x: number; readonly y: number; readonly under: boolean;
}
/** The most earlier stretches that get a bar of their own, the newest. */
const ROWS = 6;

/**
 * The card's lines: the price on the day, and over a line how far from it; how long it has been beyond the line, as a bar that fills day by day, and under it a bar for each time before, on one scale. The
 * hairline from the end of the first runs through the others: a bar it cuts lasted longer. Of a stretch that is over, what came after the day is outlined.
 * Last, what a press on it does.
 */
export function streakSays(q: Asked, press: Press = null): InfoLine[] {
  const { side, now, before, last } = q.streak, low = side === 'below', price = q.days.c[q.day]!, yearOf = (day: number): number => new Date(q.days.from + day * DAY).getUTCFullYear(), out: InfoLine[] = [{ label: q.name, text: q.said, bold: true, ink: q.color }, ...(price > 0 ? [{ label: dayWords(q.days.from + q.day * DAY), text: `${macroPrice(price)}${q.off === undefined ? '' : ` · ${changeText(q.off)}`}` }] : [])];
  const where = q.level === null ? low ? t('Below this line') : t('Above this line') : low ? t('Below {level}', { level: q.level }) : t('Above {level}', { level: q.level });
  if (now && now.back) out.push({ text: t('{where}: day {n}', { where: low ? t('Back above this line') : t('Back below this line'), n: now.back }) });
  else if (now) out.push({ text: now.all === now.days ? now.over ? t('{where}: day {n} (last)', { where, n: now.days }) : t('{where}: day {n} (still going)', { where, n: now.days }) : now.over ? t('{where}: day {n} of {all}', { where, n: now.days, all: now.all }) : t('{where}: day {n} of {all} so far', { where, n: now.days, all: now.all }) });
  else out.push({ text: last >= 0 ? low ? t('Last below this line: {day}', { day: dayWords(q.days.from + last * DAY) }) : t('Last above this line: {day}', { day: dayWords(q.days.from + last * DAY) }) : low ? t('Never closed below this line before.') : t('Never closed above this line before.') });
  const rows = before.slice(-ROWS).reverse(), most = Math.max(1, now?.all ?? 0, ...rows.map(s => s.days)), at = now ? now.days / most : undefined;
  // Two of one year are told apart by their months, as their lines are.
  const years = [...(now ? [now.stretch] : []), ...rows].map(s => yearOf(s.from)), twice = new Set(years).size < years.length, year = (day: number): string => twice ? monthWords(q.days.from + day * DAY) : String(yearOf(day));
  if (now) out.push({ label: year(now.stretch.from), text: String(now.all), bold: true, bar: { to: now.days / most, on: now.all / most, at, ink: q.color, dim: now.back > 0 } });
  for (const s of rows) out.push({ label: year(s.from), text: String(s.days), color: 'muted', bar: { to: s.days / most, at } });
  const lengths = before.map(s => s.days), typical = lengths.length > 2 ? middleOf(lengths) : 0;
  if (now?.back) out.push({ text: t('It counts as over after {n} days in a row.', { n: BACK }), color: 'muted' });
  else if (typical) out.push({ text: lengths.length > ROWS ? t('Earlier times: {n}, typically {typical} days, longest {longest}', { n: lengths.length, typical, longest: Math.max(...lengths) }) : t('Earlier times: {n}, typically {typical} days', { n: lengths.length, typical }), color: 'muted', wrap: true });
  else if (now && !lengths.length) out.push({ text: low ? t('First time below this level.') : t('First time above this level.'), color: 'muted' });
  out.push(...pressSays(press, q.touch)); return out;
}
/** What a press on it would do: show what followed earlier times (of which kind, how many there are, and the day it starts from), or put that away again; null where it does neither. */
export type Press = { readonly what: string; readonly n: number; readonly day: string } | 'see' | 'hide' | null;
export const pressSays = (press: Press, touch: boolean): InfoLine[] => press === null ? [] : typeof press === 'object' ? [{ text: `${press.what} · ${tn(press.n, '{n} earlier time', '{n} earlier times')}`, rule: true, wrap: true }, { text: touch ? t('Tap again to see what followed, drawn from {day}', { day: press.day }) : t('Press to see what followed, drawn from {day}', { day: press.day }) }] : [{ text: press === 'see' ? touch ? t('Tap again to see what followed earlier times') : t('Press to see what followed earlier times') : touch ? t('Tap again to hide what followed') : t('Press to hide what followed'), rule: true }];

/** What a mark of the chart's own stands for; `day`: its day, in words, `price`: the price then, and `born`: when its line's rule was published. */
export function markSays(q: ChartMark, day: string, born: string, price = ''): InfoLine[] {
  if (q.kind === 'born') return [{ label: q.name, text: '', bold: true, ink: q.color }, { label: t('Published'), text: born }, { text: t('What is faint on the chart and dashed on its gauge came before that day. The rule was made knowing that past.'), color: 'muted', wrap: true }];
  return [{ label: q.name, text: q.said, bold: true, ink: q.color }, { label: day, text: price }, { text: q.kind === 'high' ? t('In its highest 5 % so far') : t('In its lowest 5 % so far') }, { text: t('higher than {share} of the days before', { share: shareText(q.place) }), color: 'muted', wrap: true }, ...(q.early ? [{ text: t('Before the rule was published'), color: 'muted' as const }] : [])];
}

/** The card itself, beside the pointer. */
export class StreakCard {
  #card: HoverCard | null = null;
  /** `press`: what one on what is asked about does. */
  constructor(private over: HTMLElement, private press: (q: Asked) => Press = () => null) {}
  show(q: Asked | null): void { if (q) this.tell(streakSays(q, this.press(q)), q, q.under); else this.#card?.hide(); }
  /** The same card for what else the chart has there. */
  tell(lines: readonly InfoLine[], { x, y }: { readonly x: number; readonly y: number }, under = false): void { const box = this.over.getBoundingClientRect(); (this.#card ??= new HoverCard()).show(lines, box.left + x, box.top + y, under); }
}
