import test from 'node:test';
import assert from 'node:assert/strict';
import { CELL_BAR_MIN, CELL_MARKED, CELL_MAX, CELL_MIN, EDGE, FAR_LEAST, FAR_W, FIGURES_W, GUT_W, ORDERS_MIN, PULL_W, REST_MS, TOTALS_MIN, ZONE, distanceDigits, distanceStep, driftOf, dueToRoll, lanesAt, layLanes, rollStep, scaleEvery, type Lane, type Lanes } from '../src/app/panes/ladder-lanes.ts';
import { WALL, pickWalls, usualAround } from '../src/app/panes/ladder-walls.ts';
import { askAt, binAt, heightOf, lowOf, rowBox, sideBox, splitOf, type View } from '../src/app/panes/ladder-view.ts';
import { keySpans } from '../src/app/panes/ladder-curves-paint.ts';
import { ROW_PX, bookFrame } from '../src/app/panes/ladder-zoom.ts';

/* ---- the lanes ---------------------------------------------------------------------------------------------------------------------------------- */

const lanesOf = (l: Lanes): Lane[] => [l.pull, l.far, l.cells, l.orders, l.scale, l.totals].filter((x): x is Lane => x !== null).sort((a, b) => a.x - b.x);
/** Every width a column can have, on a phone and up to a very wide one, in every arrangement. */
function* everyBook(): Generator<{ l: Lanes; w: number; show: 'both' | 'levels' | 'cumulative'; pull: boolean; cells: number }> {
  for (let w = 200; w <= 1400; w += 7) for (const show of ['both', 'levels', 'cumulative'] as const) for (const pull of [false, true]) for (const cells of [0, 2, 6, 11]) yield { l: layLanes({ w, label: 40, price: 58, show, pull, cells }), w, show, pull, cells };
}

test('no lane lies over another, none runs past the column, and all stand on whole pixels', () => {
  for (const { l, w, show, pull, cells } of everyBook()) {
    if (cells && w < 330) continue; // eleven columns do not fit a narrow book: the lane they share is checked below
    const say = `${w} px, ${show}, pull ${pull}, ${cells} columns`, lanes = lanesOf(l);
    for (const lane of lanes) assert.ok(Number.isInteger(lane.x) && Number.isInteger(lane.w) && lane.w > 0, `${say}: ${JSON.stringify(lane)}`);
    for (let i = 1; i < lanes.length; i++) assert.ok(lanes[i]!.x >= lanes[i - 1]!.x + lanes[i - 1]!.w - 1, `${say}: ${JSON.stringify(lanes)}`);
    assert.ok(lanes[0]!.x >= EDGE && lanes.at(-1)!.x + lanes.at(-1)!.w <= w - EDGE + 1, `${say}: ${JSON.stringify(lanes)}`);
  }
});

test('the scale is as wide as its figures need whatever the book is, and the live price fits its window', () => {
  const widths = new Set([260, 420, 900].map(w => layLanes({ w, label: 40, price: 58, show: 'both', pull: false }).scale.w));
  assert.equal(widths.size, 1); assert.ok([...widths][0]! >= 58 + 12 && [...widths][0]! >= 40 + 2 * GUT_W);
  assert.ok(layLanes({ w: 420, label: 80, price: 90, show: 'both', pull: false }).scale.w >= 80 + 2 * GUT_W, 'a coin with a long price gets a wider one');
});

test('a narrow book keeps its orders and lets the totals go; what was asked for is not drawn when switched off', () => {
  const at = (w: number, show: 'both' | 'levels' | 'cumulative' = 'both', pull = false): Lanes => layLanes({ w, label: 40, price: 58, show, pull });
  for (let w = 200; w <= 1000; w += 5) { const l = at(w); if (l.totals) { assert.ok(l.totals.w >= TOTALS_MIN); assert.ok(l.orders.w >= ORDERS_MIN, `${w} px`); assert.ok(l.orders.w > l.totals.w * 0.9, 'the orders have the larger part'); } }
  assert.equal(at(200).totals, null); assert.equal(at(260).totals, null, 'a narrow book gives the orders their room'); assert.ok(at(420).totals);
  assert.equal(at(420, 'levels').totals, null); assert.equal(at(420).pull, null); assert.equal(at(420, 'both', true).pull!.w, PULL_W);
  const alone = at(420, 'cumulative'); assert.equal(alone.orders.w, FIGURES_W, 'the totals alone keep the sizes beside the scale'); assert.ok(alone.totals!.w > at(420).totals!.w);
});

test('the walls\' distances have a lane of their own only where no totals\' lane carries them and the bars can spare it', () => {
  assert.equal(layLanes({ w: 420, label: 40, price: 58, show: 'both', pull: false }).far, null);
  const wide = layLanes({ w: 420, label: 40, price: 58, show: 'levels', pull: false }); assert.equal(wide.far!.w, FAR_W); assert.ok(wide.orders.w >= FAR_LEAST);
  assert.equal(layLanes({ w: 250, label: 40, price: 58, show: 'levels', pull: false }).far, null);
});

test('Aggregated: the exchanges\' columns stand beside the bar, marked where they are wide enough, no wider than a figure needs', () => {
  for (const { l, w, show, cells } of everyBook()) {
    if (!cells) { assert.equal(l.cells, null); continue; }
    assert.ok(l.cells!.cw >= CELL_MIN && l.cells!.cw <= CELL_MAX); assert.equal(l.cells!.w, l.cells!.cw * cells);
    if (w >= 420 && show !== 'cumulative') { assert.ok(l.orders.w >= CELL_BAR_MIN); assert.ok(l.cells!.cw >= CELL_MARKED, `${w} px, ${cells} columns: ${l.cells!.cw}`); }
  }
});

test('a book at x is the same lanes moved there', () => {
  const l = layLanes({ w: 420, label: 40, price: 58, show: 'both', pull: true, cells: 3 }), at = lanesAt(l, 250);
  assert.equal(lanesAt(l, 0), l);
  for (const key of ['pull', 'cells', 'orders', 'scale', 'totals'] as const) { assert.equal(at[key]!.x, l[key]!.x + 250); assert.equal(at[key]!.w, l[key]!.w); }
  assert.equal(at.cells!.n, 3);
});

/* ---- what the scale writes ---------------------------------------------------------------------------------------------------------------------- */

test('the scale writes round prices, far enough apart to be read and near enough to find any row by them', () => {
  for (const step of [0.1, 0.5, 1, 2, 2.5, 5, 10, 15, 20, 25, 50, 100, 250, 500]) for (const rowH of [ROW_PX, 22, 28, 34, 40]) {
    const every = scaleEvery(step, rowH), px = every * rowH;
    assert.ok(px >= 60, `${step}: every ${every} rows is ${px} px`); assert.ok(px <= 120 || every === 1 || [1, 2, 4, 5, 10].find(m => m * rowH >= 60) === every, `${step} at ${rowH} px: ${px} px apart`);
  }
  assert.equal(scaleEvery(20) * 20, 100); assert.equal(scaleEvery(10) * 10, 50); assert.equal(scaleEvery(25) * 25, 100); assert.equal(scaleEvery(50) * 50, 200, 'of two that stand well apart the rounder one'); assert.equal(scaleEvery(100) * 100, 500);
});

test('the totals are read at round distances: 1, 2.5 and 5 times a power of ten, never closer than their figures need, written as they are', () => {
  for (let px = 200; px <= 2e6; px *= 1.37) {
    const d = distanceStep(px), m = d / 10 ** Math.floor(Math.log10(d) + 1e-9);
    assert.ok([1, 2.5, 5, 10].some(x => Math.abs(m - x) < 1e-6), `${px}: ${d}`); assert.ok(d * px >= 64 - 1e-6 && d * px <= 64 * 2.6, `${px}: ${d * px} px apart`);
    assert.equal(Number((d * 100).toFixed(distanceDigits(d))), Number((d * 100).toPrecision(6)), 'its digits say all of it');
  }
  assert.equal(distanceStep(0), 0); assert.equal(distanceStep(Number.NaN), 0);
  assert.deepEqual([0.0025, 0.005, 0.01, 0.00025].map(distanceDigits), [2, 1, 0, 3]);
});

/* ---- the book follows the price ----------------------------------------------------------------------------------------------------------------- */

test('the rows stand still while the price is near the middle, roll back once it is away, and rest between two rolls unless it runs far', () => {
  assert.equal(driftOf(1005, 10, 0), 0, 'a price in the middle of its row stands on the middle line'); assert.ok(Math.abs(driftOf(1009, 10, 0) + 0.4) < 1e-9, 'nearer the top of its row: above it'); assert.equal(driftOf(1005, 10, -4), -4, 'four rows above it');
  const due = (drift: number, sinceMs: number): boolean => dueToRoll({ drift, rows: 40, sinceMs });
  assert.equal(due(ZONE, 1e9), false); assert.equal(due(ZONE + 0.1, REST_MS), true); assert.equal(due(-ZONE - 0.1, REST_MS), true);
  assert.equal(due(ZONE + 0.1, REST_MS - 1), false, 'just rolled'); assert.equal(due(13, 0), true, 'a third of the rows away: at once');
});

test('a roll comes nearer with every frame, whatever the frames are, and arrives', () => {
  for (const dt of [4, 16.7, 48]) {
    let at = 5, n = 0;
    while (at !== 0 && n < 500) { const next = rollStep(at, 0, dt); assert.ok(next < at && next >= 0); at = next; n++; }
    assert.equal(at, 0); assert.ok(n * dt < 500, `${n * dt} ms`);
  }
  assert.equal(rollStep(3, 3, 16), 3); assert.equal(rollStep(5, 0, 0), 5);
});

/* ---- the walls ---------------------------------------------------------------------------------------------------------------------------------- */

const quiet = (n: number): number[] => Array.from({ length: n }, (_, i) => 100 + (i * 37) % 40);
const pick = (values: number[], o: Partial<Parameters<typeof pickWalls>[1]> = {}): number[] => pickWalls(values, { from: 0, to: values.length - 1, lo: 0, hi: values.length - 1, ...o }).map(w => w.bin);

test('a wall is a row that holds far more than the rows around it: none in an even book, the largest first, never two in one', () => {
  assert.deepEqual(pick(quiet(40)), [], 'an even book has none, whatever its largest row is');
  const v = quiet(40); v[10] = 400; v[25] = 300; assert.deepEqual(pick(v), [10, 25]);
  v[11] = 390; assert.deepEqual(pick(v), [10, 25], 'the row beside a wall is part of it');
  assert.ok(pickWalls(v, { from: 0, to: 39, lo: 0, hi: 39 })[0]!.times > 3, 'and it says how many times the usual row it is');
  assert.deepEqual(pick([]), []); assert.deepEqual(pick([0, 0, 0]), []);
});

test('a row is judged against its own neighbourhood: a book that is deep far out has no wall for that', () => {
  const v = Array.from({ length: 60 }, (_, i) => 100 * 1.08 ** i); assert.deepEqual(pick(v), [], 'growing with the distance, every row like its neighbours');
  v[20] = v[20]! * 3; assert.deepEqual(pick(v, { to: 34 }), [20], 'one that stands out near the price is a wall');
  assert.equal(usualAround([1, 2, 3, 4, 100], 4, 0, 4), 2.5); assert.equal(usualAround([5], 0, 0, 0), 0);
});

test('by the price every row is large: none of that slope is a wall for the smaller rows beyond it', () => {
  // From the price outward, as a live book stood (BTC, rows of $20): the second row is 1.4 times the middle one of its eight neighbours and longer than none of the next ones.
  const asks = [404, 575, 562, 559, 464, 446, 335, 223, 193, 374, 190, 171, 112, 122, 297, 212, 245], held = (i: number): boolean => i === 1;
  assert.ok(asks[1]! / usualAround(asks, 1, 0, asks.length - 1) > WALL.hold); assert.deepEqual(pick(asks, { held }), []);
  asks[10] = 622; assert.deepEqual(pick(asks, { held }), [10], 'a row that stands alone is one');
});

test('few of them: no more than asked for, and none that is small beside the largest', () => {
  const v = quiet(60); for (const [i, x] of [[5, 900], [15, 800], [25, 700], [35, 600], [45, 500]] as const) v[i] = x;
  assert.deepEqual(pick(v), [5, 15, 25]); assert.deepEqual(pick(v, { most: 1 }), [5]);
  const w = quiet(60); w[5] = 2_000; w[30] = 400; assert.deepEqual(pick(w), [5], 'four times its neighbours, a fifth of the largest');
});

test('a level listed wider than a row is no wall: its size is spread over the rows, at which price it rests is not known', () => {
  const v = quiet(40), usual = usualAround(v, 20, 0, 39); v[20] = v[21] = usual * 3; assert.deepEqual(pick(v), []);
  v[21] = usual * 2.9; assert.deepEqual(pick(v), [20], 'two sizes are two orders');
});

test('a wall stays one until it clearly is none, so its light does not flicker with the orders', () => {
  const v = quiet(40), usual = usualAround(v, 20, 0, 39); v[20] = usual * (WALL.times + WALL.hold) / 2;
  assert.deepEqual(pick(v), []); assert.deepEqual(pick(v, { held: i => i === 20 }), [20]);
  v[20] = usual * (WALL.hold - 0.05); assert.deepEqual(pick(v, { held: i => i === 20 }), []);
  // Two rows of the same size: the one that is a wall already keeps its place.
  const w = quiet(40); w[10] = 400; w[11] = 410; assert.deepEqual(pick(w), [11]); assert.deepEqual(pick(w, { held: i => i === 10 }), [10]);
});

/* ---- the rows on the canvas --------------------------------------------------------------------------------------------------------------------- */

const viewOf = (o: { mark: number; step: number; rowH: number; offset: number }): View => {
  const head = 45, h = 700, f = bookFrame({ ...o, head, h }), bin0 = f.top - f.rows - 10;
  return { step: o.step, mark: o.mark, bin0, nBins: f.rows + 30, markBin: Math.floor(o.mark / o.step) - bin0, top: f.top - bin0, rows: f.rows, lo: f.top - bin0 - f.rows + 1, hi: f.top - bin0, head, yEnd: f.yEnd, y0: f.y0, rowH: o.rowH, ym: f.yc + driftOf(o.mark, o.step, o.offset) * o.rowH };
};

test('the rows stand edge to edge on whole pixels, and a height finds the row drawn there, at any zoom', () => {
  for (const rowH of [17, 19.3, 26.6, 33.9]) for (const offset of [0, 2, -3.37]) {
    const v = viewOf({ mark: 48_376.7, step: 20, rowH, offset });
    for (let bin = v.lo; bin <= v.hi; bin++) {
      const { y, h } = rowBox(v, bin); assert.ok(Number.isInteger(y) && Number.isInteger(h)); if (bin > v.lo) assert.equal(y + h, rowBox(v, bin - 1).y);
      assert.equal(binAt(v, y + h / 2), bin);
      assert.ok(Math.abs(heightOf(v, lowOf(v, bin) + v.step / 2) - (y + h / 2)) <= 1.01, 'a price stands where its row is');
    }
  }
});

test('the price\'s own row is parted at the price: asked above it, bid below, neither part too thin to point at', () => {
  for (const at of [0.02, 0.3, 0.5, 0.98]) {
    const v = viewOf({ mark: 48_360 + 20 * at, step: 20, rowH: 17, offset: 0 }), box = rowBox(v, v.markBin), split = splitOf(v), ask = sideBox(v, v.markBin, true), bid = sideBox(v, v.markBin, false);
    assert.ok(ask.h >= 6 && bid.h >= 6); assert.equal(ask.y, box.y); assert.equal(ask.y + ask.h, split); assert.equal(bid.y, split); assert.equal(bid.y + bid.h, box.y + box.h);
    assert.equal(askAt(v, v.markBin, split - 1), true); assert.equal(askAt(v, v.markBin, split), false);
    assert.equal(askAt(v, v.markBin + 1, 0), true); assert.equal(askAt(v, v.markBin - 1, 999), false); assert.deepEqual(sideBox(v, v.markBin + 2, true), rowBox(v, v.markBin + 2));
  }
});

/* ---- the lines' key -------------------------------------------------------------------------------------------------- */

test('the lines\' key has an entry for each line that fits, evenly wide', () => {
  for (const n of [3, 5, 8]) for (const room of [70, 118, 132, 200, 400]) {
    const spans = keySpans(n, 100, room), w = spans[1]!.x0 - spans[0]!.x0;
    assert.ok(w >= 24 && w <= 30); assert.ok(spans.length <= n && spans.at(-1)!.x1 <= 100 + room); assert.ok(spans.length === n || (spans.length + 1) * 24 > room + 2, `${n} in ${room}: ${spans.length}`);
    for (const [i, s] of spans.entries()) assert.equal(s.x0, 100 + i * w);
  }
  assert.equal(keySpans(5, 0, 120).length, 5, 'five on the narrowest phone');
});
