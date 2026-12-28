// What followed the earlier times a price crossed a line (macro/followed.ts): which days count, what is taken from each, and nothing that was not known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { anyOn, countOn, momentOn, momentsOf, nearestGap, overOn, pathsOf, periodsOf, reachOf, sameTime, swingsOn, type Asking, type Moment, type Path } from '../src/app/macro/followed.ts';
import { AVERAGE, FELL, PRICE } from '../src/app/macro/followed-figure.ts';
import { paintDay, paintEnds, type Figure, type Lay } from '../src/app/macro/followed-paint.ts';
import { BACK } from '../src/app/macro/streaks.ts';
import { SCENES } from '../src/app/guide/figures.ts';

/** Days above (+), below (−) and without a reading (0) about a line at 0, from lengths written as [side, days]. */
const about = (...runs: [number, number][]): Float64Array => Float64Array.from(runs.flatMap(([side, n]) => Array.from({ length: n }, () => side || NaN)));
const zero = (): number => 0, moments = (r: Float64Array, n = r.length) => momentsOf(i => r[i]!, zero, n);
const at = (r: Float64Array, n = r.length): string => moments(r, n).map(m => `${m.day} ${m.to}`).join(', ');

test('a moment is the first day on one side after a month in a row on the other, both ways, however short it turns out', () => {
  assert.equal(BACK, 30);
  assert.equal(at(about([1, 200], [-1, 50], [1, 40], [-1, 3], [1, 60], [-1, 40])), '200 below, 250 above, 290 below, 353 below', 'three days under the line are a time too; the way back after them is none');
  assert.equal(at(about([1, 200], [-1, 29], [1, 40])), '200 below', 'after 29 days there is no way back to speak of'); assert.equal(at(about([1, 200], [-1, 30], [1, 40])), '200 below, 230 above');
  assert.equal(at(about([1, 200], [-1, 10], [1, 10], [-1, 10], [1, 10], [-1, 40], [1, 1])), '200 below, 280 above', 'to and fro about the line is one time');
});

test('the first half year of a price has none, and neither has a line that was never crossed', () => {
  assert.equal(at(about([1, 100], [-1, 60], [1, 60], [-1, 5])), '220 below'); assert.equal(at(about([1, 400])), ''); assert.equal(at(about([0, 150], [-1, 40], [1, 5])), '190 above');
  assert.equal(at(about([1, 200], [0, 10], [-1, 5])), '210 below', 'days without a reading neither count nor break a row');
});

test('a moment is known on its own day: cut there, it is the last one, and nothing later changes those before', () => {
  const r = about([1, 200], [-1, 50], [1, 70], [-1, 5], [1, 90], [-1, 31], [1, 40]), all = moments(r);
  for (let n = 1; n <= r.length; n++) assert.deepEqual(moments(r, n), all.filter(m => m.day < n), `cut at ${n}`);
  assert.deepEqual(all.slice(0, 3).map(m => m.to), ['below', 'above', 'below']); assert.equal(momentOn(all, 199, 'below'), null); assert.equal(momentOn(all, 200, 'below'), all[0]); assert.equal(momentOn(all, 260, 'below'), all[0], 'of its own side'); assert.equal(momentOn(all, 260, 'above'), all[1]); assert.equal(momentOn(all, 1e6, 'above'), all.at(-1));
});

test('it is over with the first of a month in a row back, and as long as that month has not gone by it is not', () => {
  const r = about([1, 200], [-1, 50], [1, 12], [-1, 20], [1, 60]), m = moments(r)[0]!, over = (n: number): number => overOn(i => r[i]!, zero, m, n);
  assert.equal(over(r.length), 282); assert.equal(over(282 + 29), -1); assert.equal(over(282 + 30), 282);
});

/** A price that crosses its line at 100 now and then: the reading asked about is the price itself. */
function asking(close: Float64Array, more: Partial<Asking> = {}): Asking & { all: Moment[] } { const read = (i: number): number => close[i]!, line = (): number => 100; return { all: momentsOf(read, line, close.length), close, days: 100, scaled: false, over: (day, by) => overOn(read, line, { day, to: close[day]! < 100 ? 'below' : 'above' }, by + 1), ...more }; }
/** What followed those of them that went the same way as one, before it. */
const before = (q: Asking & { all: Moment[] }, m: Moment): Path[] => pathsOf(q, q.all.filter(o => o.to === m.to).map(o => o.day), m.day);
const flat = (p: number, n: number): number[] => Array.from({ length: n }, () => p), price = Float64Array.from([...flat(110, 200), ...flat(90, 40), ...flat(120, 40), ...flat(80, 35), ...flat(160, 100), 90]);

test('each earlier time that went the same way, from its own day and price; its lowest day, and the day it was over', () => {
  const q = asking(price), { all } = q, now = all.at(-1)!; assert.deepEqual(all.map(m => `${m.day} ${m.to}`), ['200 below', '240 above', '280 below', '315 above', '415 below']);
  const paths = before(q, now); assert.deepEqual(paths.map(p => p.day), [200, 280]); assert.deepEqual(before({ ...q, over: undefined }, now).map(p => p.over), [-1, -1], 'nothing is said to be over where that is not asked');
  assert.deepEqual([0, 39, 40, 79, 80, 100].map(k => paths[0]!.grew[k]), [1, 1, 120 / 90, 120 / 90, 80 / 90, 80 / 90]); assert.equal(paths[0]!.low, 80); assert.equal(paths[0]!.high, 40); assert.equal(paths[0]!.over, 40); assert.equal(paths[0]!.grew.length, 101);
  assert.deepEqual(countOn(paths, 100), { up: 1, down: 1, of: 2 }); assert.deepEqual(countOn(paths, 40), { up: 2, down: 0, of: 2 }); assert.deepEqual(countOn(paths, 0), { up: 0, down: 0, of: 2 }); assert.deepEqual(countOn(paths, 101), { up: 0, down: 0, of: 0 });
});

test('days that show the same weeks again are of one period: less than a year apart, and than the days shown, at about the same price', () => {
  const close = Float64Array.from({ length: 1500 }, (_, i) => i < 500 ? 100 : i < 700 ? 160 : 100), of = (days: number[], span = 730): number[][] => periodsOf(close, days, span);
  assert.deepEqual(of([10, 60, 374]), [[10, 60, 374]]); assert.deepEqual(of([10, 60, 375]), [[10, 60], [375]], 'a year from the first of them, not from the last'); assert.deepEqual(of([10, 60, 200], 180), [[10, 60], [200]], 'lines that share no day are not the same');
  assert.deepEqual(of([400, 510, 720]), [[400], [510], [720]], 'the price had gone more than half as far again, and come back'); assert.deepEqual(of([]), []);
  assert.deepEqual(periodsOf(close, [10, 30, 60], 730, d => d === 30), [[10, 60], [30]], 'one put in by hand stands alone, and does not part the others');
});
test('an earlier day is of the same time while it is less than a year back at about the same price, and always while it is less than half a year back', () => {
  const close = Float64Array.from({ length: 1500 }, (_, i) => i < 1200 ? 100 : i < 1350 ? 160 : 100), at = (day: number, on: number, span = 730): boolean => sameTime(close, day, on, span);
  assert.ok(at(800, 1100) && !at(735, 1100), 'a year back it is another time'); assert.ok(!at(1020, 1210), 'at another price'); assert.ok(at(1190, 1210), 'but not days before'); assert.ok(at(1150, 1355), 'the price came back to what it was'); assert.ok(!at(800, 1100, 180), 'lines that share no day are not the same');
});
/** A reading at 60 with three dips, years apart, to 45, 42 and 44, each for ten days, and then a deeper one that has gone on for forty. */
const DIPS = Float64Array.from({ length: 2400 }, (_, i) => { const d = [[500, 45], [1100, 42], [1700, 44]].find(([a]) => i >= a! && i < a! + 10); return i >= 2360 ? 38 : (d ? d[1]! : 60) + (i % 2 ? 0.2 : 0); });
test('where a reading never went so far before, the level goes to where the first few of the earlier periods came nearest, as far as those truly were unusual', () => {
  const flat = new Float64Array(2400).fill(100), same = (a: number, b: number): boolean => sameTime(flat, a, b, 730), gap = (level: number, r = DIPS) => (i: number): number => r[i]! - level, near = nearestGap(gap(38), 2399, 180, same)!; assert.equal(near.side, 'below'); const level = 38 + near.gap; assert.ok(level > 45 && level < 47, `just past the third lowest: ${level}`);
  assert.deepEqual(momentsOf(i => DIPS[i]!, () => level, 2400).filter(m => m.to === 'below').map(m => m.day), [500, 1100, 1700, 2360], 'each came there on a day that could be told then');
  // The other way round, a reading that did go there before, and one that stands on the side it is usually on.
  const up = DIPS.map(v => 100 - v), high = nearestGap(gap(62, up), 2399, 180, same)!; assert.equal(high.side, 'above'); assert.ok(Math.abs(62 + high.gap - (100 - level)) < 1e-9); assert.equal(nearestGap(gap(47), 2399, 180, same), null, 'it stands beyond the level already, and others did too'); assert.equal(nearestGap(gap(38), 2300, 180, same), null, 'not there on that day'); assert.equal(nearestGap(gap(38), 400, 180, same), null, 'too few days before it');
  // Only as many as were unusual: a second dip among the usual readings is none.
  const one = Float64Array.from(DIPS, (v, i) => i >= 1100 && i < 1110 ? 42 : i >= 2360 ? 38 : 60 + 5 * Math.sin(i / 40)), only = 38 + nearestGap(gap(38, one), 2399, 180, same)!.gap; assert.ok(only < 57, `${only}`);
});
test('nothing after the day a time began is shown beside it: an earlier one that is not that old ends there', () => {
  const q = asking(price), [first, , third] = q.all, paths = before(q, third!); assert.deepEqual(paths.map(p => p.day), [first!.day]); assert.equal(paths[0]!.grew.length, third!.day - first!.day + 1);
  const cut = price.slice(0, third!.day + 1), then = asking(cut); assert.deepEqual(before(then, third!), before(q, third!), 'the same with the days after it cut off');
  assert.deepEqual(before(q, first!), []); assert.equal(paths[0]!.over, 40, 'the month back had gone by when the next one began'); assert.deepEqual(countOn(paths, 90), { up: 0, down: 0, of: 0 });
});

test('what a count is held against: any day at all, of those whose price so many days on was known', () => {
  const c = Float64Array.from([1, 2, 3, 2, 2, 5, NaN, 4]); assert.deepEqual(anyOn(c, 0, 7, 1), { up: 3, of: 5 }); assert.deepEqual(anyOn(c, 0, 5, 2), { up: 2, of: 4 }); assert.deepEqual(anyOn(c, 3, 5, 2), { up: 1, of: 1 }); assert.deepEqual(anyOn(c, 3, 4, 2), { up: 0, of: 0 }); assert.deepEqual(anyOn(price, 0, price.length - 1, price.length), { up: 0, of: 0 });
});

test('brought to how much the price moves now, a growth keeps its direction and its days, and only its size changes', () => {
  // A year of swings of 4 % a day before the first time, of 1 % before the second.
  const walk = (days: number, by: number, from: number): number[] => { const out: number[] = []; for (let i = 0; i < days; i++) out.push(from * (i % 2 ? 1 + by : 1)); return out; }, close = Float64Array.from([...walk(400, 0.04, 110), ...walk(60, 0.04, 80), ...walk(500, 0.01, 200), 90]), q = asking(close, { scaled: true }), now = q.all.at(-1)!;
  assert.ok(Math.abs(swingsOn(close, 399) - Math.log(1.04)) < 0.001); assert.ok(Math.abs(swingsOn(close, now.day - 1) - Math.log(1.01)) < 0.0005); assert.ok(Number.isNaN(swingsOn(close, 1)));
  const [as] = before({ ...q, scaled: false }, now), [to] = before(q, now), k = swingsOn(close, now.day) / swingsOn(close, as!.day); assert.ok(k > 0 && k < 1.2, `${k}`);
  for (const d of [1, 30, 60, 100]) assert.ok(Math.abs(Math.log(to!.grew[d]!) - k * Math.log(as!.grew[d]!)) < 1e-9); assert.equal(to!.low, as!.low); assert.equal(to!.over, as!.over); assert.deepEqual(countOn([to!], 100), countOn([as!], 100));
});

test('the scale holds what is in sight of all of them but one that ran away from the rest', () => {
  const path = (...grew: number[]): Path => ({ day: 0, grew: Float64Array.from(grew), low: 0, high: 0, over: -1 }), close = [path(1, 0.6, 2), path(1, 0.9, 1.4), path(1, 1.2, 1.6)];
  assert.deepEqual(reachOf(close, 0, 2, Infinity), { lo: 0.6, hi: 2 }); assert.deepEqual(reachOf([...close, path(1, 4, 12)], 0, 2, Infinity), { lo: 0.6, hi: 2 }); assert.deepEqual(reachOf([...close, path(1, 2, 2.6)], 0, 2, Infinity), { lo: 0.6, hi: 2.6 });
  assert.deepEqual(reachOf(close, 1, 1, Infinity), { lo: 0.6, hi: 1.2 }); assert.deepEqual(reachOf(close, 0, 2, 1.5), { lo: 0.6, hi: 1.5 }); assert.deepEqual(reachOf([path(1, 0.8)], 0, 2, 9), { lo: 0.8, hi: 1 }); assert.equal(reachOf(close, 3, 9, 9), null); assert.deepEqual(reachOf([path(1, 12)], 0, 2, Infinity), { lo: 1, hi: 12 }, 'alone it has nothing to run away from');
});

test('the Guide’s picture: a made-up price that truly fell below its own average three times before this one, each with its weeks after, and not all of them up', () => {
  assert.equal(FELL.length, 4); for (const i of FELL) assert.ok(PRICE[i]! <= AVERAGE[i]! && PRICE[i - 1]! > AVERAGE[i - 1]!, `week ${i}`); const after = FELL.slice(0, 3).map(i => PRICE[i + 56]! - PRICE[i]!); assert.ok(after.every(Number.isFinite) && after.some(v => v > 0.2) && after.some(v => v < -0.1), after.join(' '));
  const scene = SCENES['macro-followed'], th = { bg: '#fff', panel: '#fff', text: '#000', muted: '#777', line: '#ddd', bid: '#00f', ask: '#f60', ui: '#26f', plus: '#83f', dark: false, lut: new Uint8Array(1024) };
  for (const w of [280, 420, 760]) for (const u of [0, 0.1, 0.25, 0.45, 0.68, 0.8, 0.97, 1]) for (const ptr of [null, { x: w - 80, y: 120 }]) {
    const texts: string[] = [], g = new Proxy({}, { get: (_, k) => k === 'measureText' ? (q: string) => ({ width: q.length * 6 }) : (...a: unknown[]) => { if (k === 'fillText') texts.push(String(a[0])); for (const v of a) if (typeof v === 'number') assert.ok(Number.isFinite(v), `${String(k)} at ${u}`); }, set: () => true }) as unknown as CanvasRenderingContext2D;
    scene.draw(g, w, scene.height, u, th, ptr); assert.ok(texts.includes('Today')); assert.equal(texts.filter(q => /%$/.test(q)).length, u >= 0.68 && u < 1 ? 3 : 0, `${w} px at ${u}: ${texts.join('|')}`);
  }
  const at = (x: number, y: number): string => scene.describe!(700, scene.height, x, y) ?? ''; assert.match(at(660, 150), /^One line for each/); assert.equal(at(300, 5), ''); assert.ok([...Array(700).keys()].some(x => [...Array(300).keys()].some(y => /^A day the price fell/.test(at(x, y)))));
});

test('in a low chart only as many figures as there is room for, the one pointed at, this time, the highest and the lowest first; none ever stands outside the plot', () => {
  const drawn = (h: number, top: number, day: boolean): { said: string[]; ys: number[] } => {
    const said: string[] = [], ys: number[] = [], ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? (q: string) => ({ width: q.length * 6 }) : (...a: unknown[]) => { if (k === 'fillText' && a[0]) { said.push(String(a[0])); ys.push(Number(a[2])); } }, set: () => true }) as unknown as CanvasRenderingContext2D;
    const l = { r: { w: 900, h, p: { bg: '#fff', text: '#000', muted: '#777' }, view: { xOf: (q: number, w: number) => q / 864e5 / 400 * w, yOf: (q: number, at: number) => at * (1 - Math.log10(q) / 2) } }, from: 0, price: 10 } as unknown as Lay;
    const figures: Figure[] = [['2012', 9], ['2015', 3], ['2017', 2], ['2020', 1.5], ['2022', 0.8]].map(([name, grew], i) => ({ name: String(name), grew: Number(grew), day: 300, faint: 1, lit: i === 2 }));
    (day ? (o: Parameters<typeof paintEnds>[3]) => paintDay(ctx, l, [...figures, { name: 'now', grew: 0.7, day: 300 }], 1, o) : (o: Parameters<typeof paintEnds>[3]) => paintEnds(ctx, l, [...figures, { name: 'now', grew: 0.7, day: 300 }], o))({ color: '#f00', up: '#00f', down: '#f60', shown: 1, top }); return { said, ys };
  };
  const names = (q: { said: string[] }): string[] => q.said.filter(s => /^(\d{4}|now)/.test(s));
  for (const day of [false, true]) {
    assert.equal(names(drawn(400, 0, day)).length, 6); assert.deepEqual(names(drawn(76, 0, day)), ['2012', '2017', '2020', '2022', 'now'], 'five have room, and the oldest between them goes'); assert.deepEqual(names(drawn(60, 20, day)), ['2017', 'now']);
    for (const [h, top] of [[400, 0], [200, 120], [90, 0], [60, 20], [60, 58], [30, 300]] as const) for (const y of drawn(h, top, day).ys) assert.ok(y >= 7 && y <= h - 7, `${y} in ${h} from ${top}`); assert.deepEqual(drawn(60, 58, day).said, [], 'no room at all: none');
  }
});
