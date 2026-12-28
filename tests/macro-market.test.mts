// The charts of the whole market and the coins by their market cap, worked out from two small files: what each is, candles where only closes are known, and days that are lacking.
import test from 'node:test';
import assert from 'node:assert/strict';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import { MARKET_ROWS, marketNumber, readMarket, readSupply, writeMarket, writeSupply, type MarketFile, type PriceFile, type SupplyFile } from '../src/app/macro/data.ts';
import { isoDay } from '../src/app/macro/dates.ts';
import { capPrices, daysOfCloses, marketPrices, supplyOn, valuesOf } from '../src/app/macro/market.ts';
import { pairFile } from '../src/app/macro/pair.ts';
import type { MARKETS } from '../src/app/macro/state.ts';

/** Made-up days: USDT from the second, all stablecoins from the fourth, and nothing known of the fifth. */
const B = 1e9, X = NaN, from = Date.UTC(2020, 0, 1), rows = { total: [100, 110, 90, 120, X, 150], others: [20, 21, 18, 30, X, 45], usdt: [X, 4, 5, 5, X, 6], usdc: [X, X, 1, 1, X, 1.5], dai: [X, X, X, 1, X, 1.5], stables: [X, X, X, 9, X, 12] };
const file: MarketFile = { from, n: 6, step: 1e4, parts: [{ name: 'One', from, of: 'market' }, { name: 'Two', from: from + 3 * DAY, of: 'market' }], rows: Object.fromEntries(MARKET_ROWS.map(id => [id, Float64Array.from(rows[id], v => v * B)])) as MarketFile['rows'] };
const coin = (c: number[], start = from): PriceFile => { const n = c.length, d: Days = { from: start, n, o: Float64Array.from(c), h: Float64Array.from(c, v => v * 9), l: Float64Array.from(c, v => v / 9), c: Float64Array.from(c), v: new Float64Array(n).fill(5) }; return { coin: 'BTC', days: d, parts: [{ name: 'Bourse', from: start }], decimals: 2, cut: new Map() }; };
const plain = (a: Iterable<number>, k = 1): number[] => [...a].map(v => Number((v / k).toPrecision(9)));

test('the file says the same read back, at four figures, with an empty place for a day that is lacking', () => {
  const text = writeMarket(file), raw = JSON.parse(text) as Record<string, unknown>, back = readMarket(raw)!; assert.deepEqual(back, file); assert.deepEqual(raw['stables'], [900_000, null, 300_000]); assert.equal((raw['total'] as unknown[])[4], null); assert.equal(marketNumber(1_766_263_525_752, 1e4), 1_766_000_000_000); assert.equal(marketNumber(4_943_217, 1e4), 4_940_000);
  const bad = (change: object): unknown => ({ ...raw, ...change });
  for (const no of [null, [], 'x', bad({ version: 2 }), bad({ step: 0 }), bad({ from: 'x' }), bad({ total: [] }), bad({ total: [...raw['total'] as number[], null] }), bad({ usdt: undefined }), bad({ dai: ['1'] }), bad({ others: [-1, 0, 0, 0, null, 0] }), bad({ others: [11_000_000, 0, 0, 0, null, 0] }), bad({ usdt: [1, 1, 1, 1, 1, 1, 1] }), bad({ dai: [100_000, 100, 50_000] }), bad({ dai: [100_000, null, null] })]) assert.equal(readMarket(no), null, JSON.stringify(no)?.slice(0, 200));
});
test('TOTALES is without three stablecoins until all of them are known; the shares are of TOTAL', () => {
  const of = (name: (typeof MARKETS)[number], k = B): number[] => plain(valuesOf(name, file), k); assert.deepEqual(of('TOTAL'), rows.total); assert.deepEqual(of('OTHERS'), rows.others); assert.deepEqual(of('TOTALES'), [100, 106, 84, 111, X, 138]);
  assert.deepEqual(of('OTHERS.D', 1), plain([20, 2100 / 110, 20, 25, X, 30])); assert.deepEqual(of('USDT.D', 1), plain([X, 400 / 110, 500 / 90, 500 / 120, X, 4])); assert.deepEqual(of('STABLES.D', 1), plain([X, 400 / 110, 600 / 90, 700 / 120, X, 6]));
  const s = marketPrices('STABLES.D', file)!; assert.equal(isoDay(s.days.from), '2020-01-02', 'it begins with the first of them'); assert.equal(s.days.n, 5); assert.ok(s.parts.every(p => p.from >= s.days.from && p.of === 'market'));
});
test('a day opens at the close before it, and its range is the two; a day that is lacking stands still and the next one spans both', () => {
  const { days: d, coin: name, lacks } = marketPrices('TOTAL', file)!; assert.equal(name, 'TOTAL'); assert.equal(d.from, from); assert.equal(d.n, 6, 'each day has its place'); assert.deepEqual(plain(d.c, B), [100, 110, 90, 120, 120, 150]); assert.deepEqual(plain(d.o, B), [100, 100, 110, 90, 120, 120]);
  assert.deepEqual(plain(d.h, B), [100, 110, 110, 120, 120, 150]); assert.deepEqual(plain(d.l, B), [100, 100, 90, 90, 120, 120]); assert.ok(d.v.every(v => v === 0)); assert.deepEqual([...lacks!], [from + 4 * DAY]);
  const same = daysOfCloses(from, Float64Array.of(X, X, 3, X, X, 5)); assert.equal(same.from, from + 2 * DAY); assert.deepEqual([...same.c], [3, 3, 3, 5]);
});
test('divided by a coin it is the one close over the other on the days both have, still on the day that is lacking', () => {
  const p = pairFile(marketPrices('OTHERS', file)!, coin([2, 3, 4, 5, 6, 8, 10], from + DAY), 'closes')!, d = p.days; assert.equal(p.coin, 'OTHERS/BTC'); assert.equal(isoDay(d.from), '2020-01-02'); assert.equal(d.n, 5, 'it ends with the market\'s file'); assert.deepEqual(plain(d.c, B), [10.5, 6, 7.5, 7.5, 7.5]);
  assert.deepEqual(plain(d.h, B), [10.5, 10.5, 7.5, 7.5, 7.5], 'no wick of the coin\'s own'); assert.deepEqual(p.parts.map(q => [q.name, q.of]), [['One', 'market'], ['Bourse', undefined], ['Two', 'market']]);
  assert.equal(pairFile(marketPrices('OTHERS', file)!, coin([1, 2, 3], from + 9 * DAY), 'closes'), null, 'no day in common');
});

const supply: SupplyFile = { until: from + 50 * DAY, parts: ['A count'], of: new Map([['BTC', { t: [from + 2 * DAY, from + 6 * DAY, from + 7 * DAY], coins: [1000, 1400, 2000], step: 10 }]]) };
test('the coins in circulation: read back the same, on a straight line between two entries, none before the first, the last number after the last', () => {
  const raw = JSON.parse(writeSupply(supply)) as { coins: Record<string, unknown[]> }; assert.deepEqual(readSupply(raw), supply); assert.deepEqual(raw.coins['BTC'], ['2020-01-03', 10, [0, 4, 1], [100, 40, 60]]); assert.deepEqual([...supplyOn(supply.of.get('BTC')!, from, 10)], [X, X, 1000, 1100, 1200, 1300, 1400, 2000, 2000, 2000]);
  const bad = (btc: unknown): unknown => ({ ...raw, coins: { BTC: btc } }); for (const no of [null, [], { ...raw, until: 'x' }, { ...raw, coins: [] }, bad(5), bad(['x', 10, [0], [1]]), bad(['2020-01-03', 0, [0], [1]]), bad(['2020-01-03', 10, [], []]), bad(['2020-01-03', 10, [0, 1], [1]]), bad(['2020-01-03', 10, [0, 0], [1, 1]]), bad(['2020-01-03', 10, [1], [1]]), bad(['2020-01-03', 10, [0, 1], [1, -1]]), bad(['2020-01-03', 10, [0], [1.5]]), bad(['2020-01-03', 10, [0, 900], [1, 1]])]) assert.equal(readSupply(no), null, JSON.stringify(no)?.slice(0, 160));
});
test('a market cap is the day\'s candle times the coins there were, from the first day both are known', () => {
  const p = capPrices(coin([1, 2, 3, 4, 5]), supply)!, d = p.days; assert.equal(isoDay(d.from), '2020-01-03'); assert.deepEqual([...d.c], [3000, 4400, 6000]); assert.deepEqual([...d.h], [27_000, 39_600, 54_000]); assert.deepEqual(p.parts.map(q => [q.name, q.of]), [['Bourse', undefined], ['A count', 'supply']]);
  assert.equal(capPrices({ ...coin([1, 2, 3, 4]), coin: 'ETH' }, supply), null, 'a coin nobody has counted'); assert.equal(capPrices(coin([1, 2]), supply), null, 'days before the count begins');
});
