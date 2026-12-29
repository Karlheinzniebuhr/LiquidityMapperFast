import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_REACH, FULL_LEAST, FULL_MOST, LINE_HELD, REACHES, STEP_WALL, baseOf, farText, firstWidth, fullBar, lineAt, middle, partWithin, peakOf, perStep, planSteps, pricesOf, reachWorth, readReach, roundStep, rowOfUnit, rowsOf, sizeOf, stepReach, stepWalls, unitOf, unitsIn, unitsOf, type Side, type Steps } from '../src/app/panes/book-steps.ts';

const near = (a: number, b: number, tol = 1e-9): boolean => Math.abs(a - b) <= tol * Math.max(1, Math.abs(a), Math.abs(b));
/** Prices from a coin of a fraction of a cent to Bitcoin, reaches and heights a book can have. */
function* plans(): Generator<{ mark: number; reach: number; rows: number; s: Steps }> {
  for (const mark of [0.00000812, 0.0713, 1.0003, 7.77, 143.21, 3_412.5, 48_927.4, 104_233]) for (const reach of [0.0025, 0.005, 0.01, 0.02, 0.05, 0.1]) for (const rows of [6, 9, 14, 22, 31, 44]) yield { mark, reach, rows, s: planSteps({ mark, reach, rows }) };
}

test('the rows fill the room and no more: round steps, near ones even, the rest wider, out to about the reach', () => {
  for (const { mark, reach, rows, s } of plans()) {
    const say = `${mark} ±${reach} in ${rows}: ${JSON.stringify(s)}`, m = s.step / 10 ** Math.floor(Math.log10(s.step) + 1e-9);
    assert.ok([1, 1.5, 2, 2.5, 3, 4, 5, 6, 8].some(x => near(x, m, 1e-6)), say);
    assert.ok(s.even + s.wides <= rows && s.even >= 2 && s.wides >= 1 && s.wide >= 2, say);
    const far = unitsIn(s) * s.step / mark; assert.ok(far > reach * 0.72 && far < reach * 1.6, `${say}: ${far}`);
    assert.ok(near(s.per * s.base, s.step, 1e-6) && Number.isInteger(s.per) && s.per >= 4, say);
  }
  const s = planSteps({ mark: 48_927, reach: 0.05, rows: 31 });
  assert.equal(s.step, 20); assert.equal(s.even, 24, 'even rows to about 1 %'); assert.equal(s.wide * s.step, 300);
});

test('each even step belongs to one row, and a row gives back the prices it was found by', () => {
  for (const { mark, s } of plans()) {
    const rows = rowsOf(s), line = lineAt(mark, s.step, null);
    assert.equal(rows[0]!.from, 0); for (let i = 1; i < rows.length; i++) assert.equal(rows[i]!.from, rows[i - 1]!.to);
    for (let u = 0; u < unitsIn(s); u++) { const k = rowOfUnit(s, u); assert.ok(u >= rows[k]!.from && u < rows[k]!.to); }
    assert.equal(rowOfUnit(s, unitsIn(s)), -1); assert.equal(rowOfUnit(s, -3), 0);
    for (const ask of [false, true]) rows.forEach((r, k) => { const [lo, hi] = pricesOf(r, ask, line, s.step); assert.ok(lo < hi); assert.equal(rowOfUnit(s, unitOf((lo + hi) / 2, ask, line, s.step)), k, `${mark} ${ask} ${k}`); });
  }
});

test('the rows stay on one line of the grid while the price ticks around half way, and further while one is read', () => {
  assert.equal(lineAt(100.4, 1, null), 100); assert.equal(lineAt(100.55, 1, 100), 100, 'just past half way: the line held'); assert.equal(lineAt(100.55, 1, null), 101);
  assert.equal(lineAt(100.65, 1, 100), 101); assert.equal(lineAt(100.45, 1, 101), 101, 'and it does not go back at once');
  assert.equal(lineAt(100 + LINE_HELD - 0.1, 1, 100, true), 100); assert.equal(lineAt(100 + LINE_HELD + 0.1, 1, 100, true), 103);
});

test('every order is counted once, those between the line and the price in the first row, and a wide row writes its whole size', () => {
  const s: Steps = { step: 10, base: 1, per: 10, even: 4, wide: 5, wides: 2 }, line = 100, n = unitsIn(s);
  // Bids of 1 in every step of 1 from 860 to 1003 (the price is 1004: over the line), asks from 1004 to 1140.
  const bid: Side = { bin0: 860, values: Array.from({ length: 144 }, () => 1) }, ask: Side = { bin0: 1004, values: Array.from({ length: 137 }, () => 1) };
  const b = unitsOf(bid, false, line, s), a = unitsOf(ask, true, line, s);
  assert.equal(b[0], 14, 'the ten under the line and the four over it'); assert.equal(a[0], 6, 'the asks do not begin before the price');
  assert.equal(b.reduce((x, y) => x + y), 10 * n + 4); assert.equal(a.reduce((x, y) => x + y), 10 * n - 4);
  const rows = rowsOf(s), first = { bid: firstWidth(1004, line, 10, false), ask: firstWidth(1004, line, 10, true) };
  assert.ok(near(first.bid, 1.4) && near(first.ask, 0.6));
  for (const [of, f] of [[b, first.bid], [a, first.ask]] as const) for (const r of rows) assert.ok(near(perStep(sizeOf(of, r), r, f), 10), 'an even book has bars of one length, across the wider rows too');
  assert.equal(sizeOf(b, rows[4]!), 50, 'what is written is what the row holds');
  assert.equal(peakOf({ bin0: 900, values: Array.from({ length: 100 }, (_, i) => i === 37 ? 9 : 1) }, false, 6, line, s), 937);
});

test('the scale: the usual row is never lost and never fills the lane, the longest bar has room up to four usual ones, and it holds still', () => {
  assert.equal(middle([3, 0, 1, 2]), 2); assert.equal(middle([4, 2]), 3); assert.equal(middle([0, 0]), 0);
  for (const usual of [0.004, 1, 37, 260, 8_100]) for (const k of [1, 1.4, 2.6, 3.9, 12, 900]) {
    const full = fullBar(usual, usual * k); assert.ok(full >= usual * FULL_LEAST * (1 - 1e-9), `${usual} ${k}: ${full}`); assert.ok(full <= usual * FULL_MOST * 1.51, `${usual} ${k}: ${full}`); if (k <= FULL_MOST) assert.ok(full >= usual * k * (1 - 1e-6));
  }
  const held = fullBar(100, 380); assert.equal(fullBar(104, 392, held), held); assert.equal(fullBar(97, 300, held), held, 'a little smaller: the same'); assert.notEqual(fullBar(30, 100, held), held);
  assert.equal(fullBar(0, 0, 500), 500); assert.equal(fullBar(0, 0), 1);
});

test('the walls: what stands far over its neighbours and is worth naming, one a row, no more than four, and one stays until it is clearly none', () => {
  const s: Steps = { step: 1, base: 0.1, per: 10, even: 20, wide: 5, wides: 4 }, flat = (): Float64Array => Float64Array.from({ length: 40 }, () => 10);
  assert.deepEqual(stepWalls(flat(), s, 10), []);
  const u = flat(); u[6] = 40; u[23] = 60; u[24] = 55; u[33] = 21; const walls = stepWalls(u, s, 10);
  assert.deepEqual(walls.map(w => w.unit), [23, 6], 'the larger one of two in a row, the largest first; twice its neighbours is not a wall yet');
  assert.ok(walls.every(w => w.row === rowOfUnit(s, w.unit) && w.times >= STEP_WALL.times));
  assert.ok(stepWalls(u, s, 10, k => k === 33).some(w => w.unit === 33), 'one that is a wall already stays');
  const many = flat(); for (const k of [2, 6, 10, 14, 18, 30]) many[k] = 50; assert.equal(stepWalls(many, s, 10).length, STEP_WALL.most);
  const thin = Float64Array.from({ length: 40 }, (_, i) => i < 5 ? 10 : i === 30 ? 3 : 0); assert.deepEqual(stepWalls(thin, s, 10), [], 'a small order far out in an empty book is none');
  assert.deepEqual(stepWalls(new Float64Array(40), s, 0), []);
});

test('a level counts by its part inside the edge, on either side', () => {
  for (const [lo, hi, bid, ask] of [[100, 100, 1, 1], [90, 90, 0, 1], [110, 110, 1, 0], [90, 110, 0.5, 0.5], [95, 115, 0.75, 0.25], [80, 95, 0, 1], [101, 109, 1, 0]] as const) {
    assert.equal(partWithin(lo, hi, 100, false), bid, `${lo} to ${hi}`); assert.equal(partWithin(lo, hi, 100, true), ask, `${lo} to ${hi}`);
  }
});

test('how far it reaches: the choices, one step at a time, and less where the books end before it', () => {
  assert.equal(readReach(2), 2); for (const x of [undefined, null, '5', 3, NaN]) assert.equal(readReach(x), DEFAULT_REACH);
  assert.equal(stepReach(5, 1), 10); assert.equal(stepReach(10, 1), 10); assert.equal(stepReach(1, -1), 1); for (const r of REACHES) assert.ok(REACHES.includes(stepReach(r, 1)));
  assert.equal(reachWorth(0.05, 0.31, null), 0.05); assert.equal(reachWorth(0.05, 0.0026, null), 0.0025, 'a book that lists a quarter of a percent'); assert.equal(reachWorth(0.05, 0, null), 0.05);
  assert.equal(reachWorth(0.05, 0.0112, null), 0.01); assert.equal(reachWorth(0.05, 0.0122, 0.01), 0.01, 'the one in use stays while the book ends about there'); assert.equal(reachWorth(0.05, 0.0122, null), 0.02);
  assert.equal(reachWorth(0.01, 0.3, 0.05), 0.01, 'one asked for less');
});

test('steps are round and the finest grid divides them', () => {
  for (const want of [0.00037, 0.0113, 0.9, 1.7, 17.2, 430]) { const s = roundStep(want); assert.ok(s / want < 1.3 && s / want > 0.77, `${want}: ${s}`); const b = baseOf(s); assert.ok(near(Math.round(s / b) * b, s, 1e-6) && s / b >= 4 - 1e-6, `${s}: ${b}`); }
});

test('no two rows say the same distance, whatever the reach', () => {
  for (const reach of [0.0025, 0.005, 0.01, 0.02, 0.05, 0.1]) for (const mark of [0.31, 3.7, 816, 48_868.5, 99_990]) for (const rows of [10, 20, 31, 44]) {
    const s = planSteps({ mark, reach, rows }), said = rowsOf(s).map(r => farText(r.to * s.step / mark, (r.to - r.from) * s.step / mark));
    assert.equal(new Set(said).size, said.length, `${reach} ${mark} ${rows}: ${said.join(' ')}`);
  }
  assert.equal(farText(0.0024, 0.0004), '0.24%'); assert.equal(farText(0.016, 0.006), '1.6%'); assert.equal(farText(0.000082, 0.000082), '0.008%');
});
