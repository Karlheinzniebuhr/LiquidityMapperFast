// What a great high or low and a halving say when they are pointed at (macro/turn-card.ts), over made-up days.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import { HALVINGS } from '../src/app/macro/fold.ts';
import { cameFrom, halvingSays, turnSays } from '../src/app/macro/turn-card.ts';
import { turnsOf, type Turn } from '../src/app/macro/turns.ts';

const from = Date.UTC(2020, 0, 1), chart = (c: number[], at = from): Days => { const q = Float64Array.from(c); return { from: at, n: q.length, o: q, h: q, l: q, c: q, v: q }; };
/** From one price to the next by equal steps, a number of days each. */
const way = (first: number, ...legs: [to: number, days: number][]): number[] => legs.reduce<number[]>((out, [to, n]) => { const a = out.at(-1)!; return [...out, ...Array.from({ length: n }, (_, i) => a + (to - a) * (i + 1) / n)]; }, [first]);
const told = (lines: ReturnType<typeof turnSays>): string[] => lines.map(l => `${l.label ?? ''}|${l.text}`.replace(/\s/g, ' '));
const PATH = way(100, [400, 60], [100, 90], [300, 40], [500, 50], [200, 30]), DAYS = chart(PATH), TURNS = turnsOf(DAYS, 0.35), at = (day: number): Turn => TURNS.find(q => q.day === day)!;

test('a low is told from the highest price before it, with the days it took and when the price was back above that', () => {
  assert.deepEqual(told(turnSays(DAYS, at(150), TURNS)), ['Great low · May 30, 2020|$100.0', 'From $400.0 on Mar 1, 2020|−75 %', 'It took|90 days', 'Back above $400.0|Aug 4, 2020', 'Now|$200.0 · +100 %']);
  assert.deepEqual(turnSays(DAYS, at(150), TURNS).map(l => l.color), [undefined, 'sell', undefined, undefined, 'buy']);
});
test('a high is told from the great low before it, and says that its price has not been reached again so far', () => {
  assert.deepEqual(told(turnSays(DAYS, at(240), TURNS)), ['Great high · Aug 28, 2020|$500.0', 'From $100.0 on May 30, 2020|+400 %', 'It took|90 days', 'Back above $500.0|not yet', 'Now|$200.0 · −60 %']); assert.equal(turnSays(DAYS, at(240), TURNS)[1]!.color, 'buy');
  assert.equal(told(turnSays(DAYS, at(60), TURNS)).at(-2), 'Back above $400.0|Aug 4, 2020');
});
test('with nothing before it a turn has its day and price alone', () => {
  const first: Turn = { day: 0, side: 'low', p: 100, size: 1 }; assert.equal(cameFrom(DAYS, first, TURNS), null); assert.deepEqual(told(turnSays(DAYS, first, TURNS)), ['Great low · Jan 1, 2020|$100.0', 'Now|$200.0 · +100 %']);
  const high = at(60); assert.deepEqual(told(turnSays(DAYS, high, TURNS.filter(q => q.day >= 60))), ['Great high · Mar 1, 2020|$400.0', 'Back above $400.0|Aug 4, 2020', 'Now|$200.0 · −50 %']);
});
test('what a low is told from is what its share on the chart is counted from', () => { const q = at(150), was = cameFrom(DAYS, q, TURNS)!; assert.equal(was.p, Math.max(...PATH.slice(0, 150))); assert.equal(was.day, 60); });
test('a halving has its day’s price, what a block pays, and the price a year later, or now while that year is not over', () => {
  const day = HALVINGS[2]!, whole = chart(way(100, [300, 131], [600, 365], [500, 10]), Date.UTC(2020, 0, 1)); assert.equal((day - whole.from) / DAY, 131);
  assert.deepEqual(told(halvingSays(whole, day)), ['Halving · May 11, 2020|$300.0', 'Paid to miners per block|12.5 → 6.25 BTC', 'A year later|$600.0 · +100 %']);
  assert.deepEqual(told(halvingSays(chart(way(100, [300, 131], [150, 30])), day)).at(-1), 'Now|$150.0 · −50 %'); assert.deepEqual(told(halvingSays(chart(way(100, [300, 131])), day)), ['Halving · May 11, 2020|$300.0', 'Paid to miners per block|12.5 → 6.25 BTC'], 'on the day itself');
  assert.deepEqual(told(halvingSays(chart(way(100, [300, 20])), day)), ['|Halving · May 11, 2020', 'Paid to miners per block|12.5 → 6.25 BTC'], 'with the chart cut before it');
  assert.deepEqual(HALVINGS.map(q => told(halvingSays(whole, q))[1]), ['50 → 25', '25 → 12.5', '12.5 → 6.25', '6.25 → 3.125'].map(q => `Paid to miners per block|${q} BTC`));
});
