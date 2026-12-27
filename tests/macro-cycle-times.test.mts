// The time from each great low to the top after it and from each top to its low: found by one rule, and counted once more from the last one.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { DAY } from '../src/app/macro/candles.ts';
import { cycleTimes, cyclesIn } from '../src/app/macro/cycle-times.ts';
import { readPrices } from '../src/app/macro/data.ts';

/** Days from corners: [day, price], straight between them. */
function days(...corners: readonly (readonly [number, number])[]): { n: number; h: Float64Array; l: Float64Array } {
  const n = corners[corners.length - 1]![0] + 1, h = new Float64Array(n); for (let k = 1; k < corners.length; k++) { const [a, p] = corners[k - 1]!, [b, q] = corners[k]!; for (let d = a; d <= b; d++) h[d] = p + (q - p) * (d - a) / (b - a); } return { n, h, l: h.map(v => v * 0.99) };
}
/** Two whole times and one under way: tops on 100, 1100 and 2100, lows on 500, 1500 and (so far) 2400. */
const THREE = [[0, 10], [100, 100], [500, 20], [1100, 300], [1500, 60], [2100, 900], [2400, 200]] as const;

test('a top is a record that stood for a year, and its low the lowest price until it was passed', () => {
  const { passed, now } = cyclesIn(days(...THREE, [2500, 250])); assert.deepEqual(passed, [{ top: 100, low: 500 }, { top: 1100, low: 1500 }]); assert.deepEqual(now, { top: 2100, low: 2400 });
  // A record passed after 200 days was a stop on the way up.
  assert.deepEqual(cyclesIn(days([0, 10], [100, 100], [200, 50], [300, 110], [400, 200], [800, 40], [1000, 300])).passed, [{ top: 400, low: 800 }]); assert.deepEqual(cyclesIn(days([0, 10], [0, 10])), { passed: [], now: { top: 0, low: 0 } }); assert.deepEqual(cycleTimes({ n: 0, h: [] as never, l: [] as never }), []);
});
test('tops are counted from the last low, lows from the highest price so far', () => {
  const said = (q: ReturnType<typeof cycleTimes>): string[] => q.map(m => `${m.kind} ${m.since}>${m.was} ${m.days}: ${m.from}>${m.on}`);
  // The last record has stood for 400 days: it is a top itself, and its low so far is where the next is counted from.
  assert.deepEqual(said(cycleTimes(days(...THREE, [2500, 250]))), ['top 500>1100 600: 2400>3000', 'top 1500>2100 600: 2400>3000', 'low 100>500 400: 2100>2500', 'low 1100>1500 400: 2100>2500']);
  // For 300 days: it is no top yet, and the next one is still counted from the low before it. The lows are ahead.
  assert.deepEqual(said(cycleTimes(days(...THREE))), ['top 500>1100 600: 1500>2100', 'low 100>500 400: 2100>2500', 'low 1100>1500 400: 2100>2500']);
  // A lower price moves the tops along by as many days as it came later; a price between does not.
  const later = (p: number): number => cycleTimes(days(...THREE, [2500, p]))[0]!.on; assert.equal(later(210), 3000); assert.equal(later(190), 3100);
});
test('Bitcoin: the tops of 2011, 2013, 2017 and 2021 and their lows, the same for any time from eight months to twenty', () => {
  const held = readPrices(JSON.parse(readFileSync('src/app/public/macro/prices/BTC.json', 'utf8')))!.days, day = (d: number): string => new Date(held.from + d * DAY).toISOString().slice(0, 10);
  const want = ['2011-06-08 2011-10-20', '2013-11-30 2015-01-14', '2017-12-17 2018-12-15', '2021-11-10 2022-11-21']; for (const stood of [240, 365, 600]) assert.deepEqual(cyclesIn(held, stood).passed.slice(0, 4).map(q => `${day(q.top)} ${day(q.low)}`), want, `${stood} days`);
  const got = cycleTimes(held), of = (kind: string): string[] => got.filter(q => q.kind === kind).map(q => `${day(q.was).slice(0, 4)} ${q.days}`); assert.deepEqual(of('top').slice(0, 3), ['2013 772', '2017 1068', '2021 1061']); assert.deepEqual(of('low').slice(0, 4), ['2011 134', '2015 410', '2018 363', '2022 376']);
  for (const q of got) assert.ok(q.on - q.from === q.days && q.was - q.since === q.days && q.days > 0);
});
