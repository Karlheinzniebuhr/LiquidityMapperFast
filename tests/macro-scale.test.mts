import test from 'node:test';
import assert from 'node:assert/strict';
import { MacroView, Stretch, between, nearly, roomFor, awayTicks, dragZoom, priceTicks, priceZoom, steadyPrice, turnPrices, withRoom, zoomPress, type Fit } from '../src/app/macro/scale.ts';
import { FOOT_H, stripHeights } from '../src/app/macro/chart.ts';

const near = (a: number, b: number, e = 1e-9): void => assert.ok(Math.abs(a - b) <= e * Math.max(1, Math.abs(b)), `${a} is not ${b}`);
const view = (scale: 'log' | 'linear'): MacroView => { const v = new MacroView({ t0: 0, t1: 1000, p0: 1, p1: 100 }); v.scale = scale; return v; };

test('strips under the price: their own height until a hand pulls one, and the prices always keep a quarter of the chart', () => {
  const compass = { id: 'compass', own: 104 }, rsi = { id: 'rsiw', own: 0 }, puell = { id: 'puell', own: 0 }, H = 720;
  assert.deepEqual(stripHeights(H, [], {}), []); assert.deepEqual(stripHeights(H, [compass], {}), [104]); assert.deepEqual(stripHeights(H, [compass, rsi], {}), [104, 92]);
  assert.deepEqual(stripHeights(H, [compass, rsi], { compass: 0.45 }), [324, 36], 'one pulled tall leaves the others what is left of half the chart');
  assert.deepEqual(stripHeights(H, [compass, rsi], { rsiw: 0.3 }), [104, 216]); assert.deepEqual(stripHeights(H, [compass], { compass: 0.03 }), [78], 'no lower than its words need'); assert.deepEqual(stripHeights(H, [rsi], { rsiw: 0.03 }), [34]);
  for (const h of [260, 420, 720, 1400]) for (const tall of [{ compass: 0.9 }, { compass: 0.9, rsiw: 0.9 }, { rsiw: 0.6, puell: 0.6 }] as Record<string, number>[]) { const out = stripHeights(h, [compass, rsi, puell], tall), sum = out.reduce((a, b) => a + b, 0), least = 78 + 34 + 34; assert.ok(sum <= Math.max(least + 60, h - FOOT_H - h * 0.25 + 2), `${h}: ${out}`); assert.ok(out[0]! >= 78 && out[1]! >= 34 && out[2]! >= 34); }
});

test('a doubling is as tall anywhere on the log scale, and prices and pixels go there and back', () => {
  const v = view('log');
  near(v.yOf(1, 400), 400); near(v.yOf(100, 400), 0); near(v.yOf(10, 400), 200);
  near(v.yOf(2, 400) - v.yOf(4, 400), v.yOf(20, 400) - v.yOf(40, 400));
  for (const p of [1.5, 7, 63]) near(v.pOf(v.yOf(p, 400), 400), p);
  assert.ok(v.yOf(0, 400) > 1e5, 'nothing is far below the plot');
  const l = view('linear'); near(l.yOf(50.5, 400), 200); near(l.pOf(200, 400), 50.5);
});

test('panning and zooming keep the price under the pointer on both scales', () => {
  for (const scale of ['log', 'linear'] as const) {
    const v = view(scale), p = v.pOf(120, 400); v.zoomPrice(0.5, 120, 400); near(v.pOf(120, 400), p, 1e-9);
    const q = v.pOf(100, 400); v.pan(0, 60, 500, 400); near(v.pOf(160, 400), q, 1e-9);
    const t = v.tOf(100, 500); v.pan(50, 0, 500, 400); near(v.tOf(150, 500), t);
  }
});

test('the axis has round prices with room between them, whatever the zoom', () => {
  for (const [p0, p1] of [[0.04, 200_000], [15_000, 130_000], [44_000, 52_000], [48_000, 48_300], [0.00001, 0.7], [1, 1.3]] as const) for (const scale of ['log', 'linear'] as const) for (const h of [240, 700]) {
    const v = new MacroView({ t0: 0, t1: 1, p0, p1 }); v.scale = scale;
    const ticks = priceTicks(p0, p1, h, scale), ys = ticks.map(p => v.yOf(p, h));
    assert.ok(ticks.length >= 2 && ticks.length < 40, `${ticks.length} lines from ${p0} to ${p1} at ${h} on ${scale}`);
    for (let i = 1; i < ys.length; i++) assert.ok(ys[i - 1]! - ys[i]! >= 20, `${ticks[i - 1]} and ${ticks[i]} stand ${ys[i - 1]! - ys[i]!} px apart (${p0}-${p1}, ${h}, ${scale})`);
  }
});

test('counted from the current price the axis has round shares and multiples of it, the price itself among them, with room between them', () => {
  for (const [p0, p1, now] of [[0.04, 200_000, 87_000], [15_000, 130_000, 87_123], [44_000, 52_000, 47_311], [80_000, 130_000, 60_000], [0.00001, 0.7, 0.12]] as const) for (const scale of ['log', 'linear'] as const) for (const h of [240, 700]) {
    const v = new MacroView({ t0: 0, t1: 1, p0, p1 }); v.scale = scale; const ticks = awayTicks(p0, p1, now, h, scale), ys = ticks.map(p => v.yOf(p, h));
    assert.ok(ticks.length >= 2 && ticks.length < 40, `${ticks.length} lines`); if (now > p0 && now < p1) assert.ok(ticks.some(p => Math.abs(p / now - 1) < 1e-9), `no nought from ${p0} to ${p1} on ${scale}`);
    for (let i = 0; i < ys.length; i++) { assert.ok(ticks[i]! > 0 && ticks[i]! >= p0 * (1 - 1e-9) && ticks[i]! <= p1 * (1 + 1e-9)); if (i) assert.ok(ys[i - 1]! - ys[i]! >= 20); }
  }
  assert.deepEqual(awayTicks(50, 200, 100, 200, 'linear').map(p => Math.round(p)), [50, 100, 150, 200]); assert.deepEqual(awayTicks(1, 2, 0, 200, 'log'), []);
});

test('room above and below is the share asked for on either scale', () => {
  const g = withRoom(10, 1000, 'log', 0.1, 0.2); near(Math.log(1000 / g.p0) / Math.log(g.p1 / g.p0), 0.9); near(Math.log(10 / g.p0) / Math.log(g.p1 / g.p0), 0.2);
  const f = withRoom(100, 200, 'linear', 0.1, 0.1); near((200 - f.p0) / (f.p1 - f.p0), 0.9);
  assert.ok(withRoom(5, 5, 'log').p1 > 5, 'a price that never moved still has a window');
});

/** What candles from `lo` to `hi` ask for on a log scale: as much again of their own height, three quarters of it over them. */
const fitted = (lo: number, hi: number): Fit => { const tall = Math.log(hi / lo); return { lo, hi, p0: lo * Math.exp(-0.25 * tall), p1: hi * Math.exp(0.75 * tall) }; };
const height = (q: { p0: number; p1: number }): number => Math.log(q.p1 / q.p0), wheel = (v: MacroView, turned: number, still: number, was: Fit | null, fit: Fit | null = was, by = turned): void => { turnPrices(v, { by, turned, still, height: 400, was, fit, top: 126_000 }); };
const onto = (v: MacroView, q: { p0: number; p1: number }): void => { v.p0 = q.p0; v.p1 = q.p1; };

test('in, a turn of the wheel zooms the prices by the days’ own factor about the price held still; back out, it is the window the candles ask for again', () => {
  // Pressed in the middle of it, where the candles stay in sight by themselves.
  const v = view('log'), fit = fitted(8, 12), still = 10; onto(v, fit); const y = v.yOf(still, 400), full = height(fit); wheel(v, 0.9, still, fit); near(height(v), full * 0.9); near(v.yOf(still, 400), y); wheel(v, 0.9, still, fit); near(height(v), full * 0.81); near(v.yOf(still, 400), y); assert.ok(!nearly(v, fit));
  // Out, wherever the pointer is by then.
  wheel(v, 1 / 0.9, 3, fit); near(height(v), full * 0.9); near(v.yOf(still, 400), y); wheel(v, 1 / 0.9, 40, fit); near(v.p0, fit.p0); near(v.p1, fit.p1); assert.ok(nearly(v, fit)); wheel(v, 1.3, 40, fit); near(v.p0, fit.p0); near(v.p1, fit.p1);
  // On equal steps the same, and without a candle in view by the wheel alone.
  const l = view('linear'), of: Fit = { lo: 40, hi: 60, p0: 30, p1: 80 }; onto(l, of); wheel(l, 0.8, 50, of); near(l.p1 - l.p0, 40); near(l.yOf(50, 400), 240); wheel(l, 1.25, 50, of); near(l.p0, 30); near(l.p1, 80); onto(v, { p0: 1, p1: 100 }); wheel(v, 0.5, 10, null); near(v.p0, 10 ** 0.5); near(v.p1, 10 ** 1.5);
});
test('in, the candles in view are kept in sight for as long as they fit, and then it goes into the place pointed at, without a leap', () => {
  // Pointed at the lowest candle, a third of the way down a window far taller below it than above.
  const v = view('log'), fit = fitted(40, 126); onto(v, { p0: 1, p1: 300 }); let was = { p0: v.p0, p1: v.p1 }, lost = 0; for (let i = 0; i < 120; i++) {
    wheel(v, 0.97, 41, fit); const fits = height(v) >= Math.log(126 / 40) / 0.92, all = v.p1 >= 126 && v.p0 <= 40; if (fits) assert.ok(all, `${i}: ${v.p0} to ${v.p1}`); else if (!all) lost++;
    for (const [a, b] of [[was.p0, v.p0], [was.p1, v.p1]]) assert.ok(Math.abs(Math.log(b! / a!)) < 0.13 * Math.log(was.p1 / was.p0), `${i}: ${a} to ${b}`); assert.ok(v.p0 < 41 && v.p1 > 41, 'the candle pointed at is in sight'); was = { p0: v.p0, p1: v.p1 };
  }
  assert.ok(lost > 5); near(height(v), height(fit) / 3, 1e-6);
  // Candles a hand had moved out of sight are not fetched back.
  onto(v, { p0: 45, p1: 60 }); wheel(v, 0.9, 50, fit); near(v.yOf(50, 400), 400 * Math.log(60 / 50) / Math.log(60 / 45), 1e-9);
});
test('a window far too tall for them comes in up to twice as fast as the days, and out it waits for them; a handful of days is never three times as tall as the plot', () => {
  const v = view('log'), few = fitted(8, 12); onto(v, { p0: 0.5, p1: 200 }); const full = height(v); wheel(v, 0.8, 10, few); near(height(v), full * 0.64); for (let i = 0; i < 20 && height(v) > 1.5 * height(few) + 1e-9; i++) wheel(v, 0.8, 10, few); near(height(v), 1.5 * height(few)); wheel(v, 0.8, 10, few); near(height(v), 1.2 * height(few));
  const held = height(v); wheel(v, 1.2, 10, few); near(height(v), held); for (let i = 0; i < 60; i++) wheel(v, 0.8, 10, few); near(height(v), height(few) / 3);
});
test('out, the older and cheaper candles that come in are kept in sight, and where the days are at their end the wheel still brings the prices back', () => {
  const v = view('log'), now = fitted(20, 90), older = fitted(0.05, 90); onto(v, { p0: 15, p1: 120 }); wheel(v, 1.1, 50, now, older); assert.ok(v.p0 <= 0.05 && v.p0 > 0.02 && v.p1 >= 90, `${v.p0} to ${v.p1}`);
  // Some of those in view were out of sight: the ones that come in are not fetched.
  onto(v, { p0: 40, p1: 80 }); wheel(v, 1.1, 50, now, older); near(height(v), 1.1 * Math.log(2)); for (let i = 0; i < 40; i++) wheel(v, 1.17, 50, older, older, 1); near(v.p0, older.p0); near(v.p1, older.p1);
  // A window on its way from a hand's to the candles'.
  assert.deepEqual(between({ p0: 1, p1: 100 }, { p0: 4, p1: 400 }, 0, 'log'), { p0: 4, p1: 400 }); const half = between({ p0: 1, p1: 100 }, { p0: 4, p1: 400 }, 0.5, 'log'); near(half.p0, 2); near(half.p1, 200); near(between({ p0: 1, p1: 100 }, { p0: 3, p1: 300 }, 0.5, 'linear').p1, 200);
});

test('a price asked for beyond the scale widens it by just what it needs, the other edge held, and the scale comes back to where it stood', () => {
  for (const scale of ['log', 'linear'] as const) for (const [price, side] of [[900, 'up'], [scale === 'log' ? 0.05 : -80, 'down']] as const) {
    const H = 400, rest = { p0: 1, p1: 100 }, s = new Stretch(), v = view(scale), set = (q: { p0: number; p1: number }): void => { v.p0 = q.p0; v.p1 = q.p1; }; let now = 1000, at = s.to(rest, price, scale, H, now), last = 0, frames = 0;
    while (at.moving && frames++ < 200) { set(at); const y = v.yOf(price, H); assert.ok(side === 'up' ? at.p1 >= last && at.p0 === rest.p0 : at.p1 === rest.p1); last = at.p1; assert.ok(Number.isFinite(y)); at = s.to(rest, price, scale, H, now += 16); }
    assert.ok(frames > 3 && frames < 40, `there after ${frames} frames`); set(at);
    if (scale === 'log' || side === 'up') near(side === 'up' ? v.yOf(price, H) : H - v.yOf(price, H), 36, 1e-6); else assert.ok(at.p0 > 0, 'never to nothing on equal steps'); assert.deepEqual(s.rest, rest);
    // Nobody asks any more: it stays a moment, for a hand that only passes through, then comes back to the very numbers it left.
    const held = { p0: at.p0, p1: at.p1 }; at = s.to(rest, null, scale, H, now += 16); assert.deepEqual({ p0: at.p0, p1: at.p1 }, held); assert.ok(at.moving); for (frames = 0; at.moving && frames < 400; frames++) at = s.to(rest, null, scale, H, now += 16);
    assert.ok(frames < 150, `back after ${frames} frames`); assert.deepEqual({ p0: at.p0, p1: at.p1 }, rest); assert.equal(s.rest, null);
  }
});
test('a price in sight and clear of the edges widens nothing; without motion it is there and back at once; a hand ends it where it stands', () => {
  const rest = { p0: 1, p1: 100 }; assert.deepEqual(roomFor(rest, 10, 'log', 400), { up: 0, down: 0 }); assert.ok(roomFor(rest, 99, 'log', 400).up > 0, 'too near the edge for its ring and its words'); near(1 - 1 / (1 + roomFor(rest, 100, 'log', 400, 90).up), 90 / 400); near(1 - 1 / (1 + roomFor(rest, 100, 'log', 400, 390).up), 0.34); assert.equal(roomFor(rest, 1.4, 'log', 400, 90).down, roomFor(rest, 1.4, 'log', 400).down, 'the legend is above alone'); assert.deepEqual(roomFor(rest, 0, 'log', 400), { up: 0, down: 0 }); assert.deepEqual(roomFor({ p0: 5, p1: 5 }, 9, 'log', 400), { up: 0, down: 0 });
  const s = new Stretch(); assert.deepEqual(s.to(rest, 10, 'log', 400, 5), { ...rest, moving: false }); const wide = s.to(rest, 1e4, 'log', 400, 6, true); assert.ok(wide.p1 > 1e4 && !wide.moving); assert.equal(s.to(rest, null, 'log', 400, 7, true).p1, 100); s.to(rest, 1e4, 'log', 400, 8, true); s.end(); assert.equal(s.rest, null); assert.deepEqual(s.to(wide, null, 'log', 400, 9), { p0: wide.p0, p1: wide.p1, moving: false });
});

const zoomed = (scale: 'log' | 'linear', follows: boolean, axes = { time: true, price: true }) => {
  const v = new MacroView({ t0: 0, t1: 4000, p0: 1, p1: 10_000 }); v.scale = scale; const z = zoomPress(v, 300, 100, v.pOf(100, 400), axes, follows), to = (x: number, y: number): void => dragZoom(v, z, { x, y }, 1000, 400, f => f, 12_000);
  return { v, z, to };
};
test('a drag with the right button zooms about the place pressed: right and up in, left and down out, as far on the way back as on the way there', () => {
  for (const scale of ['log', 'linear'] as const) {
    const { v, to } = zoomed(scale, false), day = v.tOf(300, 1000), price = v.pOf(100, 400), wide = (): number => scale === 'log' ? Math.log(v.p1 / v.p0) : v.p1 - v.p0, before = wide();
    to(420, -20); assert.ok(Math.abs((v.t1 - v.t0) / 4000 - Math.exp(-0.72)) < 1e-9); assert.ok(Math.abs(wide() / before - Math.exp(-0.72)) < 1e-9); assert.ok(Math.abs(v.xOf(day, 1000) - 300) < 1e-6 && Math.abs(v.yOf(price, 400) - 100) < 1e-6, 'the place stands still');
    to(180, 220); assert.ok(v.t1 - v.t0 > 8000 && wide() > 2 * before); assert.ok(Math.abs(v.xOf(day, 1000) - 300) < 1e-6 && Math.abs(v.yOf(price, 400) - 100) < 1e-6);
    to(300, 100); assert.ok(Math.abs(v.t0) < 1e-6 && Math.abs(v.t1 - 4000) < 1e-6 && Math.abs(v.p1 / 10_000 - 1) < 1e-9 && Math.abs(v.p0 - 1) < 1e-6);
  }
});
test('along the days alone it leaves the prices to the candles, until the hand goes up or down', () => {
  const { v, z, to } = zoomed('log', true); to(500, 104); assert.equal(z.held, null); assert.deepEqual([v.p0, v.p1], [1, 10_000]);
  // The candles have been followed meanwhile; taken in hand, the prices go on from there and do not jump.
  v.p0 = 50; v.p1 = 5000; to(500, 140); assert.equal(z.held, null, 'forty down on a way of two hundred is still along the days'); to(500, 31); assert.equal(z.held, null); to(500, 30); assert.deepEqual(z.held, { y: 31, p0: 50, p1: 5000 }); assert.ok(Math.abs(v.p0 / 50 - 1) < 0.03 && Math.abs(v.p1 / 5000 - 1) < 0.03);
  to(500, -40); assert.ok(v.p1 / v.p0 < 100 && v.p0 > 50); const up = zoomed('log', true); up.to(304, 80); assert.notEqual(up.z.held, null);
});
test('pressed far from the candle of its day it holds on to the candle, which so stays on the chart', () => {
  const v = new MacroView({ t0: 0, t1: 4000, p0: 1, p1: 10_000 }), candle = { h: 5000, l: 3000 }, top = v.yOf(5000, 400), foot = v.yOf(3000, 400), y = (p: number): number => v.yOf(p, 400);
  for (const far of [390, foot + 25, 0]) assert.ok(Math.abs(y(steadyPrice(v, far, 400, candle)) - (top + foot) / 2) < 1e-6, `${far}`); for (const by of [foot + 10, foot - 5, top - 20]) assert.ok(Math.abs(y(steadyPrice(v, by, 400, candle)) - by) < 1e-6, `${by}`); assert.ok(Math.abs(y(steadyPrice(v, 390, 400, null)) - 390) < 1e-6);
  const z = zoomPress(v, 300, 390, steadyPrice(v, 390, 400, candle), { time: true, price: true }, true); dragZoom(v, z, { x: 500, y: 378 }, 1000, 400, f => f, 12_000); dragZoom(v, z, { x: 500, y: 190 }, 1000, 400, f => f, 12_000);
  assert.ok(v.p1 / v.p0 < 60 && y(5000) > 0 && y(3000) < 400, 'three times as near, and the candle is still there');
});
test('on the scale of prices it has a say in the prices alone, on the dates in the days alone', () => {
  const axis = zoomed('log', true, { time: false, price: true }); axis.to(600, 40); assert.deepEqual([axis.v.t0, axis.v.t1], [0, 4000]); assert.ok(axis.v.p1 / axis.v.p0 < 10_000);
  const foot = zoomed('log', false, { time: true, price: false }); foot.to(400, 0); assert.deepEqual([foot.v.p0, foot.v.p1], [1, 10_000]); assert.ok(foot.v.t1 - foot.v.t0 < 4000);
});
test('no zoom of the prices goes to nothing or without end', () => {
  for (const scale of ['log', 'linear'] as const) {
    const v = new MacroView({ t0: 0, t1: 1, p0: 1, p1: 10_000 }); v.scale = scale;
    for (let i = 0; i < 400; i++) v.zoomPrice(priceZoom(v, 0.5, 12_000), 120, 400); assert.ok(v.p1 > v.p0 && v.p1 / v.p0 > 1.0009, `${scale} in: ${v.p0} ${v.p1}`);
    for (let i = 0; i < 400; i++) v.zoomPrice(priceZoom(v, 2, 12_000), 120, 400); assert.ok(Number.isFinite(v.p0) && Number.isFinite(v.p1) && v.p1 > v.p0, `${scale} out: ${v.p0} ${v.p1}`);
    if (scale === 'log') assert.ok(Math.log10(v.p1 / v.p0) < 16.01); else assert.ok(v.p1 - v.p0 < 600_001);
  }
});
