import type { Palette } from '../theme.ts';
import { drawVenueMark } from '../venue-marks.ts';
import { t } from '../i18n.ts';
import { amount, unitFloor } from '../units.ts';
import { lineFraction, lineTicks, type CurveVenue } from './ladder-curves.ts';
import type { Lane } from './ladder-lanes.ts';
import { FONT, say, sayOver, widthOf } from './ladder-paint.ts';
import { lowOf, rowBox, sideBox, splitOf, type View } from './ladder-view.ts';
import { beyondCover, pastReach, type Cover } from './levels-data.ts';

/** A venue line of the Compact book in this drawing: its venue, its place in the grouping, its running totals, its reach and its colour. */
export interface Curve { venue: CurveVenue; index: number; cum: { bid: Float32Array; ask: Float32Array }; cover: Cover | null; color: string }
/**
 * Where the venue lines stand: `x` on a row's side (null where the line has no place there; a carried row has one whether or not its dashes are drawn),
 * whether that row is past its book's reach (the total held), whether the line has any of its own book in view on that side (`capped`: else the held
 * total is all there is of it there), and what full width is.
 */
export interface CurveScale { x(c: Curve, bin: number, ask: boolean): number | null; carried(c: Curve, bin: number, ask: boolean): boolean; capped(c: Curve, ask: boolean): boolean; full: number }

/** The rows of a side in view, from the price outward. */
function* outward(v: View, ask: boolean): Generator<number> {
  if (ask) for (let bin = Math.max(v.markBin, v.lo); bin <= v.hi; bin++) yield bin;
  else for (let bin = Math.min(v.markBin, v.hi); bin >= v.lo; bin--) yield bin;
}

/**
 * The venue lines' x on every row from the price outward, stopping where a venue's book stops reaching. They share a linear scale of their own, full
 * width being the largest of their running totals on the rows in view (`full`): on the whole book's scale each venue is a small part of it and they
 * crowded into its first fifth.
 */
export function curveScale(curves: readonly Curve[], v: View, lane: Lane): CurveScale {
  const value = (c: Curve, bin: number, ask: boolean): number | null => {
    if (bin < v.lo || bin > v.hi || (ask ? bin < v.markBin : bin > v.markBin)) return null;
    // Past the reach on its own side the running total is held (no level of the book lies there, so it is the total at the reach): the line goes on,
    // dashed (`carried`). A row the book does not reach on the price's side of it (a book starting away from the price) has none.
    const low = lowOf(v, bin);
    if (c.cover && beyondCover(c.cover, low, v.step) && !pastReach(c.cover, low, v.step, ask)) return null;
    return ask ? c.cum.ask[bin]! : c.cum.bid[bin]!;
  };
  const carried = (c: Curve, bin: number, ask: boolean): boolean => c.cover !== null && pastReach(c.cover, lowOf(v, bin), v.step, ask);
  // The line's own book is in view when the first row it is drawn on there is not a carried one.
  const capped = (c: Curve, ask: boolean): boolean => { for (const bin of outward(v, ask)) if (value(c, bin, ask) !== null) return !carried(c, bin, ask); return false; };
  // Full width is the largest measured total: a carried row holds the total at its reach, so it never raises it.
  let full = 0;
  for (const c of curves) for (const ask of [true, false]) for (const bin of outward(v, ask)) { const x = value(c, bin, ask); if (x !== null && x > full) full = x; }
  full = Math.max(full, unitFloor(v.mark));
  return { x: (c, bin, ask) => { const x = value(c, bin, ask); return x === null ? null : lane.x + 2 + lineFraction(x, full) * (lane.w - 4); }, carried, capped, full };
}

/** Round values on the lines' scale: a faint line down the lane each, and its value at the foot (over the venues' lines: called once they are drawn). */
export function paintCurveTicks(m: CanvasRenderingContext2D, c: CanvasRenderingContext2D, p: Palette, v: View, lane: Lane, full: number): void {
  let right = -Infinity;
  for (const tick of lineTicks(full)) {
    const x = Math.round(lane.x + 2 + lineFraction(tick, full) * (lane.w - 4)), text = amount(tick), tw = widthOf(c, FONT.small, text) + 6;
    m.globalAlpha = 0.6; m.fillStyle = p.line; m.fillRect(x, v.head, 1, v.yEnd - v.head); m.globalAlpha = 1;
    // A value that would overlap the one before it or run past the lane is left out; its line stays.
    if (x - tw / 2 < Math.max(lane.x, right + 2) || x + tw / 2 > lane.x + lane.w + 4) continue;
    right = x + tw / 2; sayOver(c, text, x, v.yEnd - 7, FONT.small, p.muted, p.panel, 'center');
  }
}

/**
 * The venue lines: each a crisp step outline in its colour; with one under the pointer, that one stronger and the rest faded. Where its book stops
 * reaching, a short bar across marks the end; the line under the pointer goes on dashed and fainter at the total it reached (so does one with no
 * book of its own in view on that side, where nothing else of it would show).
 */
export function paintCurves(c: CanvasRenderingContext2D, curves: readonly Curve[], v: View, lane: Lane, scale: CurveScale, hovered: number | null): void {
  const split = splitOf(v);
  c.save(); c.lineJoin = 'miter';
  // The hovered line last, so it lies on top.
  for (const k of curves.map((_, i) => i).sort((a, b) => (a === hovered ? 1 : 0) - (b === hovered ? 1 : 0))) {
    const curve = curves[k]!, alpha = hovered === null || k === hovered ? 0.95 : 0.22, width = k === hovered ? 2.5 : 1.5;
    c.strokeStyle = curve.color; c.lineWidth = width; c.globalAlpha = alpha;
    for (const ask of [true, false]) {
      let begun = false, end: { x: number; y: number; cap: boolean } | null = null;
      c.beginPath();
      for (const bin of outward(v, ask)) {
        // Rows its book does not reach before the line starts are passed over (a shallow book can begin above or below the price).
        const x = scale.x(curve, bin, ask); if (x === null) { if (begun) break; continue; }
        const box = sideBox(v, bin, ask), near = ask ? box.y + box.h : box.y, far = ask ? box.y : box.y + box.h;
        // Scrolled past the reach, the view holds only the dashed part (no end mark: the end is off screen).
        if (scale.carried(curve, bin, ask)) { end = { x, y: near, cap: begun }; break; }
        // From the scale at the price; from its own place when the price is scrolled out of view.
        if (!begun) { if (bin === v.markBin) { c.moveTo(lane.x, split); c.lineTo(x, split); } else c.moveTo(x, near); begun = true; } else c.lineTo(x, near);
        c.lineTo(x, far);
      }
      if (begun) c.stroke();
      if (!end) continue;
      if (end.cap) { c.beginPath(); c.moveTo(end.x - 4, end.y); c.lineTo(end.x + 4, end.y); c.lineWidth = width + 0.5; c.stroke(); c.lineWidth = width; }
      if (k !== hovered && end.cap) continue;
      c.save(); c.setLineDash([3, 3]); c.lineWidth = Math.max(1, width - 0.5); c.globalAlpha = alpha * 0.55;
      c.beginPath(); c.moveTo(end.x, end.y); c.lineTo(end.x, ask ? v.head : v.yEnd); c.stroke(); c.restore();
    }
  }
  c.restore();
}

/** Where the entries of the lines' key stand (a stroke of the colour and the venue's mark, 24 to 30 px each), as many of `n` as fit in `room` from `x`. */
export function keySpans(n: number, x: number, room: number): { x0: number; x1: number }[] {
  const entry = Math.max(24, Math.min(30, Math.floor(room / Math.max(1, n)))), out: { x0: number; x1: number }[] = [];
  for (let k = 0; k < n && (k + 1) * entry <= room + 2; k++) out.push({ x0: x + k * entry, x1: x + (k + 1) * entry - 2 });
  return out;
}
/** The lines' key over their lane, in the `spans` of `keySpans`. */
export function paintCurveKey(c: CanvasRenderingContext2D, p: Palette, curves: readonly Curve[], spans: readonly { x0: number; x1: number }[], x: number, y: number, room: number, hovered: number | null, dashed: boolean): void {
  spans.forEach(({ x0, x1 }, k) => {
    c.globalAlpha = hovered === null || hovered === k ? 1 : 0.35;
    c.fillStyle = curves[k]!.color; c.fillRect(x0, y - 1, x1 - x0 - 17, 2.5); drawVenueMark(c, curves[k]!.venue.id, x1 - 9, y, 11);
  });
  c.globalAlpha = 1;
  // While a line runs on past its book, what the dashes mean, after the entries where it fits (the key's box says it in full).
  if (dashed && spans.length === curves.length) {
    const text = t('dashed: past its book'), x0 = (spans.at(-1)?.x1 ?? x) + 6;
    if (x0 + 16 + widthOf(c, FONT.small, text) <= x + room) {
      c.save(); c.strokeStyle = p.muted; c.setLineDash([3, 3]); c.lineWidth = 1.5; c.beginPath(); c.moveTo(x0, y + 0.5); c.lineTo(x0 + 12, y + 0.5); c.stroke(); c.restore();
      say(c, text, x0 + 16, y, FONT.small, p.muted);
    }
  }
}

/** The dot where the pointed line crosses the pointer's row, in the middle of what shows of it. */
export function paintCurveDot(c: CanvasRenderingContext2D, p: Palette, curve: Curve, v: View, bin: number, ask: boolean, x: number): void {
  const box = bin === v.markBin ? sideBox(v, bin, ask) : rowBox(v, bin), y = (Math.max(v.head, box.y) + Math.min(v.yEnd, box.y + box.h)) / 2;
  c.fillStyle = curve.color; c.strokeStyle = p.bg; c.lineWidth = 1.5; c.beginPath(); c.arc(x, y, 3.5, 0, Math.PI * 2); c.fill(); c.stroke();
}
