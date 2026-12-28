import test from 'node:test';
import assert from 'node:assert/strict';
import { awayText, axisPrice, barWords, changeText, coinsText, dateTicks, dayWords, isoDay, lengthOf, macroPrice, multipleText, placeDates, shareText } from '../src/app/macro/dates.ts';
import { DAY } from '../src/app/macro/candles.ts';

test('the dates of the axis stand at the starts of days, months and years, apart enough to read, at every zoom', () => {
  const end = Date.UTC(2026, 11, 22);
  for (const width of [340, 900, 1700]) for (const span of [20, 45, 90, 200, 400, 900, 1500, 3000, 6000]) for (const shift of [0, 13, 101]) {
    const t1 = end - shift * DAY, t0 = t1 - span * DAY, ticks = dateTicks(t0, t1, width), px = width / span; assert.ok(ticks.length >= 1 && ticks.length <= width / 44, `${width} px, ${span} days: ${ticks.length}`);
    ticks.forEach((q, i) => { assert.ok(q.t >= t0 && q.t <= t1 && q.t % DAY === 0 && q.text); if (i) assert.ok((q.t - ticks[i - 1]!.t) / DAY * px >= 40, `${width} px, ${span} days: ${isoDay(ticks[i - 1]!.t)} and ${isoDay(q.t)}`); if (q.strong && /^\d{4}$/.test(q.text)) assert.equal(isoDay(q.t), `${q.text}-01-01`); });
  }
  assert.deepEqual([dateTicks(5, 5, 100), dateTicks(0, 9, 0)], [[], []]);
});
test('the axis always names a year: where none is among its dates, one of them says its own', () => {
  const wide = (text: string, strong: boolean): number => text.length * (strong ? 7 : 6), end = Date.UTC(2026, 11, 22);
  for (const width of [340, 900, 1700]) for (const span of [12, 20, 45, 90, 200, 300, 900, 3000]) for (let shift = 0; shift < 400; shift += 9) {
    const t1 = end - shift * DAY, t0 = t1 - span * DAY, xOf = (t: number): number => (t - t0) / (t1 - t0) * width, put = placeDates(dateTicks(t0, t1, width), xOf, wide, width), years = put.filter(q => /\d{4}/.test(q.text)); assert.ok(years.length >= 1, `${width} px, ${span} days, ${shift}: ${put.map(q => q.text).join(' ')}`);
    put.forEach((q, i) => { const half = wide(q.text, q.strong) / 2; assert.ok(q.x - half >= 4 && q.x + half <= width - 4); if (i) { const w = put[i - 1]!; assert.ok(q.x - half >= w.x + wide(w.text, w.strong) / 2 + 10, `${w.text} | ${q.text}`); } });
  }
  const within = (from: number, to: number): string[] => placeDates(dateTicks(from, to, 900), t => (t - from) / (to - from) * 900, wide, 900).map(q => q.text); assert.deepEqual(within(Date.UTC(2026, 0, 2), Date.UTC(2026, 0, 20)).slice(0, 2), ['Jan 3, 2026', '5']);
  assert.ok(within(Date.UTC(2026, 1, 20), Date.UTC(2026, 2, 12)).includes('Mar 2026')); assert.ok(!within(Date.UTC(2025, 11, 20), Date.UTC(2026, 0, 12)).some(w => /Dec 2/.test(w) && /2025/.test(w)));
});
test('days, weeks and months are said by their UTC dates', () => { const t = Date.UTC(2021, 10, 10); assert.deepEqual([dayWords(t), barWords(Date.UTC(2021, 10, 1), 'month'), barWords(t, 'day'), isoDay(t)], ['Nov 10, 2021', 'November 2021', 'Wed, Nov 10, 2021', '2021-11-10']); });
test('a price is as short as it reads well, from a thousandth of a cent to a hundred thousand dollars', () => {
  assert.deepEqual([0.00001234, 0.0721, 0.98, 2.22, 259.34, 1163, 68_789.6, 126_200].map(macroPrice), ['$0.0000123', '$0.0721', '$0.980', '$2.22', '$259.3', '$1,163', '$68,790', '$126,200']); assert.deepEqual([macroPrice(0), macroPrice(NaN), macroPrice(-4)], ['–', '–', '–']);
  assert.deepEqual([0.05, 5, 500, 5000, 20_000, 1_500_000].map(p => axisPrice(p)), ['0.05', '5', '500', '5,000', '20K', '1.5M']);
});
/** A number and its sign are never on two lines: the space between them does not break. */
const loose = (s: string): string => { assert.ok(!s.includes(' %'), s); return s.replace('\u00a0', ' '); };
test('a fall is never said to be the whole of it unless it is', () => { assert.deepEqual([12.4, 0.034, -0.77, -0.9993, -0.9999, -0.996, -1, 0, 0.0002, NaN].map(changeText).map(loose), ['+1,240 %', '+3.4 %', '−77 %', '−99.9 %', '−99.9 %', '−99.6 %', '−100 %', '0 %', '0 %', '–']); });
test('how far a price is from the current one: per cents near it, and on a log scale multiples where they would be only noughts or nines', () => {
  const ticks = (times: boolean, slim = false) => [0.0001, 0.001, 0.01, 0.05, 0.1, 0.5, 1, 1.005, 2, 5, 10, 100, 20_000].map(k => awayText(k, times, true, slim));
  assert.deepEqual(ticks(true).map(loose), ['÷10K', '÷1,000', '−99 %', '−95 %', '−90 %', '−50 %', '0 %', '+0.5 %', '+100 %', '+400 %', '×10', '×100', '×20K']);
  assert.deepEqual(ticks(true, true).slice(2, 9), ['−99%', '−95%', '−90%', '−50%', '0%', '+0.5%', '+100%'], 'a phone has no room for the space');
  assert.deepEqual([0.8765, 1.2, 1.0012, 3.456, 0.9999].map(k => awayText(k, false)).map(loose), ['−12.4 %', '+20.0 %', '+0.12 %', '+246 %', '−0.01 %']);
  assert.deepEqual([0, -1, NaN].map(k => awayText(k, true)), ['–', '–', '–']);
});
test('a price that nearly doubled is up, not down', () => { assert.deepEqual([0.996, 0.998, 0.9999, 1.004, 0.99].map(changeText).map(loose), ['+100 %', '+100 %', '+100 %', '+100 %', '+99 %']); });
test('multiples, shares, coins and lengths of time', () => {
  assert.deepEqual([0.8213, 4, 23.41, 180.4, Infinity].map(multipleText), ['×0.821', '×4', '×23.4', '×180', '–']); assert.deepEqual([0.062, 0.45, 0, NaN].map(shareText).map(loose), ['6.2 %', '45 %', '0 %', '–']); assert.deepEqual([0.4, 812, 34_910, 1_523_000, 19_940_000].map(coinsText), ['0.4', '812', '34.9K', '1.52M', '19.94M']);
  assert.deepEqual([12, 59, 61, 400, 1461].map(lengthOf), [{ n: 12, unit: 'day' }, { n: 59, unit: 'day' }, { n: 2, unit: 'month' }, { n: 13, unit: 'month' }, { n: 4, unit: 'year' }]);
});

test('on a phone the axis tells a price in thousands from the first on, three figures of it', () => {
  assert.deepEqual([300_000, 68_780, 48_243, 8000, 1500, 950, 12.5, 0.36, 1_200_000].map(p => axisPrice(p, true)), ['300K', '68.8K', '48.2K', '8K', '1.5K', '950', '12.5', '0.36', '1.2M']);
});
