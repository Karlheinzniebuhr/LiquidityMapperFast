// One coin divided by another: the days both have, prices that are truly one over the other, wicks that hold the body, and how the prices are written then.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import { readPrices, type PriceFile } from '../src/app/macro/data.ts';
import { axisPrice, barePrice, countIn, levelPrice, macroPrice, writtenIn } from '../src/app/macro/dates.ts';
import { besides, divided, pairFile } from '../src/app/macro/pair.ts';

const held = (coin: string): PriceFile => readPrices(JSON.parse(readFileSync(`src/app/public/macro/prices/${coin}.json`, 'utf8')))!, a = held('ETH'), b = held('BTC');

test('a pair has the days both coins have, and each open and close is one over the other', () => {
  const d = divided(a.days, b.days), end = Math.min(a.days.from + a.days.n * DAY, b.days.from + b.days.n * DAY); assert.equal(d.from, a.days.from); assert.equal(d.from + d.n * DAY, end); for (const q of [d.o, d.h, d.l, d.c, d.v]) assert.equal(q.length, d.n);
  const j = Math.round((d.from - b.days.from) / DAY); for (let i = 0; i < d.n; i++) { assert.equal(d.o[i], a.days.o[i]! / b.days.o[j + i]!); assert.equal(d.c[i], a.days.c[i]! / b.days.c[j + i]!); assert.ok(d.h[i]! >= Math.max(d.o[i]!, d.c[i]!) && d.l[i]! <= Math.min(d.o[i]!, d.c[i]!) && d.l[i]! > 0); }
});
test('turned round it is one over what it was, its highs the lows', () => {
  const d = divided(a.days, b.days), e = divided(b.days, a.days); assert.equal(e.n, d.n); for (let i = 0; i < d.n; i += 7) { assert.ok(Math.abs(e.c[i]! * d.c[i]! - 1) < 1e-12); assert.ok(Math.abs(e.h[i]! * d.l[i]! - 1) < 1e-12); }
});
test('its sources are those that reach into its days, and coins without a day in common have no pair', () => {
  const f = pairFile(a, b)!; assert.equal(f.coin, 'ETH/BTC'); assert.equal(f.days.from, a.days.from); const names = new Set(f.parts.map(p => p.name)); assert.ok(names.has('Binance') && names.has('Bitstamp') && !names.has('On-chain estimate')); assert.ok(f.parts.every((p, i) => p.from >= f.days.from && (!i || p.from >= f.parts[i - 1]!.from)));
  const cut = (f: PriceFile, from: number, n: number): PriceFile => ({ ...f, days: { from: f.days.from + from * DAY, n, o: f.days.o.slice(from, from + n), h: f.days.h.slice(from, from + n), l: f.days.l.slice(from, from + n), c: f.days.c.slice(from, from + n), v: f.days.v.slice(from, from + n) } }); assert.equal(pairFile(a, cut(b, 0, 300)), null);
});
test('prices are written in what they are counted in; far under a bitcoin in its hundred-millionths', () => {
  try {
    assert.equal(macroPrice(68789), '$68,789'); assert.equal(levelPrice(20000), '$20K'); countIn('BTC', 0.035); assert.equal(macroPrice(0.0352), '0.0352\u00a0BTC'); assert.equal(barePrice(0.0352), '0.0352'); assert.equal(axisPrice(0.035), '0.035'); assert.equal(levelPrice(0.035), '0.035');
    countIn('BTC', 1.04e-6); assert.equal(macroPrice(1.04e-6), '104.0\u00a0sats'); assert.equal(axisPrice(1e-6), '100'); assert.equal(macroPrice(NaN), '–'); countIn('ETH', 0.00002); assert.equal(macroPrice(0.0000271), '0.0000271\u00a0ETH'); assert.equal(axisPrice(0.00002), '0.00002');
    countIn({ by: null, as: 'value' }); assert.deepEqual([1.7663e12, 1.42e11, 9.996e11, 9.4e8, 1.3e9].map(macroPrice), ['$1.77T', '$142B', '$1.00T', '$940M', '$1.30B']); assert.deepEqual([barePrice(1.7663e12), axisPrice(2e12), axisPrice(1.25e12), axisPrice(1.255e11, true), macroPrice(NaN), macroPrice(0)], ['1.766T', '2T', '1.25T', '126B', '–', '–']);
    countIn({ by: 'BTC', as: 'value' }, 2e6); assert.deepEqual([macroPrice(2_891_000), axisPrice(2.5e6), macroPrice(812)], ['2.89M\u00a0BTC', '2.5M', '812\u00a0BTC']); countIn({ by: '', as: 'price' }); assert.deepEqual([macroPrice(6024.4), axisPrice(6000), axisPrice(5000)], ['6,024', '6,000', '5,000'], 'over a share: a bare number');
    countIn({ by: null, as: 'share' }); assert.deepEqual([12.64, 6.4, 0.0312].map(macroPrice), ['12.6\u00a0%', '6.40\u00a0%', '0.031\u00a0%']); assert.deepEqual([barePrice(12.64), axisPrice(10), axisPrice(7.5, true), axisPrice(13.548, true)], ['12.6\u00a0%', '10\u00a0%', '7.5%', '13.5%']);
    countIn({ by: '', as: 'share', times: 100 }); assert.deepEqual([macroPrice(0.5621), axisPrice(0.5)], ['56.2\u00a0%', '50\u00a0%']); assert.equal(writtenIn({ by: null, as: 'price' }, 49387), '$49,387', 'one of its two in its own'); assert.equal(macroPrice(0.5621), '56.2\u00a0%');
  } finally { countIn(null); } assert.equal(macroPrice(0.07), '$0.0700');
});

/** Days from four rows of a few made-up prices. */
const made = (o: number[], h: number[], l: number[], c: number[], first = 0): Days => ({ from: first * DAY, n: c.length, o: Float64Array.from(o), h: Float64Array.from(h), l: Float64Array.from(l), c: Float64Array.from(c), v: new Float64Array(c.length) });
test('over a share, which mostly falls as prices rise, a coin keeps its own wicks: its high over the share\'s lower value, its low over the higher', () => {
  assert.equal(besides('BTC', 'USDT.D'), 'against'); assert.equal(besides('STABLES.D', 'ETH'), 'against'); const coin = made([100, 104], [110, 105], [90, 70], [104, 80]), share = made([8, 8], [8, 10], [8, 8], [8, 10]), d = divided(coin, share, 'against');
  assert.deepEqual([[...d.o], [...d.h], [...d.l], [...d.c]], [[12.5, 13], [13.75, 13.125], [11.25, 7], [13, 8]]); assert.deepEqual(d.sides, [coin, share]); const back = divided(share, coin, 'against'); for (let i = 0; i < 2; i++) assert.ok(Math.abs(back.h[i]! * d.l[i]! - 1) < 1e-12, 'turned round, its highs are the lows');
});
test('over a sum of market values, of which nobody knows the wicks, a pair is made of the two closes alone', () => {
  assert.equal(besides('BTC', 'TOTAL'), 'closes'); assert.equal(besides('OTHERS', 'BTC'), 'closes'); assert.equal(besides('OTHERS.D', 'USDT.D'), 'closes'); assert.equal(besides('ETH', 'BTC'), 'with');
  // A coin falls by half within a day and comes back: over a sum that tells only its closes that is no wick.
  const d = divided(made([100, 100, 110], [101, 112, 111], [99, 50, 98], [100, 110, 99]), made([10, 10, 10], [10, 10, 11], [10, 10, 10], [10, 10, 11]), 'closes'); assert.deepEqual([[...d.o], [...d.h], [...d.l], [...d.c]], [[10, 10, 11], [10, 11, 11], [10, 10, 9], [10, 11, 9]]);
});
test('a day one of the two lacks stands still, and none begins or ends a pair', () => {
  const a = made([1, 2, 3, 4, 5, 6], [2, 3, 4, 5, 6, 7], [1, 2, 3, 4, 5, 6], [2, 3, 4, 5, 6, 7]), b = made([1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1], [1, 1, 1, 1, 1, 1]), d = divided(a, b, 'closes', new Set([0, 3 * DAY, 5 * DAY]));
  assert.equal(d.from, DAY); assert.equal(d.n, 4); assert.deepEqual([...d.c], [3, 4, 4, 6]); assert.deepEqual([...d.o], [3, 3, 4, 4], 'the next day spans both');
});
