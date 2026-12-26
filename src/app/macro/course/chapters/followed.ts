import { t, tn } from '../../../i18n.ts';
import { asked, at, flag, price, sceneOf } from '../scenes.ts';
import { brief, change, day, join, month, pct, usd } from '../say.ts';
import { AHEAD, LOWS } from '../truth.ts';
import { END, type Chapter, type Ctx, type Mark, type Scene, type Verdict } from '../types.ts';

/** "It was higher a year later every time, so it will be again." Eleven years laid over a twelfth, which went the other way; what any day did in those years; how many of the eleven lean on the same rise; a line that ends far higher, and had it all behind it when one came to it; a year that ended higher, and how far down it went first; and two times that left all the others behind after six weeks, with opposite ends. */
/** The twelfth time the gauge went over 70, the third, and the one two before the twelfth; and how long after each of the last two it is looked at. */
export const TWELFTH = '2021-11-11', THIRD = '2013-10-19', TENTH = '2020-08-01', LATER = 42;
/** The day the price went under its average of 200 weeks for the fourth time, and the last time there was by the course's day. */
export const UNDER = '2022-06-14', NOW = '2026-11-14';
/** The most lines there are at once, the newest: as in the page's own view. */
const LINES = 8;

const earlier = (days: readonly number[], on: number): number[] => days.filter(d => d < on), grew = (c: Ctx, from: number, to = from + AHEAD): number => c.T.close(to) / c.T.close(from) - 1;
/** What followed some earlier days, laid on the day and price of a later one: a line each behind the price, of which the highest and the lowest at the end say their month and what they came to. */
const fan = (c: Ctx, days: readonly number[], on: number): Mark[] => {
  const of = days.slice(-LINES), ends = of.map(d => grew(c, d)), said = (g: number): boolean => g === Math.max(...ends) || g === Math.min(...ends);
  return of.map((d, i): Mark => ({ k: 'curve', id: `fan ${d}`, of: c.T.laid(d, on), from: on, to: on + AHEAD, faint: true, ...(said(ends[i]!) ? { words: `${brief(c.T, d)} ${change(ends[i]!)}` } : {}) }));
};
/** A year after a day; the price itself up to `cut`. The frame holds the lines and leaves room for any answer, the same before it as after, so it gives nothing away. */
const year = (c: Ctx, days: readonly number[], on: string, cut: number, reach: readonly number[], marks: readonly Mark[] = []): Scene => { const i = at(c, on); return sceneOf(c, i - 120, i + AHEAD + 70, cut, [...fan(c, earlier(days, i), i), flag(c, i), ...marks], { reach }); };
/** The prices in view around each day. On the tenth, one line leaves the top: after December 2012 the price went up more than eightyfold. */
export const VIEWS = { [TWELFTH]: [8_000, 950_000], [TENTH]: [4_000, 250_000], [UNDER]: [9_000, 300_000], [THIRD]: [60, 8_000] } as const;
const hot = (c: Ctx, on: typeof TWELFTH | typeof TENTH, cut: number, marks?: readonly Mark[]): Scene => year(c, c.T.heated, on, cut, VIEWS[on], marks), cold = (c: Ctx, cut: number, marks: readonly Mark[]): Scene => year(c, c.T.sunk, UNDER, cut, VIEWS[UNDER], [{ k: 'curve', id: 'average', of: c.T.average(1400), from: at(c, UNDER) - 120, to: cut, dashed: true, words: t('average of the last 200 weeks') }, ...marks]);
/** How often a price was higher a year later, over the years of the eleven. */
export const eleven = (c: Ctx): number[] => earlier(c.T.heated, at(c, TWELFTH)), any = (c: Ctx): number => Math.round(c.T.risen(eleven(c)[0]!, at(c, TWELFTH)));
/** How many of some days came while the year after an earlier one was still under way. */
export const within = (days: readonly number[]): number => days.filter((d, i) => i > 0 && d - days[i - 1]! <= AHEAD).length;
const years = (c: Ctx, told: boolean): Scene => sceneOf(c, '2012-04-01', TWELFTH, TWELFTH, eleven(c).flatMap((d): Mark[] => [...(told ? [{ k: 'days' as const, from: d, to: d + AHEAD, tone: 'accent' as const }] : []), flag(c, d, '')]));
/** The year after the third time, seen from the day so many days in, and how many of the eleven years ended lower than on that day of theirs. */
const third = (c: Ctx, cut: number, marks: readonly Mark[]): Scene => { const i = at(c, THIRD); return sceneOf(c, i - 60, i + AHEAD + 40, cut, [flag(c, i), ...marks], { reach: VIEWS[THIRD] }); };
export const fell = (c: Ctx): number => eleven(c).filter(d => grew(c, d + LATER, d + AHEAD) < 0).length;
/** The lowest close of the year after the fourth time, and the line its end is held in sight by. */
const lowest = (c: Ctx): number => at(c, LOWS[2022]), ended = (c: Ctx): Mark => { const i = at(c, UNDER); return { k: 'line', price: c.T.close(i + AHEAD), words: `${usd(c.T.close(i + AHEAD))} · ${change(grew(c, i))}`, dashed: true }; };
/** For how many days the price stayed under its average, by the page's own count. */
export const stayed = (c: Ctx, d: number): number => c.T.backOver(d) - d;

export const chapter: Chapter = {
  id: 'followed', belief: () => t('The price was higher a year later every time, so it will be again.'), first: 'twelfth',
  about: () => t('It’s easy to lay past price lines over today’s chart. What can they really tell you?'),
  needs: {},
  questions: {
    twelfth: {
      lead: c => t('On {day}, a gauge called the weekly RSI rose above {n} after at least a month below. All eleven times before, the price was higher a year later. The thin lines show the latest eight of those years, all starting at that day’s price of {price}.', { day: day(c.T, at(c, TWELFTH)), n: 70, price: price(c, TWELFTH) }),
      ask: () => t('Where was the price a year after the twelfth time?'),
      control: () => ({ do: 'price', lo: 6_000, hi: 700_000 }), scene: c => hot(c, TWELFTH, at(c, TWELFTH), [asked(c, at(c, TWELFTH) + AHEAD)]),
      judge(a, c) {
        const i = at(c, TWELFTH), start = c.T.close(i), p = c.T.close(i + AHEAD), w = { p: usd(p), f: pct(p / start - 1) }, shown = { next: 'any', look: hot(c, TWELFTH, i + AHEAD, [flag(c, i + AHEAD, `${usd(p)} · ${change(p / start - 1)}`, 'loss')]) }, least = start * (1 + Math.min(...earlier(c.T.heated, i).slice(-LINES).map(d => grew(c, d))));
        if (a.kind !== 'price') return { tag: 'dk', ...shown, say: t('It was {p}, {f} % lower. Eleven out of eleven hadn’t said a word about the twelfth.', w) };
        if (a.price >= least * 0.97) return { tag: 'among the lines', ...shown, say: t('That’s where the lines would have put it. The actual price was {p}, {f} % lower, far below every one of them.', w) };
        if (a.price >= start) return { tag: 'under the lines, but higher', ...shown, say: t('More cautious than the lines, and still far too high. The price was {p}, {f} % lower.', w) };
        if (a.price > p * 1.35) return { tag: 'lower, but not enough', ...shown, say: t('Right direction, though it fell much further. It was {p}, down {f} %.', w) };
        return a.price >= p / 1.35 ? { tag: 'near', ...shown, say: t('Close: it was {p}, {f} % lower. Eleven times in a row didn’t talk you into a twelfth.', w) } : { tag: 'too low', ...shown, say: t('Not quite that low. It was {p}, still {f} % below that day’s price.', w) };
      },
    },
    any: {
      lead: c => t('Eleven out of eleven still sounds impressive. Now ignore the gauge and look at every day from {a} to {b}.', { a: month(c.T, eleven(c)[0]!), b: month(c.T, at(c, TWELFTH)) }),
      ask: () => t('Out of every 100 days, how many had a higher price a year later?'),
      control: () => ({ do: 'bar', min: 0, max: 100, says: n => t('{n} of 100 days', { n }) }), scene: c => years(c, false),
      judge(a, c) {
        const n = any(c), from = eleven(c)[0]!, to = at(c, TWELFTH), w = { n }, shown = { next: 'apart', truth: n, look: sceneOf(c, from - 60, to + AHEAD, to + AHEAD, [{ k: 'paint', tone: d => d < from || d > to ? null : c.T.higher(d) ? 'profit' : 'loss' }, { k: 'note', words: t('teal: higher a year later') }]) }, rest = t('In those years, most days would have given you a line that ended higher, with no gauge at all.');
        if (a.kind !== 'count') return { tag: 'dk', ...shown, say: join(t('{n} out of 100.', w), rest) };
        if (Math.abs(a.n - n) <= 6) return { tag: 'near', ...shown, say: join(a.n === n ? t('Yes, exactly {n}.', w) : t('Not far off, it was {n}.', w), rest) };
        return a.n < n ? { tag: 'too few', ...shown, say: join(t('More than that: {n} out of 100.', w), rest) } : { tag: 'too many', ...shown, say: t('Not quite that many: {n} out of 100. Still, nearly three in four had a higher price a year later, with no gauge at all.', w) };
      },
    },
    apart: {
      lead: () => t('Now look at the eleven themselves. Each ring marks one of those days. Picture the year after each as a shaded band on the chart.'),
      ask: () => t('How many of the eleven fell within the year after an earlier one?'),
      control: c => ({ do: 'bar', min: 0, max: eleven(c).length - 1, says: n => t('{n} of {k}', { n, k: eleven(c).length }) }), scene: c => years(c, false),
      judge(a, c) {
        const n = within(eleven(c)), w = { n }, shown = { next: 'late', truth: n, look: years(c, true) }, rest = t('Where the bands overlap, the same rise lifted several lines at once. So those eleven aren’t eleven separate cases.');
        if (a.kind !== 'count') return { tag: 'dk', ...shown, say: join(t('{n} of them.', w), rest) }; if (a.n === n) return { tag: 'exact', ...shown, say: join(t('Yes, {n}.', w), rest) };
        return a.n < n ? { tag: 'too few', ...shown, say: join(t('More than that: {n}.', w), rest) } : { tag: 'too many', ...shown, say: join(t('Not quite that many: {n}.', w), rest) };
      },
    },
    late: {
      lead: c => { const i = at(c, THIRD); return t('One of the eleven began on {day}, at {a}. A year later, the price was {f} % higher. Suppose you only arrive {n} days in, when the price is already {b}.', { day: day(c.T, i), a: price(c, i), f: pct(grew(c, i)), n: LATER, b: price(c, i + LATER) }); },
      ask: () => t('Where will the price be at the end of that year?'),
      control: () => ({ do: 'price', lo: 30, hi: 20_000 }), scene: c => { const i = at(c, THIRD); return third(c, i + LATER, [flag(c, i + LATER, `${price(c, i + LATER)} · ${change(grew(c, i, i + LATER))}`, 'profit'), asked(c, i + AHEAD)]); },
      judge(a, c) {
        const i = at(c, THIRD), now = c.T.close(i + LATER), p = c.T.close(i + AHEAD), k = fell(c), w = { p: usd(p), f: pct(p / now - 1) }, shown = { next: 'under', look: third(c, i + AHEAD, [flag(c, i + LATER, `${price(c, i + LATER)} · ${change(grew(c, i, i + LATER))}`, 'profit'), flag(c, i + AHEAD, `${usd(p)} · ${change(p / now - 1)}`, 'loss')]) };
        const rest = join(t('Nearly all of the rise had already happened.'), tn(k, 'Counted from that many days in, {n} of the eleven years ended lower.', 'Counted from that many days in, {n} of the eleven years ended lower.'));
        if (a.kind !== 'price') return { tag: 'dk', ...shown, say: join(t('At {p}, {f} % below the price when you arrived.', w), rest) }; if (a.price >= now) return { tag: 'higher still', ...shown, say: join(t('Lower, not higher: {p}, {f} % below the price when you arrived.', w), rest) };
        if (a.price > p * 1.25) return { tag: 'lower, but not enough', ...shown, say: join(t('Lower than that: {p}, {f} % below the price when you arrived.', w), rest) };
        return a.price >= p / 1.25 ? { tag: 'near', ...shown, say: join(t('Yes, at {p}: higher than on the first day, yet {f} % below the price when you arrived.', w), rest) } : { tag: 'too low', ...shown, say: join(t('Not quite that low: {p}, {f} % below the price when you arrived.', w), rest) };
      },
    },
    under: {
      lead: c => { const i = at(c, UNDER); return t('Now for another line. On {day}, the price closed at {a}, below its average over the last 200 weeks. All three times before, it was higher a year later. It was this time too, by {x} %.', { day: day(c.T, i), a: price(c, i), x: pct(grew(c, i)) }); },
      ask: () => t('How low did the price close on the way there?'),
      control: c => ({ do: 'price', lo: 3_000, hi: c.T.close(at(c, UNDER)), start: c.T.close(at(c, UNDER)) }), scene: c => cold(c, at(c, UNDER), [asked(c, at(c, UNDER) + AHEAD), ended(c)]),
      judge(a, c) {
        const i = at(c, UNDER), low = lowest(c), p = c.T.close(low), start = c.T.close(i), w = { p: usd(p), f: pct(p / start - 1), n: low - i }, [first, second, last] = earlier(c.T.sunk, i).map(d => stayed(c, d)), shown = { next: 'left', look: cold(c, i + AHEAD, [flag(c, low, `${usd(p)} · ${change(p / start - 1)}`, 'loss')]) };
        const rest = t('It stayed below that average for {n} days. The three times before, those stretches lasted {a}, {b} and {c} days.', { n: stayed(c, i), a: first!, b: second!, c: last! });
        if (a.kind !== 'price') return { tag: 'dk', ...shown, say: join(t('Down to {p}, {f} % lower, {n} days later.', w), rest) }; if (a.price > p * 1.15) return { tag: 'not low enough', ...shown, say: join(t('Lower than that: {p}, down {f} %, {n} days later.', w), rest) };
        return a.price >= p / 1.2 ? { tag: 'near', ...shown, say: join(t('Close: {p}, down {f} %, {n} days later.', w), rest) } : { tag: 'too low', ...shown, say: join(t('Not quite that low: {p}, down {f} %, {n} days later.', w), rest) };
      },
    },
    left: {
      lead: c => { const i = at(c, TENTH), j = at(c, TWELFTH); return t('Back to the weekly RSI. Six weeks after the twelfth time, the price was {f} % lower, below every earlier line. That had happened before. Starting from {a} on {day}, the price was {g} % lower six weeks later, below every earlier line too.', { f: pct(grew(c, j, j + LATER)), g: pct(grew(c, i, i + LATER)), day: day(c.T, i), a: price(c, i) }); },
      ask: () => t('Where was the price a year after that earlier day?'),
      control: () => ({ do: 'price', lo: 1_500, hi: 200_000 }), scene: c => { const i = at(c, TENTH); return hot(c, TENTH, i + LATER, [flag(c, i + LATER, change(grew(c, i, i + LATER)), 'loss'), asked(c, i + AHEAD)]); },
      judge(a, c) {
        const i = at(c, TENTH), start = c.T.close(i), p = c.T.close(i + AHEAD), w = { p: usd(p), x: pct(grew(c, i)) }, shown = { next: 'words', look: hot(c, TENTH, i + AHEAD, [flag(c, i + LATER, change(grew(c, i, i + LATER)), 'loss'), flag(c, i + AHEAD, `${usd(p)} · ${change(grew(c, i))}`, 'profit')]) }, twin = t('Both years began the same way. One ended {x} % higher, the other {f} % lower.', { x: w.x, f: pct(grew(c, at(c, TWELFTH))) });
        if (a.kind !== 'price') return { tag: 'dk', ...shown, say: join(t('At {p}, far above that day’s price.', w), twin) }; if (a.price < start) return { tag: 'lower', ...shown, say: join(t('It went the other way, to {p}.', w), twin) };
        if (a.price < p / 1.35) return { tag: 'higher, but not enough', ...shown, say: join(t('Higher, yes, and a good deal higher: {p}.', w), twin) };
        return a.price <= p * 1.35 ? { tag: 'near', ...shown, say: join(t('Close: it was {p}.', w), twin) } : { tag: 'too high', ...shown, say: join(t('Higher, though not that high: {p}.', w), twin) };
      },
    },
    words: {
      ask: () => t('Let’s revisit the sentence. Tap the words that claim too much.'),
      control: c => ({ do: 'words', parts: [
        { id: 'higher', text: t('The price was higher a year later'), far: 'no', say: t('It was, all eleven times. Still, {n} out of 100 ordinary days also had a higher price a year later.', { n: any(c) }) },
        { id: 'every', text: t('every time,'), far: 'fine', say: t('All eleven times, yes, though {n} of them fell within the year after an earlier one.', { n: within(eleven(c)) }) },
        { id: 'again', text: t('so it will be again.'), far: 'yes', say: t('The twelfth time, the price was {f} % lower. What happened before sets no rule for what comes next.', { f: pct(grew(c, at(c, TWELFTH))) }) },
      ] }),
      scene: c => hot(c, TWELFTH, at(c, TWELFTH) + AHEAD), judge: (): Verdict => ({ tag: 'done', next: END, say: '' }),
    },
  },
  end: c => t('The question is open again. On {day}, the price fell below its 200-week average, and three weeks later it was {f} % lower.', { day: day(c.T, at(c, NOW)), f: pct(grew(c, at(c, NOW), at(c, NOW) + 21)) }),
  own: () => t('Lines like these show how differently past years turned out, and how rough the ride was. None of them can tell you how this time will end.'),
  names: () => t('On this page, it’s called “What followed”: press a line on the price chart or a level in a strip. You can also start the lines from today’s price. Traders call them “analogues” or “fractals”, and talk about a small “sample size”.'),
  on: () => t('Up to now we’ve looked only at the price on the chart. Yet every coin carries its own price too, from the day it last moved.'),
};
