// The running totals over the lanes of a phone's map (lane-curves.ts): which lines a lane of a given width has, how far they go across, and the circles on them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { CIRCLES_FROM, CURVES_FROM, comesIn, paintLaneCurves, roomBeside, stripeStrength, UNDER_CURVES, type CurveLane, type CurveLine } from '../src/app/lane-curves.ts';
import { liqStanding, parseTriggers, type LiqLevels, type LiqStanding } from '../src/app/liq-levels.ts';
import { phoneProbeFacts, probeBoxLines } from '../src/app/liq-box.ts';
import { liqProfile } from '../src/app/liq-levels.ts';
import { View } from '../src/app/view.ts';

const AS_OF = Date.UTC(2026, 11, 29, 12), PRICE = 1000;
const part = (bins: number[][]): Record<string, unknown> => ({ orders: 9, wallets: 9, bins, beyond: { longUsd: 0, shortUsd: 0 }, cut: { longUsd: 0, shortUsd: 0 } });
/** A bin of longs' levels below the price or shorts' above: `usd` in all, `top` of it one trader's. */
const bin = (k: number, usd: number, top: number): number[] => k * 10 < PRICE ? [k, 0, usd, 0, 0, 5, 0, top, 0] : [k, 0, 0, 0, usd, 0, 5, 0, top];
const levels = (bins: number[][]): LiqLevels => parseTriggers({ v: 1, coin: 'BTC', venue: 'hyperliquid', attribution: 'x', snapshot: { asOf: AS_OF, createdAt: AS_OF, fetchedAt: AS_OF + 1000, ordersAt: AS_OF }, mark: PRICE, markAt: AS_OF, step: 10, stops: part(bins), takes: part([]), other: { orders: 0 } }, 'BTC')!.stops!;
const one = levels([[92, 1e6, 9e5], [94, 1e6, 1e5], [105, 5e5, 4.5e5]].map(([k, usd, top]) => bin(k!, usd!, top!))), half = levels([[94, 1e6, 1e5]].map(([k, usd, top]) => bin(k!, usd!, top!)));
const standing = (l: LiqLevels): LiqStanding => liqStanding(l, null);

interface Stroke { color: string; dash: number[]; width: number; alpha: number; xs: number[] }
/** What is drawn: every line, every circle, every filled shape that is none. */
function paint(lanes: CurveLane[]): { lines: Stroke[]; arcs: number[]; fills: number; circles: ReturnType<typeof paintLaneCurves>['circles']; runs: CurveLine[] } {
  const lines: Stroke[] = [], arcs: number[] = []; let dash: number[] = [], xs: number[] = [], round = false, fills = 0;
  const own: Record<string | symbol, unknown> = { globalAlpha: 1, setLineDash: (d: number[]) => { dash = [...d]; }, beginPath: () => { xs = []; round = false; }, moveTo: (x: number) => { xs.push(x); }, lineTo: (x: number) => { xs.push(x); }, arc: (x: number) => { arcs.push(x); round = true; },
    fill: () => { if (!round) fills++; }, fillRect: () => { fills++; }, stroke: () => { if (!round) lines.push({ color: String(own.strokeStyle), dash, width: Number(own.lineWidth), alpha: Number(own.globalAlpha), xs }); } };
  const ctx = new Proxy(own, { get: (o, k) => k in o ? o[k] : () => {}, set: (o, k, v) => { o[k] = v; return true; } }) as unknown as CanvasRenderingContext2D;
  const { circles, lines: runs } = paintLaneCurves(ctx, { lanes, view: new View({ t0: 0, t1: 1, p0: 900, p1: 1100 }), ph: 600, price: PRICE, colors: { candleUp: 'up', candleDown: 'down', bg: 'ground' } });
  return { lines, arcs, fills, circles, runs };
}
const lane = (l: LiqLevels, x0: number, w: number, takes: LiqLevels | null = null): CurveLane => ({ lane: { x0, x1: x0 + w }, levels: l, standing: standing(l), takes: takes && standing(takes), breadth: null });
const reach = (lines: Stroke[], x1: number, w: number, color: string): number => Math.max(0, ...lines.filter(l => l.color === color && l.xs.every(x => x <= x1 && x >= x1 - w)).flatMap(l => l.xs.map(x => x1 - x)));

test('a lane too thin for lines has none and its stripes stay as strong as ever; from there on they come in over a few pixels, never at once', () => {
  assert.deepEqual(paint([lane(one, 0, CURVES_FROM, one)]).lines, []);
  assert.equal(stripeStrength(CURVES_FROM, 'both'), 1); assert.equal(stripeStrength(80, 'both'), UNDER_CURVES); assert.equal(stripeStrength(80, 'levels'), 1, 'one line leaves them as they are'); assert.ok(stripeStrength(80, 'takes') < UNDER_CURVES);
  const inks = [CURVES_FROM + 1, CURVES_FROM + 3, 30].map(w => Math.max(...paint([lane(one, 0, w)]).lines.map(l => l.alpha)));
  assert.ok(inks[0]! < inks[1]! && inks[1]! < inks[2]! && inks[2] === 1, String(inks)); assert.equal(comesIn(30, 14), 1);
});

test('liquidations and stops are a solid line, the take profits over them dashed and in the other colour, each on an edge of the ground\'s; nothing is ever filled', () => {
  const { lines, fills } = paint([lane(one, 100, 60, half)]), ink = lines.filter(l => l.color !== 'ground');
  assert.deepEqual(ink.map(l => [l.color, l.dash.length > 0]), [['down', false], ['up', false], ['up', true]], 'below the price longs sell and the shorts\' take profits buy; above it no take profits stand');
  assert.equal(lines.filter(l => l.color === 'ground').length, ink.length); assert.ok(lines.findLastIndex(l => l.color === 'ground') < lines.findIndex(l => l.color !== 'ground'), 'every edge under every line, so that none hides another');
  assert.equal(fills, 0);
});

test('one scale for every lane: a group with half the dollars has a line half as far across, and the take profits have a scale of their own', () => {
  const small = levels([bin(94, 1e3, 1e3)]), { lines } = paint([lane(one, 0, 60, small), lane(half, 70, 60)]);
  const full = reach(lines, 60, 60, 'down') - 1.5, part = reach(lines, 130, 60, 'down') - 1.5;
  assert.ok(Math.abs(part / full - 0.5) < 0.01, `${part} of ${full}`); assert.ok(full > 50 && full < 55, 'nine tenths of the lane');
  assert.ok(Math.abs(Math.max(...lines.filter(l => l.dash.length).flatMap(l => l.xs.map(x => 60 - x))) - 1.5 - full) < 0.01, 'a thousandth of the dollars, as far across');
});

test('a line begins where its total has come a pixel across, not along the lane\'s edge', () => {
  const far = levels([bin(91, 1e6, 1e5)]), { lines } = paint([lane(far, 0, 60)]), line = lines.find(l => l.color === 'down')!;
  assert.ok(line.xs.filter(x => 60 - x < 2.5).length <= 1, String(line.xs));
  assert.deepEqual(paint([lane(levels([bin(94, 1, 1)]), 0, 60), lane(one, 70, 60)]).lines.filter(l => l.xs.every(x => x <= 60)), [], 'nothing to see: no line');
});

test('circles on the steps one trader makes, at most three a side, once the lane has room for them; a tap finds whose they are', () => {
  assert.deepEqual(paint([lane(one, 0, CIRCLES_FROM)]).circles, []);
  const { circles, arcs } = paint([lane(one, 100, 60, one)]);
  assert.deepEqual(circles.map(c => [c.kind, c.mark.side, c.mark.at]), [['stops', 'long', 925], ['stops', 'short', 1055], ['takes', 'long', 925], ['takes', 'short', 1055]], 'the crowd at 940 has none');
  assert.equal(arcs.length, 4); assert.ok(circles.every(c => c.lane.x0 === 100 && c.x > 100 && c.x < 160 && c.to < c.from));
  const many = levels([91, 92, 93, 94, 95].map((k, i) => bin(k, 1e6 + i, 1e6 + i)));
  assert.deepEqual(paint([lane(many, 0, 100)]).circles.map(c => c.mark.at), [955, 945, 935], 'the largest three');
});

test('take profits alone: their own line dashed, the buys below the price', () => {
  const alone: CurveLane = { ...lane({ ...one, kind: 'takes' }, 0, 60), takes: null }, ink = paint([alone]).lines.filter(l => l.color !== 'ground');
  assert.deepEqual(ink.map(l => [l.color, l.dash.length > 0]), [['up', true], ['down', true]]);
});

test('the box at a finger on a lane: what goes on the way there, the take profits beside it behind their dashes, no distance (the price\'s line has it) and no other side', () => {
  const s = standing(one), f = phoneProbeFacts(s, one, liqProfile(s, 10, 900, 1100, PRICE), 10, 920, PRICE, false, null, standing(half));
  const said = (onMap: boolean): string[] => probeBoxLines(f, { whose: '+PnL', onMap }).map(l => l.label ?? l.text);
  assert.ok(said(false).includes('Distance') && said(false).includes('Same distance, other side')); assert.ok(!said(true).includes('Distance') && !said(true).includes('Same distance, other side'));
  const lines = probeBoxLines(f, { onMap: true }), takes = lines.find(l => l.label === 'Take profits')!;
  assert.equal(lines.find(l => l.label === 'If price gets here')!.text, '$2M'); assert.deepEqual([takes.text, takes.color, takes.mark], ['$1M (50%)', 'buy', 'takes-buy']);
});

test('a name beside the lines: at the lane\'s right edge where they have run off to the left, left of them where they stay by the edge, and never on one', () => {
  // Everyone's lane and a small group's on one scale: far from the price the first lines are at the left, the second's still near the right edge.
  const few = levels([bin(94, 1e5, 1e5)]), { runs } = paint([lane(one, 100, 60, half), lane(few, 170, 60)]), foot = { y0: 520, y1: 590 };
  const big = roomBeside(runs, { x0: 100, x1: 160 }, { x0: 100, x1: 160, ...foot }, 16, 15), small = roomBeside(runs, { x0: 170, x1: 230 }, { x0: 170, x1: 230, ...foot }, 16, 15);
  assert.deepEqual(big, { x0: 144, x1: 160 }, 'the corner is free'); assert.ok(small.x1 < 230 && small.x0 >= 170 && small.x1 - small.x0 === 16, JSON.stringify(small));
  for (const [x0, at] of [[100, big], [170, small]] as const) for (const { lane: own, pts, x, y } of runs) if (own.x0 === x0) for (const q of pts) if (y(q.p) >= foot.y0 && y(q.p) <= foot.y1) assert.ok(x(q.usd) <= at.x0 - 1 || x(q.usd) >= at.x1 + 1, `${x0}: ${x(q.usd)} under ${JSON.stringify(at)}`);
  // Another lane's lines are none of its business, and a lane without any keeps its corner.
  assert.deepEqual(roomBeside(runs, { x0: 0, x1: 60 }, { x0: 0, x1: 60, ...foot }, 16, 15), { x0: 44, x1: 60 });
});

test('a name does not twitch with every new level: where it stood holds while it is clear and near the best place; without room it takes the corner', () => {
  const at = (px: number): CurveLine => ({ lane: { x0: 0, x1: 60 }, pts: [{ p: 0, usd: px }, { p: 100, usd: px }], x: usd => 60 - usd, y: p => p }), where = { x0: 0, x1: 60, y0: 20, y1: 80 }, own = { x0: 0, x1: 60 };
  const first = roomBeside([at(10)], own, where, 16, 15);
  assert.deepEqual(first, { x0: 31, x1: 47 });
  assert.deepEqual(roomBeside([at(8)], own, where, 16, 15, 60 - first.x1), first, 'the line went right by two: it stays');
  assert.deepEqual(roomBeside([at(12)], own, where, 16, 15, 60 - first.x1), { x0: 29, x1: 45 }, 'the line came nearer: it gives way');
  assert.deepEqual(roomBeside([at(3)], own, where, 16, 15, 60 - first.x1), { x0: 38, x1: 54 }, 'a better place far enough off is taken');
  assert.deepEqual(roomBeside([at(10), at(25), at(40), at(52)], own, where, 16, 15), { x0: 44, x1: 60 });
});
