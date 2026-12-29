// The bells of the Macro chart (macro/bells.ts): the days each would have rung, by the rule of the day counts, and what rang since the last look.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { BELLS_OFF, REACH, pastOf, quietOf, rangSince, readBells, withBell, withLine, type Bells, type Figures } from '../src/app/macro/bells.ts';
import { DAY, daysUntil } from '../src/app/macro/candles.ts';
import { indicator, type Input } from '../src/app/macro/catalog.ts';
import { onDays, readChain, readPrices } from '../src/app/macro/data.ts';
import { isoDay } from '../src/app/macro/dates.ts';
import { standing } from '../src/app/macro/math.ts';
import { BACK, stretchesOf } from '../src/app/macro/streaks.ts';
import { VOTERS, together } from '../src/app/macro/together.ts';

const FROM = Date.UTC(2020, 0, 1), NOW = Date.UTC(2026, 11, 24, 15), day = (i: number): string => isoDay(FROM + i * DAY);
/** Readings from lengths: `[40, 0.5]` is forty days at 0.5. */
const runs = (...q: [number, number][]): Float64Array => Float64Array.from(q.flatMap(([n, v]) => Array.from({ length: n }, () => v)));
const figures = (read: ArrayLike<number> | null, n = read?.length ?? 0): Figures => ({ from: FROM, n, read });
const on = (b: Partial<Bells> = {}): Bells => ({ ...BELLS_OFF, ...b });

test('a bell rings on the first day past its line, and again only after thirty days in a row on the other side', () => {
  const read = runs([40, 0.5], [3, 0.9], [29, 0.5], [2, 0.9], [30, 0.5], [4, 0.9]), p = pastOf('high', on(), figures(read))!;
  assert.equal(BACK, 30); assert.deepEqual(p.rings, [40, 104]); assert.equal(p.first, 30); assert.equal(p.until, 107);
  assert.deepEqual(p.rings, stretchesOf(d => read[d]! > 0.8, read.length).map(s => s.from), 'where a stretch of the day counts begins');
  assert.deepEqual(pastOf('low', on(), figures(read))!.rings, []); assert.deepEqual(pastOf('low', on(), figures(read.map(v => 1 - v)))!.rings, [40, 104]);
  assert.deepEqual(pastOf('high', on(), figures(runs([40, 0.8], [5, 0.8])))!.rings, [], 'on the line is not past it');
});

test('a record that begins past the line rang no bell: nobody knows of thirty days before it', () => {
  assert.deepEqual(pastOf('high', on(), figures(runs([10, NaN], [29, 0.5], [3, 0.9], [40, 0.5], [1, 0.9])))!.rings, [82]);
  assert.deepEqual(pastOf('high', on(), figures(runs([10, NaN], [30, 0.5], [3, 0.9])))!.rings, [40]);
});

test('how it stands: the next day past the line rings it, it is past it still, or not back for long enough, with the first day it can ring for', () => {
  const read = runs([40, 0.5], [3, 0.9], [60, 0.5]), stand = (n: number) => pastOf('high', on(), figures(read, n))!.stand;
  assert.deepEqual(stand(40), { kind: 'ready' }); assert.deepEqual(stand(41), { kind: 'past', since: 40 }); assert.deepEqual(stand(43), { kind: 'past', since: 40 }); assert.deepEqual(stand(44), { kind: 'back', again: 73 }); assert.deepEqual(stand(72), { kind: 'back', again: 73 }); assert.deepEqual(stand(73), { kind: 'ready' });
  for (const [gap, rings] of [[29, 1], [30, 2]] as const) { const r = runs([40, 0.5], [3, 0.9], [gap, 0.5], [1, 0.9]); assert.equal(pastOf('high', on(), figures(r))!.rings.length, rings, `${gap} days back`); }
});

test('what a day rang never changes with what came after it', () => {
  const read = runs([40, 0.5], [3, 0.9], [29, 0.5], [2, 0.9], [30, 0.5], [4, 0.9], [50, 0.1], [40, 0.5], [2, 0.1]), all = pastOf('high', on(), figures(read))!, low = pastOf('low', on(), figures(read))!;
  for (let n = 31; n <= read.length; n++) { assert.deepEqual(pastOf('high', on(), figures(read, n))!.rings, all.rings.filter(d => d < n)); assert.deepEqual(pastOf('low', on(), figures(read, n))!.rings, low.rings.filter(d => d < n)); }
});

test('a day whose figures are not all here is held back, and not left out once they are', () => {
  const read = runs([40, 0.5], [3, 0.9]), late = read.slice(); late.fill(NaN, 40); const b = withBell(on(), 'high', true, FROM + 35 * DAY), first = rangSince(b, figures(late, 43), {});
  assert.deepEqual(first, { rang: [], seen: { high: day(39) } }); const then = rangSince(b, figures(read), first.seen); assert.deepEqual(then, { rang: [{ end: 'high', day: day(40), line: 80, read: 90 }], seen: { high: day(42) } });
  assert.deepEqual(rangSince(b, figures(read), then.seen), { rang: [], seen: then.seen }, 'told once'); assert.deepEqual(rangSince(b, figures(null), then.seen), { rang: [], seen: then.seen }, 'nothing is forgotten while there are no figures');
});

test('since the last look: every missed day in order, none from before a bell was set', () => {
  const read = runs([40, 0.5], [3, 0.9], [40, 0.5], [3, 0.1], [40, 0.5], [3, 0.9]), f = figures(read), all = on({ on: { high: day(41), low: day(0) } });
  assert.deepEqual(rangSince(all, f, {}), { rang: [{ end: 'low', day: day(83), line: 20, read: 10 }, { end: 'high', day: day(126), line: 80, read: 90 }], seen: { high: day(128), low: day(128) } }, 'the ring of day 40 was before its bell');
  assert.deepEqual(rangSince(all, f, { high: day(126), low: day(50) }).rang.map(r => r.end), ['low']);
  assert.deepEqual(rangSince(on(), f, { high: day(3) }), { rang: [], seen: {} }, 'a bell that is off is not kept count of');
});

test('the longest it kept quiet: before the first ring, between two, or since the last', () => {
  const stand = { kind: 'ready' } as const; assert.equal(quietOf({ rings: [], first: 30, until: 100, stand }), 70); assert.equal(quietOf({ rings: [40, 95], first: 30, until: 100, stand }), 55); assert.equal(quietOf({ rings: [40], first: 30, until: 140, stand }), 100);
});

test('setting them: a line moved counts from today, and stops at the ends of its reach', () => {
  const today = isoDay(NOW); let b = withBell(on(), 'high', true, NOW - 90 * DAY); assert.equal(b.on.high, isoDay(NOW - 90 * DAY)); assert.equal(withLine(b, 'high', 80.3, NOW), b, 'the same place is no change'); b = withLine(b, 'high', 85.4, NOW); assert.deepEqual([b.high, b.on.high], [85, today]);
  assert.equal(withLine(b, 'high', 4, NOW).high, REACH.high[0]); assert.equal(withLine(b, 'low', 99, NOW).low, REACH.low[1]); assert.deepEqual(withLine(on(), 'low', 12, NOW).on, {}, 'a line moved while its bell is off stays off'); assert.deepEqual(withBell(withBell(on(), 'low', true, NOW), 'low', false, NOW).on, {});
});

test('bells from storage: what is written is read as it was, and what cannot be is as on a first visit', () => {
  for (const bad of [null, undefined, 7, 'x', [], {}]) assert.deepEqual(readBells(bad), BELLS_OFF);
  const b = withBell(withLine(withBell(on(), 'low', true, NOW), 'low', 15, NOW), 'high', true, NOW); assert.deepEqual(readBells(JSON.parse(JSON.stringify(b))), b);
  assert.deepEqual(readBells({ high: 120, low: 20.5, mix: ['mvrvz'], need: 9, on: { high: 'yesterday', low: '2026-12-24', deep: '2026-12-24' } }), { ...BELLS_OFF, on: { low: '2026-12-24' } });
  assert.deepEqual(readBells({ on: { low: '2026-13-40' } }), BELLS_OFF, 'no such day');
});

test('on the real record the lines ring on the days counted before the bells were built', () => {
  const file = (path: string): unknown => JSON.parse(readFileSync(`src/app/public/macro/${path}`, 'utf8')), days = daysUntil(readPrices(file('prices/BTC.json'))!.days, Date.UTC(2023, 11, 31)), x: Input = { days, chain: id => onDays(readChain(file(`chain/${id}.json`))!, days) };
  const places = new Map(VOTERS.map(i => [i.id, standing(indicator(i.id)!.make(x).read)])), read = together(days.n, id => places.get(id))!.read, f: Figures = { from: days.from, n: days.n, read };
  const rang = (id: 'high' | 'low', at: number): string => pastOf(id, on({ [id]: at }), f)!.rings.map(d => isoDay(days.from + d * DAY)).filter(d => d >= '2012-08-13').join(' ');
  assert.equal(rang('high', 80), '2013-02-28 2013-11-05 2017-05-22 2017-08-05 2020-12-25'); assert.equal(rang('low', 20), '2014-09-18 2015-08-18 2018-11-20 2020-03-12 2022-06-13');
  assert.equal(rang('high', 85), '2013-03-20 2013-11-08 2017-08-14 2017-10-16 2021-01-02'); assert.equal(rang('low', 15), '2014-10-02 2014-12-16 2018-11-24 2022-06-16 2022-08-26');
  assert.equal(rang('high', 90), '2013-04-07 2013-11-18 2017-12-06 2021-02-20'); assert.equal(rang('low', 10), '2015-01-04 2015-04-14 2022-11-21');
  for (const id of ['high', 'low'] as const) for (const at of REACH[id]) assert.ok(pastOf(id, on({ [id]: at }), f)!.rings.length <= 12, `${id} at ${at} is no flood`);
});
