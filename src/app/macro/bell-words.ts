import { t } from '../i18n.ts';
import { quietOf, type End, type Past, type Rang } from './bells.ts';
import { DAY } from './candles.ts';
import { dayWords, lengthWords } from './dates.ts';
import { BACK } from './streaks.ts';

/** What the bells say, in words: when one rings, when it did and when it will next. tests/macro-bell-watch.test.mts. */

/** When a bell rings, with the days it asks for before: whole, and as short as a phone has room for. */
export const whenRings = (end: End, n: number): string => end === 'high' ? t('rings when a day ends above {n} after {days} days in a row below', { n, days: BACK }) : t('rings when a day ends below {n} after {days} days in a row above', { n, days: BACK });
export const whenShort = (end: End, n: number): string => end === 'high' ? t('above {n} after {days} days below', { n, days: BACK }) : t('below {n} after {days} days above', { n, days: BACK });

const read = (v: number): string => String(Number(v.toFixed(1)));
/** What a ring was: the reading of its day, and that it had been on the other side for so long. */
export function rangSays(r: Rang): string {
  const v = { read: read(r.read), line: r.line, n: BACK }; return r.end === 'high' ? t('All signals ended the day at {read}, above {line} for the first time in more than {n} days.', v) : t('All signals ended the day at {read}, below {line} for the first time in more than {n} days.', v);
}
/** A ring with its day before it. */
export const rangOn = (r: Rang): string => `${dayWords(Date.parse(r.day))}: ${rangSays(r)}`;

/** Whether a bell can ring next, or from when on; where it can, the longest it has been silent, since that is what most of its days are. `from`: the start of the first day the record counts from. */
export function standSays(end: End, p: Past, from: number): string {
  const day = (d: number): string => dayWords(from + d * DAY), { stand } = p;
  if (stand.kind === 'past') { const v = { day: day(stand.since), n: BACK }; return end === 'high' ? t('Above the line since {day}. It can ring again after {n} days in a row below.', v) : t('Below the line since {day}. It can ring again after {n} days in a row above.', v); }
  if (stand.kind === 'back') return t('It can ring again from {day}.', { day: day(stand.again) }); return p.rings.length ? t('Longest silence so far: {length}.', { length: lengthWords(quietOf(p)) }) : '';
}
