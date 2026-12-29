/**
 * The running totals over the lanes of levels on a phone's map, as over the columns of its Liq tab (panes/liq-pane.ts `#paintMountains`): what goes on the
 * way from the price to each price, liquidations and stops as a solid line, take profits dashed, both from the lane's right edge. Until 2026-12-29 each
 * group's take profits were dashes in a lane of their own, which a phone has no room for. Never filled, so that the stripes under them stay readable.
 *
 * A lane is as wide as the chart leaves it (pulling the chart makes it wider), so what it shows goes by its width: under `CURVES_FROM` the stripes alone;
 * from there the lines; from `CIRCLES_FROM` a circle on each step that one trader makes, in place of the stripes' diamonds. Each comes in over a few
 * pixels, so that nothing jumps while the chart is pulled. One scale for every lane, as everyone's levels are the two groups' together; the take
 * profits' own, for they are many times smaller.
 */
import { TAKE_DASH, binsPerRow, liqCurves, liqProfile, type CurvePoint, type Lane, type LevelsKind, type LiqLevels, type LiqProfile, type LiqStanding } from './liq-levels.ts';
import { paintOneTrader, type TakeBreadth } from './take-breadth.ts';
import { traderSteps, type TraderStep } from './one-trader.ts';
import type { View } from './view.ts';

export const CURVES_FROM = 14;
export const CIRCLES_FROM = 36;
/** Over how many pixels of a lane's width a thing comes in. */
const FADE = 4;
/** How far across its lane the longest line goes, and how far inside the edge it begins. */
const REACH = 0.9, INSET = 1.5;
/** The stripes' strength under two lines, and that of take profits alone, dashes under a dashed line. */
export const UNDER_CURVES = 0.8, UNDER_DASHES = 0.6;
/** The least width of a step that gets a circle, and the most circles on a side of a lane. */
const STEP_W = 6, CIRCLES = 3;
/** How much of a thing that begins at `from` px shows on a lane `w` px wide. */
export const comesIn = (w: number, from: number): number => Math.max(0, Math.min(1, (w - from) / FADE));

interface Colors { candleUp: string; candleDown: string; bg: string }
/** A lane with the levels its stripes are of, what still stands of them, and the take profits drawn over them (null: none asked for, or not here yet). */
export interface CurveLane { lane: Lane; levels: LiqLevels; standing: LiqStanding | null; takes: LiqStanding | null; breadth: TakeBreadth | null }
/** A circle as drawn, for the finger that taps it: where it stands, its step across, a row's and a bin's height in price, and whose step it is. */
export interface CurveCircle { x: number; y: number; from: number; to: number; step: number; bin: number; kind: LevelsKind; mark: TraderStep; lane: Lane }
/** A line as drawn, from the price outwards, for what has to keep clear of it (`roomBeside`): its points, and where a sum and a price stand (px). */
export interface CurveLine { lane: Lane; pts: readonly CurvePoint[]; x: (usd: number) => number; y: (p: number) => number }

/** The stripes' strength on a lane `w` px wide under its running totals: `levels` alone, with the take profits' too (`both`), or `takes` alone. */
export const stripeStrength = (w: number, over: 'levels' | 'both' | 'takes'): number => 1 - (1 - (over === 'levels' ? 1 : over === 'both' ? UNDER_CURVES : UNDER_DASHES)) * comesIn(w, CURVES_FROM);

/** Draws the running totals of `lanes` from `price`, and says where the circles and the lines are. */
export function paintLaneCurves(ctx: CanvasRenderingContext2D, o: { lanes: readonly CurveLane[]; view: View; ph: number; price: number; colors: Colors }): { circles: CurveCircle[]; lines: CurveLine[] } {
  const { view: v, ph, price, colors: p } = o, circles: CurveCircle[] = [], lines: CurveLine[] = [];
  if (!(price > 0)) return { circles, lines };
  const made = o.lanes.filter(l => l.lane.x1 - l.lane.x0 > CURVES_FROM).map(l => {
    const step = binsPerRow(l.levels.step, v, ph) * l.levels.step, of = (s: LiqStanding | null): LiqProfile | null => s ? liqProfile(s, step, v.p0, v.p1, price) : null;
    return { ...l, alone: l.levels.kind === 'takes', prof: of(l.standing), tprof: of(l.takes) };
  });
  const most = (of: (m: (typeof made)[number]) => LiqProfile | null): number => Math.max(1, ...made.map(m => of(m)?.maxCum ?? 0));
  const max = { levels: most(m => m.alone ? null : m.prof), takes: most(m => m.alone ? m.prof : m.tprof) };
  ctx.save(); ctx.lineJoin = 'round';
  for (const m of made) {
    const { x0, x1 } = m.lane, w = x1 - x0, shows = comesIn(w, CURVES_FROM);
    ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, w, ph); ctx.clip();
    const yOf = (q: number): number => v.yOf(q, ph);
    const curves = [{ prof: m.prof, s: m.standing, dashed: m.alone }, { prof: m.tprof, s: m.takes, dashed: true }].flatMap(({ prof, s, dashed }) => prof && s ? [{ prof, s, dashed, of: liqCurves(prof, price),
      x: (usd: number): number => x1 - INSET - Math.min(1, usd / (dashed ? max.takes : max.levels)) * (w * REACH - INSET), color: dashed ? { long: p.candleUp, short: p.candleDown } : { long: p.candleDown, short: p.candleUp } }] : []);
    // Every line's edge before any line: where the two run together the solid one shows between the dashes.
    const drawn = curves.flatMap(c => (['long', 'short'] as const).map(side => ({ c, side, pts: begun(c.of[side], c.x) })));
    for (const edge of [true, false]) for (const { c, side, pts } of drawn) line(ctx, pts, c.x, yOf, edge ? p.bg : c.color[side], !edge && c.dashed, edge ? 0.7 * shows : shows, edge ? 3.5 : 1.5);
    for (const { c, pts } of drawn) if (pts.length) lines.push({ lane: m.lane, pts, x: c.x, y: yOf });
    if (comesIn(w, CIRCLES_FROM) === 1) for (const c of curves) {
      const found = traderSteps(m.levels, c.s, c.prof, c.dashed ? m.breadth : null).filter(q => c.x(q.usd - q.tall / 2) - c.x(q.usd + q.tall / 2) >= STEP_W);
      const steps = (['long', 'short'] as const).flatMap(side => found.filter(q => q.side === side).sort((a, b) => b.tall - a.tall).slice(0, CIRCLES));
      paintOneTrader(ctx, steps, c.x, yOf, c.color, p.bg);
      for (const mark of steps) circles.push({ x: c.x(mark.usd), y: yOf(mark.p), from: c.x(mark.usd - mark.tall / 2), to: c.x(mark.usd + mark.tall / 2), step: c.prof.step, bin: m.levels.step, kind: c.dashed ? 'takes' : m.levels.kind, mark, lane: m.lane });
    }
    ctx.restore();
  }
  ctx.restore();
  return { circles, lines };
}

/** How far a plate stands from a line's middle: half its edge, and a little. */
const BESIDE = 2.5;
/**
 * Where on `lane`, between `x0` and `x1`, a plate up to `w` px wide that stands from `y0` to `y1` hides no line: as far right as they leave it `least` px.
 * They begin at the lane's right edge and run off to the left, so that is the edge itself, but for a group whose totals are small beside everyone's: its
 * lines stay by the edge, and the plate stands left of them. With no such room it stands at the edge. `was` (its last distance from the lane's edge) holds
 * while it is as clear and near, so that a plate does not twitch with every new level.
 */
export function roomBeside(lines: readonly CurveLine[], lane: Lane, at: { x0: number; x1: number; y0: number; y1: number }, w: number, least: number, was: number | null = null): { x0: number; x1: number } {
  const top = at.y0 - BESIDE, foot = at.y1 + BESIDE, taken: [number, number][] = [];
  for (const { lane: own, pts, x, y } of lines) {
    if (own.x0 !== lane.x0 || own.x1 !== lane.x1) continue;
    let lo = Infinity, hi = -Infinity;
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!, ya = y(a.p), yb = y(b.p);
      if (Math.max(ya, yb) < top || Math.min(ya, yb) > foot) continue;
      const xa = x(a.usd), xb = x(b.usd), on = (q: number): number => ya === yb ? xb : xa + (xb - xa) * Math.max(0, Math.min(1, (q - ya) / (yb - ya)));
      for (const q of [on(Math.max(top, Math.min(foot, ya))), on(Math.max(top, Math.min(foot, yb))), ...(ya === yb ? [xa] : [])]) { lo = Math.min(lo, q); hi = Math.max(hi, q); }
    }
    if (hi >= lo) taken.push([lo - BESIDE, hi + BESIDE]);
  }
  // The rooms the lines leave, from the right.
  const rooms: [number, number][] = [];
  let edge = at.x1;
  for (const [a, b] of taken.sort((p, q) => q[1] - p[1])) { if (b < edge) rooms.push([Math.max(at.x0, b), edge]); edge = Math.min(edge, a); }
  rooms.push([at.x0, edge]);
  const room = rooms.find(([a, b]) => b - a >= least);
  if (!room) return { x0: Math.max(Math.min(at.x0, at.x1 - least), at.x1 - w), x1: at.x1 };
  const kept = was === null ? NaN : lane.x1 - was, x1 = Math.abs(kept - room[1]) <= 4 && kept <= room[1] && kept - least >= room[0] ? kept : Math.floor(room[1]);
  return { x0: Math.max(Math.ceil(room[0]), x1 - w), x1 };
}

/** A side's points from where the total has come a pixel across: along the lane's edge, where nothing is to be had yet, its line read as the lane's border. */
function begun(pts: readonly CurvePoint[], x: (usd: number) => number): readonly CurvePoint[] {
  const from = pts.findIndex(q => x(0) - x(q.usd) >= 1);
  return pts.length < 2 || from < 0 ? [] : pts.slice(Math.max(0, from - 1));
}

/** One side's line, or (wider, in the ground's colour) the edge that parts it from the stripes. */
function line(ctx: CanvasRenderingContext2D, pts: readonly CurvePoint[], x: (usd: number) => number, y: (p: number) => number, color: string, dashed: boolean, alpha: number, width: number): void {
  if (!pts.length) return;
  ctx.setLineDash(dashed ? TAKE_DASH as number[] : []); ctx.lineDashOffset = 0; ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.beginPath();
  pts.forEach((q, i) => { if (i) ctx.lineTo(x(q.usd), y(q.p)); else ctx.moveTo(x(q.usd), y(q.p)); });
  ctx.stroke(); ctx.setLineDash([]);
}
