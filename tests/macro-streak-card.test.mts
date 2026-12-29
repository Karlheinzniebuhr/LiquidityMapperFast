// What the card of a line over the price says (macro/streak-card.ts), with a made-up price: under way, over, back for a while, long ago, never.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import type { ChartMark } from '../src/app/macro/chart.ts';
import { markSays, pressSays, streakSays, type Asked, type Press } from '../src/app/macro/streak-card.ts';
import { streakOn } from '../src/app/macro/streaks.ts';

/** Days above (+) and below (−) a line at 0, from lengths. */
const days = (...runs: number[]): Float64Array => Float64Array.from(runs.flatMap(k => Array.from({ length: Math.abs(k) }, () => Math.sign(k))));
const from = Date.UTC(2015, 0, 1), chart = (n: number): Days => { const c = new Float64Array(n); return { from, n, o: c, h: c, l: c, c, v: c }; };
const ask = (r: Float64Array, side: 'below' | 'above', day: number, level: string | null = null): Asked => ({ id: 'a', at: null, day, name: 'A line', color: '#123456', said: '$1,000', level, streak: streakOn(i => r[i]!, () => 0, side, day, r.length), days: chart(r.length), touch: false, x: 0, y: 0, under: false });
const told = (q: Asked): string[] => streakSays(q).map(l => `${l.label ?? ''}|${l.text}`), bars = (q: Asked) => streakSays(q).filter(l => l.bar);

test('a day in a stretch that is over: the days so far of all of them, the times before under it, and what is usual', () => {
  const r = days(20, -50, 100, -12, 100, -200, 100, -80, 300), day = 20 + 50 + 100 + 12 + 100 + 200 + 100 + 19, q = ask(r, 'below', day);
  assert.deepEqual(told(q), ['A line|$1,000', '|Below this line: day 20 of 80', 'Aug 2016|80', 'Oct 2015|200', 'Jun 2015|12', 'Jan 2015|50', '|Earlier times: 3, typically 50 days']);
  const [own, ...rest] = bars(q); assert.deepEqual(own!.bar, { to: 0.1, on: 0.4, at: 0.1, ink: '#123456', dim: false }); assert.deepEqual(rest.map(l => l.bar), [{ to: 1, at: 0.1 }, { to: 0.06, at: 0.1 }, { to: 0.25, at: 0.1 }]);
  assert.equal(told(ask(r, 'below', day + 60))[1], '|Below this line: day 80 (last)');
});

test('one that has not ended says so, and has no outline on its last day', () => {
  const r = days(20, -50, 100, -9), q = ask(r, 'below', r.length - 1); assert.deepEqual(told(q), ['A line|$1,000', '|Below this line: day 9 (still going)', 'Jun 2015|9', 'Jan 2015|50']); assert.equal(bars(q)[0]!.bar!.on, bars(q)[0]!.bar!.to);
  assert.equal(told(ask(r, 'below', r.length - 4))[1], '|Below this line: day 6 of 9 so far');
});

test('back on the other side it is still open for a month; after that the last day is told', () => {
  const r = days(20, -50, 100), back = ask(r, 'below', 70 + 12); assert.deepEqual(told(back), ['A line|$1,000', '|Back above this line: day 13', '2015|50', '|It counts as over after 30 days in a row.']); assert.equal(bars(back)[0]!.bar!.dim, true);
  assert.deepEqual(told(ask(r, 'below', 70 + 40)), ['A line|$1,000', '|Last below this line: Mar 11, 2015', '2015|50']); assert.equal(from + 69 * DAY, Date.UTC(2015, 2, 11));
});

test('over a high line it is the other way round, and a line never reached says so', () => {
  assert.deepEqual(told(ask(days(-20, 8, -40, 7, -60), 'above', 70)), ['A line|$1,000', '|Above this line: day 3 of 7', 'Mar 2015|7', 'Jan 2015|8']);
  assert.deepEqual(told(ask(days(-60), 'above', 30)), ['A line|$1,000', '|Never closed above this line before.']); assert.deepEqual(told(ask(days(60), 'below', 30)).slice(1), ['|Never closed below this line before.']);
});

test('in a strip the level is named, and the first time is said to be one', () => {
  assert.deepEqual(told(ask(days(-60, 30), 'above', 65, '3.35')).slice(1), ['|Above 3.35: day 6 of 30 so far', '2015|30', '|First time above this level.']);
});

test('of many times the newest six have a bar, and the longest of all is named', () => {
  const r = days(5, ...[10, 20, 30, 40, 50, 60, 70, 400].flatMap(k => [-k, 40]), -6), q = ask(r, 'below', r.length - 1), last = told(q).at(-1);
  assert.equal(bars(q).length, 7); assert.equal(last, '|Earlier times: 8, typically 45 days, longest 400');
});

test('the price on the day pointed at stands under the line’s, with how far it is from it; a strip’s level has none to be far from', () => {
  const q = ask(days(20, -50, 100, -9), 'below', 175), c = Float64Array.from(q.days.c, () => 710), priced: Asked = { ...q, days: { ...q.days, c } }, second = (more: Partial<Asked>): string => told({ ...priced, ...more })[1]!.replace(/\s/g, ' ');
  assert.equal(second({ off: -0.29 }), 'Jun 25, 2015|$710.0 · −29 %'); assert.equal(second({ level: '3.35' }), 'Jun 25, 2015|$710.0');
});
test('stretches of one year are told apart by their months, all of them then', () => {
  assert.deepEqual(bars(ask(days(20, -50, 100, -9), 'below', 178)).map(l => l.label), ['2015', '2015'].map((_, i) => i ? 'Jan 2015' : 'Jun 2015')); assert.deepEqual(bars(ask(days(20, -50, 400, -9), 'below', 475)).map(l => l.label), ['2016', '2015']);
});

test('a mark of the chart’s own says what it stands for: the ring where a rule was published, and the days a reading was at its highest or lowest', () => {
  const mark = (more: Partial<ChartMark>): string[] => markSays({ kind: 'high', id: 'a', name: 'A reading', color: '#123456', day: 4, x: 0, y: 0, said: '7.24', place: 0.973, early: false, ...more }, 'Dec 7, 2017', 'October 2018', '$17,000').map(l => `${l.label ?? ''}|${l.text}`.replace(/\s/g, ' '));
  assert.deepEqual(mark({}), ['A reading|7.24', 'Dec 7, 2017|$17,000', '|In its highest 5 % so far', '|higher than 97 % of the days before']); assert.deepEqual(mark({ kind: 'low', place: 0.012, early: true }), ['A reading|7.24', 'Dec 7, 2017|$17,000', '|In its lowest 5 % so far', '|higher than 1.2 % of the days before', '|Before the rule was published']);
  assert.deepEqual(mark({ kind: 'born', said: '', place: NaN }), ['A reading|', 'Published|October 2018', '|What is faint on the chart and dashed on its gauge came before that day. The rule was made knowing that past.']);
});

test('what a press on it does stands last, after a rule, in a finger’s words or a mouse’s; where it does nothing there is no such line', () => {
  const q = ask(days(-60, 30), 'above', 65, '3.35'), last = (press: Press, touch = false) => streakSays({ ...q, touch }, press).at(-1)!; assert.deepEqual(streakSays(q, null), streakSays(q));
  assert.deepEqual([last('see'), last('hide'), last('see', true), last('hide', true), last({ what: 'Fell below it', n: 1, day: 'Aug 3, 2018' }), last({ what: 'Fell below it', n: 4, day: 'Aug 3, 2018' }, true)].map(l => l.text), ['Press to see what followed earlier times', 'Press to hide what followed', 'Tap again to see what followed earlier times', 'Tap again to hide what followed', 'Press to see what followed, drawn from Aug 3, 2018', 'Tap again to see what followed, drawn from Aug 3, 2018']); assert.equal(last('see').rule, true); assert.deepEqual(pressSays({ what: 'Fell below it', n: 4, day: 'Aug 3, 2018' }, false).map(l => l.text), ['Fell below it · 4 earlier times', 'Press to see what followed, drawn from Aug 3, 2018']);
});
