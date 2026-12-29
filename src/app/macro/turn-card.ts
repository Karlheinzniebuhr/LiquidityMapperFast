import { t, tc } from '../i18n.ts';
import type { InfoLine } from '../infobox.ts';
import { DAY, type Days } from './candles.ts';
import { daysWords } from './cycle-marks.ts';
import { changeText, dayWords, macroPrice, movedTo } from './dates.ts';
import { HALVINGS } from './fold.ts';
import type { Turn } from './turns.ts';

/**
 * What the chart's own words in the price say when pointed at: a great high or low, and a halving. A turn is told from the one it came from, the same its share
 * on the chart is counted from; how long that took; and when the price was back above the high.
 */

/** Where the way into a turn began: under a low the highest price before it, before a high the last of the great lows (`turns`, by day). Null where there is none. */
export function cameFrom({ h }: Days, q: Turn, turns: readonly Turn[]): { readonly day: number; readonly p: number } | null {
  if (q.side === 'high') return turns.reduce<Turn | null>((a, o) => o.side === 'low' && o.day < q.day && (!a || o.day > a.day) ? o : a, null);
  let top = -1; for (let i = 0; i < q.day; i++) if (top < 0 || h[i]! > h[top]!) top = i; return top >= 0 && h[top]! > q.p ? { day: top, p: h[top]! } : null;
}

export function turnSays(days: Days, q: Turn, turns: readonly Turn[]): InfoLine[] {
  const last = days.c[days.n - 1]!, date = (day: number): string => dayWords(days.from + day * DAY), was = cameFrom(days, q, turns), low = q.side === 'low', high = low ? was?.p ?? 0 : q.p; let back = -1; if (high) for (let i = q.day + 1; i < days.n && back < 0; i++) if (days.h[i]! > high) back = i;
  return [{ label: `${low ? t('Great low') : t('Great high')} · ${date(q.day)}`, text: macroPrice(q.p), bold: true },
    ...(was ? [{ label: t('From {price} on {day}', { price: macroPrice(was.p), day: date(was.day) }), text: changeText(q.p / was.p - 1), color: low ? 'sell' as const : 'buy' as const }, { label: t('It took'), text: daysWords(q.day - was.day) }] : []),
    ...(high ? [{ label: t('Back above {level}', { level: macroPrice(high) }), text: back < 0 ? tc('not yet', 'a price not reached again so far') : date(back) }] : []),
    ...(q.day < days.n - 1 ? [{ label: t('Now'), text: movedTo(q.p, last), color: last >= q.p ? 'buy' as const : 'sell' as const }] : [])];
}

/** A halving: the price on its day, what a block paid before and after it, and a year later, or up to now. With the chart cut before its day, the day alone. */
export function halvingSays(days: Days, at: number): InfoLine[] {
  const day = Math.round((at - days.from) / DAY), n = HALVINGS.indexOf(at), head = `${t('Halving')} · ${dayWords(at)}`, paid = { label: t('Paid to miners per block'), text: `${50 / 2 ** n} → ${25 / 2 ** n} BTC` }; if (day < 0 || day >= days.n) return [{ text: head, bold: true }, paid];
  const over = day + 365 < days.n, end = over ? day + 365 : days.n - 1, price = days.c[day]!;
  return [{ label: head, text: macroPrice(price), bold: true }, paid, ...(end > day ? [{ label: over ? t('A year later') : t('Now'), text: movedTo(price, days.c[end]!), color: days.c[end]! >= price ? 'buy' as const : 'sell' as const }] : [])];
}
