// What followed the earlier times a price crossed a line (macro/followed.ts): which days count, what is taken from each, and nothing that was not known.
import test from 'node:test';
import assert from 'node:assert/strict';
import { MOST_PATHS, anyOn, countOn, momentOn, momentsOf, overOn, pathsOf, reachOf, swingsOn, type Asking, type Path } from '../src/app/macro/followed.ts';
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
function asking(close: Float64Array, more: Partial<Asking> = {}): Asking & { n: number } { return { read: i => close[i]!, line: () => 100, close, n: close.length, days: 100, scaled: false, ...more }; }
const flat = (p: number, n: number): number[] => Array.from({ length: n }, () => p), price = Float64Array.from([...flat(110, 200), ...flat(90, 40), ...flat(120, 40), ...flat(80, 35), ...flat(160, 100), 90]);

test('each earlier time that went the same way, from its own day and price; its lowest day, and the day it was over', () => {
  const q = asking(price), all = momentsOf(q.read, q.line, q.n), now = all.at(-1)!; assert.deepEqual(all.map(m => `${m.day} ${m.to}`), ['200 below', '240 above', '280 below', '315 above', '415 below']);
  const { paths, all: n } = pathsOf(q, all, now); assert.equal(n, 2); assert.deepEqual(paths.map(p => p.day), [200, 280]);
  assert.deepEqual([0, 39, 40, 79, 80, 100].map(k => paths[0]!.grew[k]), [1, 1, 120 / 90, 120 / 90, 80 / 90, 80 / 90]); assert.equal(paths[0]!.low, 80); assert.equal(paths[0]!.high, 40); assert.equal(paths[0]!.over, 40); assert.equal(paths[0]!.grew.length, 101);
  assert.deepEqual(countOn(paths, 100), { up: 1, down: 1, of: 2 }); assert.deepEqual(countOn(paths, 40), { up: 2, down: 0, of: 2 }); assert.deepEqual(countOn(paths, 0), { up: 0, down: 0, of: 2 }); assert.deepEqual(countOn(paths, 101), { up: 0, down: 0, of: 0 });
});

test('nothing after the day a time began is shown beside it: an earlier one that is not that old ends there', () => {
  const q = asking(price), all = momentsOf(q.read, q.line, q.n), [first, , third] = all, { paths } = pathsOf(q, all, third!); assert.deepEqual(paths.map(p => p.day), [first!.day]); assert.equal(paths[0]!.grew.length, third!.day - first!.day + 1);
  const cut = price.slice(0, third!.day + 1), then = asking(cut); assert.deepEqual(pathsOf(then, momentsOf(then.read, then.line, then.n), third!), pathsOf(q, all, third!), 'the same with the days after it cut off');
  assert.deepEqual(pathsOf(q, all, first!), { all: 0, paths: [] }); assert.equal(paths[0]!.over, 40, 'the month back had gone by when the next one began'); assert.deepEqual(countOn(paths, 90), { up: 0, down: 0, of: 0 });
});

test('laid on a later day of its own, a time shows what came after that day alone: what it had gained before is gone from it', () => {
  const q = asking(price), all = momentsOf(q.read, q.line, q.n), now = all.at(-1)!, own = pathsOf(q, all, now).paths, late = pathsOf({ ...q, since: 40 }, all, now).paths; assert.deepEqual(late.map(p => p.day), [200, 280]); assert.deepEqual([own[0]!.grew[40], late[0]!.grew[0]], [120 / 90, 1]);
  for (const [i, p] of late.entries()) for (let d = 0; d <= 60; d++) assert.ok(Math.abs(p.grew[d]! - own[i]!.grew[40 + d]! / own[i]!.grew[40]!) < 1e-12, `${p.day} on day ${d}`); assert.equal(late[0]!.over, 40, 'when it was over is still counted from the day it began'); assert.deepEqual(late.map(p => p.grew.length), [101, 96], 'no further than was known when this one began');
  // Scaled to today's swings it stays one time on the day it is laid on.
  for (const p of pathsOf({ ...q, since: 40, scaled: true }, all, now).paths) assert.equal(p.grew[0], 1);
});

test('what a count is held against: any day at all, of those whose price so many days on was known', () => {
  const c = Float64Array.from([1, 2, 3, 2, 2, 5, NaN, 4]); assert.deepEqual(anyOn(c, 0, 7, 1), { up: 3, of: 5 }); assert.deepEqual(anyOn(c, 0, 5, 2), { up: 2, of: 4 }); assert.deepEqual(anyOn(c, 3, 5, 2), { up: 1, of: 1 }); assert.deepEqual(anyOn(c, 3, 4, 2), { up: 0, of: 0 }); assert.deepEqual(anyOn(price, 0, price.length - 1, price.length), { up: 0, of: 0 });
});

test('of many times the newest are shown and all are counted', () => {
  const close = Float64Array.from([...flat(110, 200), ...Array.from({ length: 11 }, () => [...flat(90, 35), ...flat(110, 35)]).flat(), 90]), q = asking(close), all = momentsOf(q.read, q.line, q.n), got = pathsOf(q, all, all.at(-1)!);
  assert.equal(got.all, 11); assert.equal(got.paths.length, MOST_PATHS); assert.deepEqual(got.paths.map(p => p.day), Array.from({ length: MOST_PATHS }, (_, i) => 200 + 70 * (11 - MOST_PATHS + i)));
});

test('brought to how much the price moves now, a growth keeps its direction and its days, and only its size changes', () => {
  // A year of swings of 4 % a day before the first time, of 1 % before the second.
  const walk = (days: number, by: number, from: number): number[] => { const out: number[] = []; for (let i = 0; i < days; i++) out.push(from * (i % 2 ? 1 + by : 1)); return out; }, close = Float64Array.from([...walk(400, 0.04, 110), ...walk(60, 0.04, 80), ...walk(500, 0.01, 200), 90]), q = asking(close, { scaled: true }), all = momentsOf(q.read, q.line, q.n), now = all.at(-1)!;
  assert.ok(Math.abs(swingsOn(close, 399) - Math.log(1.04)) < 0.001); assert.ok(Math.abs(swingsOn(close, now.day - 1) - Math.log(1.01)) < 0.0005); assert.ok(Number.isNaN(swingsOn(close, 1)));
  const [as] = pathsOf({ ...q, scaled: false }, all, now).paths, [to] = pathsOf(q, all, now).paths, k = swingsOn(close, now.day) / swingsOn(close, as!.day); assert.ok(k > 0 && k < 1.2, `${k}`);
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
