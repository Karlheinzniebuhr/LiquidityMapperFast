import type { Palette } from '../theme.ts';
import { textOn } from '../theme.ts';
import { paintFigure } from './ahead-paint.ts';
import { BELL_BODY, BELL_CLAPPER, BELL_STROKE } from './bell-picture.ts';
import type { End } from './bells.ts';

/**
 * The bells' pictures. A bell hangs at the right end of its line across the strip of all signals, inside the chart: struck through while it is off, full once
 * it is on. The height of its line stands on the scale. From every day it rang on a thread goes up to the price of that day, where a bell stands over a high and under a low:
 * hollow on the days it only would have rung, full on those it did.
 */
const line = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
const half = (v: number): number => Math.round(v) + 0.5;

let shapes: { readonly body: Path2D; readonly clapper: Path2D; readonly stroke: Path2D } | null = null;
/** A bell `size` tall with its middle at a point. `rim`: a ground of its own round it, for one that stands over a picture. `swing`: how far it leans about its crown, in radians. `off`: struck through. */
function paintBell(ctx: CanvasRenderingContext2D, x: number, y: number, size: number, ink: string, ground: string, full: boolean, rim = 0, swing = 0, off = false): void {
  const { body, clapper, stroke } = shapes ??= { body: new Path2D(BELL_BODY), clapper: new Path2D(BELL_CLAPPER), stroke: new Path2D(BELL_STROKE) }, k = size / 17; ctx.save(); ctx.translate(x, y); ctx.scale(k, k); if (swing) { ctx.translate(0, -8.4); ctx.rotate(swing); ctx.translate(0, 8.4); } ctx.translate(-12, -13.4); ctx.lineJoin = ctx.lineCap = 'round';
  if (rim) { ctx.strokeStyle = ground; ctx.lineWidth = 2 * rim / k + 2; ctx.stroke(body); ctx.stroke(clapper); }
  ctx.fillStyle = full ? ink : ground; ctx.fill(body); ctx.strokeStyle = ink; ctx.lineWidth = Math.min(2.4, 1.4 / k); ctx.stroke(body); ctx.lineWidth = Math.min(2.8, 1.6 / k); ctx.stroke(clapper); if (off) { ctx.strokeStyle = ground; ctx.lineWidth = 4.2 / k; ctx.stroke(stroke); ctx.strokeStyle = ink; ctx.lineWidth = 1.5 / k; ctx.stroke(stroke); } ctx.restore();
}

/** A day a bell rang on, or would have: the height its thread comes from, and where the price of the day is. */
export interface BellMark { readonly day: number; readonly x: number; readonly from: number; readonly price: number; readonly end: End; readonly ink: string; readonly rang: boolean }
/** Words already on the plot, which a bell keeps clear of. */
export interface Words { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }
/** How far each bell's middle stands from the price of its day, further where words or another bell are in its way; kept inside the plot. */
export function bellHeights(marks: readonly Pick<BellMark, 'x' | 'price' | 'end'>[], words: readonly Words[], size: number, h: number): number[] {
  const out: number[] = [], r = size / 2 + 2;
  for (const m of marks) {
    const away = m.end === 'high' ? -1 : 1; let y = m.price + away * (r + 6);
    for (let again = true, k = 0; again && k < 6; k++) {
      again = false; for (const w of words) if (m.x + r > w.x0 && m.x - r < w.x1 && y + r > w.y0 && y - r < w.y1) { y = away < 0 ? w.y0 - r : w.y1 + r; again = true; }
      marks.slice(0, out.length).forEach((o, i) => { if (Math.abs(o.x - m.x) < size && Math.abs(out[i]! - y) < size) { y = out[i]! + away * (size + 1); again = true; } });
    }
    out.push(Math.max(r, Math.min(h - r, y)));
  }
  return out;
}
/** The threads from the strip up to the price, dotted so that the days behind them stay readable, and the bells up there; the one of the day `on` is brought out. How far down each bell's middle stands. */
export function paintThreads(ctx: CanvasRenderingContext2D, marks: readonly BellMark[], words: readonly Words[], p: Palette, h: number, small: boolean, on: number): number[] {
  const size = small ? 13 : 15, at = bellHeights(marks, words, size, h); ctx.save(); ctx.lineCap = 'butt';
  marks.forEach((m, i) => {
    const x = half(m.x), { ink } = m, top = at[i]!, foot = m.from; if (foot <= top) return;
    // It leaves the words it passes readable.
    const cuts = words.filter(w => x > w.x0 && x < w.x1 && w.y1 > top && w.y0 < foot).sort((a, b) => b.y0 - a.y0), runs: [number, number][] = []; let y = foot; for (const w of cuts) { runs.push([y, w.y1]); y = w.y0; } runs.push([y, top]);
    for (const [a, b] of runs) { if (a <= b) continue; ctx.strokeStyle = p.bg; ctx.globalAlpha = 0.6; ctx.lineWidth = 3; line(ctx, x, a, x, b); ctx.globalAlpha = 1; ctx.strokeStyle = ink; ctx.lineWidth = m.day === on ? 2 : 1.4; if (m.day !== on) ctx.setLineDash([1.5, 3]); line(ctx, x, a, x, b); ctx.setLineDash([]); }
  });
  marks.forEach((m, i) => { paintBell(ctx, half(m.x), at[i]!, m.day === on ? size + 5 : size, m.ink, p.bg, m.rang, 1.6); }); ctx.restore(); return at;
}

export interface Hold { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** How large a line's bell is, and how far it keeps from the chart's edge, from the strip's keys and from the other bell (px). It is no larger than a hand needs: what is told of the days to come stands there too. On a phone it fits between today and the edge. */
const WIDE = 20, SLIM = 18, OFF = 4, OFF_SLIM = 1, CLEAR = 2;
/** How much of the plot's right end the bells take (px), with the room of a ring beside them. */
export const bellsWide = (narrow: boolean): number => (narrow ? SLIM + OFF_SLIM : WIDE + OFF) + 8;
/** How far a bell may hang from the middle of its line, which still meets it there (px). */
const GIVES = 8;
/** Where the two lines' bells hang: at the right end inside the chart, each on its line as far as the strip's keys (`keys`: their foot) leave it room; the low one a little lower where the high one is in its way, and beside it where that is not enough. */
export function holdsOf(r: { readonly plotW: number; readonly narrow: boolean }, y: Readonly<Record<End, number>>, keys: number): Readonly<Record<End, Hold>> {
  const w = r.narrow ? SLIM : WIDE, tall = w, x = r.plotW - (r.narrow ? OFF_SLIM : OFF) - w, at = (v: number, x: number): Hold => ({ x, y: Math.max(keys + CLEAR, Math.round(v) - tall / 2), w, h: tall }), high = at(y.high, x), low = at(y.low, x), under = high.y + tall + CLEAR;
  return { high, low: low.y >= under ? low : under - low.y <= GIVES ? { ...low, y: under } : { ...low, x: x - w - 4 } };
}
/** One of the two lines across the strip of all signals: what a day has to close past, the days it was crossed on, and where its bell hangs at its end. */
export interface BellLine { readonly end: End; readonly at: number; readonly y: number; readonly on: boolean; readonly lit: boolean; readonly swing: number; readonly hold: Hold; /** Where today ends: right of it the line is faint, since what stands there is to come. */ readonly today: number; readonly days: readonly { readonly x: number; readonly rang: boolean }[] }
export function paintLine(ctx: CanvasRenderingContext2D, l: BellLine, ink: string, p: Palette): void {
  if (!l.on && !l.lit) return; const y = half(l.y), to = l.hold.x, now = Math.max(0, Math.min(to, l.today)); ctx.save();
  ctx.strokeStyle = p.panel; ctx.globalAlpha = 0.6; ctx.lineWidth = 3.4; line(ctx, 0, y, now, y); ctx.globalAlpha = 1; ctx.strokeStyle = ink; ctx.lineWidth = l.lit ? 1.8 : 1.3; if (!l.on) ctx.setLineDash([5, 3.5]); line(ctx, 0, y, now, y); ctx.globalAlpha = 0.4; ctx.lineWidth = 1.2; line(ctx, now, y, to, y); ctx.setLineDash([]); ctx.globalAlpha = 1;
  for (const d of l.days) { if (d.x < -4 || d.x > to) continue; ctx.beginPath(); ctx.arc(half(d.x), y, l.lit ? 3.4 : 2.6, 0, 2 * Math.PI); ctx.fillStyle = d.rang || l.lit ? ink : p.panel; ctx.strokeStyle = p.panel; ctx.lineWidth = 3; ctx.stroke(); ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1.4; ctx.stroke(); }
  ctx.restore();
}
/** Its bell, over all else in the strip. */
export function paintHold(ctx: CanvasRenderingContext2D, l: BellLine, ink: string, p: Palette): void {
  const h = l.hold, whole = l.on || l.lit, slim = h.w <= SLIM, face = l.on ? ink : p.panel, pen = l.on ? textOn(ink, 1, p) : whole ? ink : p.muted, x = h.x + h.w / 2, y = h.y + h.h / 2; ctx.save();
  // A narrow rim of the panel round it keeps the curve it stands over apart from it.
  ctx.beginPath(); ctx.arc(x, y, h.w / 2 - 0.5, 0, 2 * Math.PI); ctx.strokeStyle = p.panel; ctx.lineWidth = slim ? 3 : 4; ctx.stroke(); ctx.fillStyle = face; ctx.fill(); ctx.strokeStyle = whole ? ink : p.line; ctx.lineWidth = 1.2; ctx.stroke();
  paintBell(ctx, x, y - 0.3, slim ? 10 : 11, pen, face, l.on, 0, l.swing, !l.on); ctx.restore();
}
/** The heights of the lines that are drawn across, on the scale: each in the colour of its end, filled once its bell is on; one that would cover the other stands under it. */
export function paintHeights(ctx: CanvasRenderingContext2D, lines: readonly BellLine[], inks: Readonly<Record<End, string>>, p: Palette, pane: { readonly top: number; readonly h: number; readonly axisX: number; readonly w: number }): void {
  let least = -Infinity; for (const end of ['high', 'low'] as const) { const l = lines.find(q => q.end === end && (q.on || q.lit)); if (!l) continue; const y = Math.max(l.y, least), ink = inks[end]; least = y + 17; if (l.on) paintFigure(ctx, p, String(l.at), y, pane, ink, textOn(ink, 1, p)); else paintFigure(ctx, p, String(l.at), y, pane, p.panel, ink); }
}
