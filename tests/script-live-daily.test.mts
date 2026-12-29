// The Macro view's daily histories on the live chart's candles: each candle reads the last day that had ended when it began (one of a day its own),
// nothing of a day before it is known, and what is asked for is asked once, again when it is old or another day has begun.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LiveDaily, type DailySource } from '../src/app/macro/script-live.ts';
import { coinRef, macroRef, type DailyRef } from '../src/app/script/daily.ts';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import type { ChainSeries } from '../src/app/macro/data.ts';
import type { CompassFile } from '../src/app/macro/compass-file.ts';
import type { CompassState } from '../src/app/macro/compass-source.ts';

const HOUR = 3_600_000, FROM = Date.UTC(2024, 0, 1), N = 60, TODAY = FROM + N * DAY;
/** Days whose close says which day it is: 1000, 1001, ... */
const days = (n = N): Days => { const c = Float64Array.from({ length: n }, (_, i) => 1000 + i); return { from: FROM, n, o: c.map(v => v - 0.5), h: c.map(v => v + 1), l: c.map(v => v - 1), c, v: c } as Days; };
const refs = (...list: (DailyRef | null)[]): Map<string, DailyRef> => new Map(list.map(r => [r!.key, r!]));
const settled = async (): Promise<void> => { for (let i = 0; i < 12; i++) await Promise.resolve(); await new Promise(r => setImmediate(r)); };
function source(at = TODAY + 5 * HOUR): DailySource & { at: number; down: boolean; asked: string[]; n: number; zones: { file: CompassFile | null; state: CompassState; want(): void } } {
  const s = { at, down: false, asked: [] as string[], n: N, now: () => s.at, zones: { file: null as CompassFile | null, state: 'loading' as CompassState, want: () => { s.asked.push('compass'); } }, compass: () => s.zones, prices: async (coin: string) => { s.asked.push(`file ${coin}`); return days(N); },
    newer: async (coin: string) => { s.asked.push(`new ${coin}`); return s.down ? null : days(Math.floor((s.at - FROM) / DAY) + 1); },
    chain: async (ids: readonly string[]) => { s.asked.push(...ids); return s.down ? [] : ids.map((id): ChainSeries => ({ id, from: FROM, data: Float64Array.from({ length: Math.floor((s.at - FROM) / DAY) }, (_, i) => 5 + i) })); } };
  return s as never;
}
const hours = (from: number, n: number): Float64Array => Float64Array.from({ length: n }, (_, i) => from + i * HOUR);
const CLOSE = coinRef('ETH', 'close')!, SUPPLY = macroRef('supply')!;

test('a candle of an hour reads the last whole day, one of a day its own, a week its last; nothing of the day under way is read by the hours in it', async () => {
  const s = source(); let told = 0; const d = new LiveDaily(() => { told++; }, s), time = hours(TODAY - 2 * HOUR, 6);
  const first = d.read(refs(CLOSE), 'BTC', time, HOUR); assert.deepEqual([...first.coming], [CLOSE.key]); assert.equal(first.daily[CLOSE.key], undefined); await settled(); assert.equal(told, 1);
  const hour = d.read(refs(CLOSE), 'BTC', time, HOUR); assert.equal(hour.coming.size, 0); assert.deepEqual([...hour.daily[CLOSE.key]!], [1058, 1058, 1059, 1059, 1059, 1059], 'from midnight on the day that has just ended');
  const day = d.read(refs(CLOSE), 'BTC', Float64Array.from([TODAY - DAY, TODAY]), DAY).daily[CLOSE.key]!; assert.deepEqual([...day], [1059, 1060]);
  const week = d.read(refs(CLOSE), 'BTC', Float64Array.from([TODAY - 11 * DAY, TODAY - 4 * DAY]), 7 * DAY).daily[CLOSE.key]!; assert.deepEqual([...week], [1055, 1060]);
  assert.ok(Number.isNaN(d.read(refs(CLOSE), 'BTC', Float64Array.from([FROM]), HOUR).daily[CLOSE.key]![0]!), 'before the first day'); assert.deepEqual(s.asked, ['file ETH', 'new ETH'], 'asked once');
});

test('in a replay the day it stands in is not over', async () => {
  const d = new LiveDaily(() => {}, source()); d.read(refs(CLOSE), 'BTC', hours(FROM, 1), DAY); await settled(); const at = FROM + 20 * DAY + 3 * HOUR;
  assert.deepEqual([...d.read(refs(CLOSE), 'BTC', Float64Array.from([FROM + 19 * DAY, FROM + 20 * DAY]), DAY, at).daily[CLOSE.key]!], [1019, 1019], 'never 1020: that day’s close is not known yet');
});

test('the chain’s figures and this view’s indicators: for Bitcoin; for another coin those made of its prices, and the others not at all', async () => {
  const s = source(), d = new LiveDaily(() => {}, s), want = refs(SUPPLY, macroRef('rsiw'), macroRef('mvrvz')), time = hours(TODAY, 2);
  for (let i = 0; i < 3; i++) { d.read(want, 'BTC', time, HOUR); await settled(); } const btc = d.read(want, 'BTC', time, HOUR); assert.equal(btc.coming.size, 0, [...btc.coming].join()); assert.equal(btc.daily[SUPPLY.key]![0], 5 + N - 1);
  assert.ok('macro rsiw' in btc.daily && 'macro mvrvz' in btc.daily);
  d.read(want, 'ETH', time, HOUR); await settled(); const eth = d.read(want, 'ETH', time, HOUR); assert.deepEqual(Object.keys(eth.daily), ['macro rsiw']); assert.equal(eth.coming.size, 0, 'what it will never have is not waited for');
  const none = d.read(want, 'NOTACOIN', time, HOUR); assert.deepEqual([Object.keys(none.daily), none.coming.size], [[], 0]);
});

test('the Compass: waited for while its file is on its way and not where there is none; a candle reads it as any other day’s figure, and other coins have none', async () => {
  const s = source(), d = new LiveDaily(() => {}, s), ZONE = macroRef('compasszone')!, want = refs(ZONE, macroRef('compass')), time = hours(TODAY - HOUR, 2);
  d.read(want, 'BTC', time, HOUR); await settled(); assert.equal(d.read(want, 'BTC', time, HOUR).coming.size, 2); assert.ok(!s.asked.some(a => /undefined/.test(a)) && s.asked.includes('compass'));
  s.zones.state = 'absent'; const none = d.read(want, 'BTC', time, HOUR); assert.deepEqual([Object.keys(none.daily), none.coming.size], [[], 0]);
  s.zones.file = { from: FROM, asOf: TODAY - DAY, levels: [0.25, 0.5, 1, 2, 4, 8], reading: Float64Array.from({ length: N }, (_, i) => i === N - 1 ? 0.2 : i === N - 2 ? 0.4 : 3), balance: new Float64Array(N).fill(1000), marks: [], curveSince: FROM, rulesSince: FROM,
    ahead: { price: 1, days: [1, 2], prices: [1, 2], reading: [[1, 2], [1, 2]] }, tonight: { from: 1, step: 1, reading: [1, 2] } } as unknown as CompassFile;
  const { daily } = d.read(want, 'BTC', time, HOUR); assert.deepEqual([...daily[ZONE.key]!], [1, 0], 'the hour before midnight reads the day before'); assert.deepEqual([...daily['macro compass']!], [0.4, 0.2]);
  const eth = d.read(want, 'ETH', time, HOUR); assert.deepEqual([Object.keys(eth.daily), eth.coming.size], [[], 0]);
});

test('when a day begins it is asked again, and until it has come what is read is not the last word; a failure is tried again after a minute and holds nothing up', async () => {
  const s = source(TODAY + 23.9 * HOUR), d = new LiveDaily(() => {}, s), time = hours(TODAY + DAY, 1); d.read(refs(CLOSE), 'BTC', time, HOUR); await settled(); const asked = s.asked.length;
  assert.equal(d.read(refs(CLOSE), 'BTC', hours(TODAY + 23 * HOUR, 1), HOUR).coming.size, 0); assert.equal(s.asked.length, asked);
  s.at = TODAY + DAY + 5000; assert.deepEqual([...d.read(refs(CLOSE), 'BTC', time, HOUR).coming], [CLOSE.key]); await settled(); const now = d.read(refs(CLOSE), 'BTC', time, HOUR); assert.equal(now.coming.size, 0); assert.equal(now.daily[CLOSE.key]![0], 1060);
  s.down = true; s.at += DAY; d.read(refs(CLOSE), 'BTC', time, HOUR); await settled(); const n = s.asked.length, held = d.read(refs(CLOSE), 'BTC', time, HOUR); assert.equal(held.coming.size, 0, 'the scripts go on with what there is'); assert.equal(held.daily[CLOSE.key]![0], 1060); assert.equal(s.asked.length, n, 'not at once');
  s.down = false; s.at += 61_000; d.read(refs(CLOSE), 'BTC', time, HOUR); assert.ok(s.asked.length > n); await settled(); assert.equal(d.read(refs(CLOSE), 'BTC', time, HOUR).coming.size, 0);
});
