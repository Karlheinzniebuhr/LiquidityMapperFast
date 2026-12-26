import { DAY } from './candles.ts';
import type { GuestRoom } from './chart.ts';
import { changeText } from './dates.ts';
import type { Moment, Path } from './followed.ts';

/**
 * The pictures of what followed the earlier times: a line for each, all from this time's day and price, behind the candles of this time; at their right
 * ends each one's year and how far it had gone, which is the picture's legend. None is drawn beyond its own days, and there is no middle and no range:
 * they are what happened, one by one.
 */
const BOLD = '600 11px ui-sans-serif, system-ui, sans-serif', FONT = '11px ui-sans-serif, system-ui, sans-serif';
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** The plot, and where the lines start: the start of that day, and its price. */
export interface Lay { readonly r: GuestRoom; readonly from: number; readonly price: number }
export const xOf = ({ r, from }: Lay, day: number): number => r.view.xOf(from + (day + 0.5) * DAY, r.w);
const yOf = ({ r, price }: Lay, grew: number): number => r.view.yOf(price * grew, r.h);

/** A growth in words, always in per cent: +78 %, −30 %, +970 %. */
export const grewText = (g: number): string => changeText(g - 1);

/** A path as it is drawn, up to a day (left out: all of it) and from one on; null where nothing of it is in sight. */
function lineOf(l: Lay, { grew }: Path, to = Infinity, since = 0): Path2D | null {
  const { view: v, w } = l.r, perPx = (v.t1 - v.t0) / DAY / w, step = Math.max(1, Math.floor(0.8 * perPx)), last = Math.min(grew.length - 1, to), a = Math.max(since, Math.floor((v.t0 - l.from) / DAY) - step), b = Math.min(last, Math.ceil((v.t1 - l.from) / DAY) + step); if (b <= a) return null;
  const path = new Path2D(); path.moveTo(xOf(l, a), yOf(l, grew[Math.floor(a)]!)); for (let i = Math.floor(a) + step; i < b; i += step) path.lineTo(xOf(l, i), yOf(l, grew[i]!));
  // Between two days its end moves evenly, so that a line being drawn does not go by jerks.
  const k = Math.floor(b), part = b - k; path.lineTo(xOf(l, b), yOf(l, part ? grew[k]! * (grew[k + 1]! / grew[k]!) ** part : grew[k]!)); return path;
}
/** How strongly one of `n` lines is drawn, the oldest (0) faintest. */
export const strength = (i: number, n: number): number => n < 2 ? 1 : 0.5 + 0.5 * i / (n - 1);

/** All of them, the oldest first and faintest; `to`: how far they are drawn already, in days; `seen`: up to which day this time's candles stand among them while it has days to go, and the lines make way for those. */
export function paintPaths(ctx: CanvasRenderingContext2D, l: Lay, paths: readonly Path[], color: string, to: number, seen: number): void {
  const { p } = l.r; ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  for (const [since, until, wide, rim, how] of [[0, Math.min(seen, to), 1.1, 2.2, 0.6], [seen, to, 1.6, 4, 1]] as const) if (until > since) paths.forEach((path, i) => {
    const on = lineOf(l, path, until, since); if (!on) return; ctx.globalAlpha = 0.75 * how; ctx.strokeStyle = p.bg; ctx.lineWidth = rim; ctx.stroke(on); ctx.globalAlpha = strength(i, paths.length) * how; ctx.strokeStyle = color; ctx.lineWidth = wide; ctx.stroke(on);
  });
  ctx.restore();
}
/** The one pointed at, over the others and the candles, and stronger. */
export function paintLitPath(ctx: CanvasRenderingContext2D, l: Lay, path: Path, color: string): void {
  const { p, w, h } = l.r, on = lineOf(l, path); if (!on) return; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); ctx.lineCap = ctx.lineJoin = 'round';
  ctx.globalAlpha = 0.9; ctx.strokeStyle = p.bg; ctx.lineWidth = 7; ctx.stroke(on); ctx.globalAlpha = 1; ctx.strokeStyle = color; ctx.lineWidth = 3; ctx.stroke(on);
  ctx.restore();
}
function dot(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, fill: string, ink: string, wide: number): void { ctx.fillStyle = fill; ctx.strokeStyle = ink; ctx.lineWidth = wide; ctx.beginPath(); ctx.arc(x, y, r, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); }
/** Where each line stands on a day. */
export function paintDots(ctx: CanvasRenderingContext2D, l: Lay, paths: readonly Path[], day: number, color: string): void {
  const { p, w, h } = l.r, x = xOf(l, day); if (x < 0 || x > w) return; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); for (const { grew } of paths) { const g = grew[day]; if (g !== undefined) dot(ctx, x, yOf(l, g), 2.8, color, p.bg, 1.4); } ctx.restore();
}
/** The price they all start from, as far as they run: over it a time was higher, under it lower. */
export function paintLevel(ctx: CanvasRenderingContext2D, l: Lay, days: number): void {
  const { p, w, h } = l.r, a = Math.max(0, xOf(l, 0)), b = Math.min(w, xOf(l, days)), y = Math.round(yOf(l, 1)) + 0.5; if (!(b > a) || y < 0 || y > h) return;
  ctx.save(); ctx.lineCap = 'round'; for (const [ink, wide, alpha] of [[p.bg, 4, 0.7], [p.text, 1.5, 0.8]] as const) { ctx.globalAlpha = alpha; ctx.strokeStyle = ink; ctx.lineWidth = wide; ctx.setLineDash([0.1, 5]); ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(b, y); ctx.stroke(); } ctx.restore();
}
/** The ring they all start from. */
export function paintStart(ctx: CanvasRenderingContext2D, l: Lay, color: string): void { const { p, w, h } = l.r, x = xOf(l, 0), y = yOf(l, 1); if (x < -6 || x > w + 6) return; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); dot(ctx, x, y, 5, p.bg, color, 2.6); ctx.restore(); }

/** Heights moved apart to stand at least `gap` from one another between `lo` and `hi`, each as near its own as that allows; in the order they came in. */
export function spread(ys: readonly number[], gap: number, lo: number, hi: number): number[] {
  // Taken together with their places in the row, heights that stand too close are heights in the wrong order: each such group goes to its middle.
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]! || a - b), groups: { sum: number; n: number }[] = [], out = new Array<number>(ys.length);
  order.forEach((i, k) => { groups.push({ sum: ys[i]! - k * gap, n: 1 }); while (groups.length > 1 && groups.at(-2)!.sum / groups.at(-2)!.n > groups.at(-1)!.sum / groups.at(-1)!.n) { const q = groups.pop()!; groups.at(-1)!.sum += q.sum; groups.at(-1)!.n += q.n; } });
  let k = 0; for (const q of groups) for (let j = 0; j < q.n; j++, k++) out[order[k]!] = clamp(q.sum / q.n, lo, Math.max(lo, hi - (ys.length - 1) * gap)) + k * gap; return out;
}

/** A line's figure on a day: whose it is, and how far it had gone by then; `said`: what is written instead of that. */
export interface Figure { readonly name: string; readonly day: number; readonly grew: number; readonly lit?: boolean; readonly faint?: number; readonly said?: string }
/** How the figures are drawn: the lines' colour, the two inks of a rise and a fall, how clearly, and how far down they begin (under the legend, where that reaches over them). */
export interface Hand { readonly color: string; readonly up: string; readonly down: string; readonly shown: number; readonly top: number }
interface Row { readonly q: Figure; readonly x: number; readonly y: number; readonly said: string; readonly ink: string; readonly a: number; readonly wide: number; readonly off: boolean }
/** The height of a row of words, and the room between a line and the figures beside it (px). */
const ROW = 14, BESIDE = 9;
let ruler: CanvasRenderingContext2D | null | undefined;
/** How much room the figures of lines so called take, the strokes to them and the edge included (px). */
export function endsWide(names: readonly string[]): number {
  ruler ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext?.('2d') ?? null; if (!ruler) return 104; ruler.font = BOLD; return Math.ceil(Math.max(0, ...names.map(q => ruler!.measureText(q).width)) + ruler.measureText('+888 %').width) + 5 + 11 + 8;
}
function rowOf(ctx: CanvasRenderingContext2D, l: Lay, q: Figure, o: Hand): Row {
  ctx.font = BOLD; const a = q.name ? ctx.measureText(q.name).width + 5 : 0, said = q.said ?? grewText(q.grew), y = yOf(l, q.grew), off = y < 0; ctx.font = q.lit ? BOLD : FONT;
  return { q, x: xOf(l, q.day), y, said, ink: q.said !== undefined ? l.r.p.muted : q.grew >= 1 ? o.up : o.down, a, off, wide: a + ctx.measureText(said).width + (off ? 12 : 0) };
}
/** As many of them as stand between `top` and the plot's foot: before all the one pointed at and this time, then the highest and the lowest, then the newest; the price they start from is the first to go. */
function fitting(rows: readonly Row[], top: number, h: number): Row[] {
  const n = Math.max(0, Math.floor((h - 9 - top) / ROW + 1)); if (rows.length <= n) return [...rows]; const lines = rows.filter(q => q.q.said === undefined).sort((a, b) => a.y - b.y);
  const rank = (q: Row): number => q.q.lit ? 0 : q.q.said !== undefined ? 4 : q.q.faint === undefined ? 1 : q === lines[0] || q === lines.at(-1) ? 2 : 3, kept = new Set(rows.map((q, i) => ({ q, i })).sort((a, b) => rank(a.q) - rank(b.q) || b.i - a.i).slice(0, n).map(k => k.q)); return rows.filter(q => kept.has(q));
}
/** One of them from `x` on, at `y`. Little is left of what lies under it; a stroke leads to its line where it stands away from that, a long one dotted (whole, it would read as a price that stood still), and one whose line has left at the top has an arrow there. */
function put(ctx: CanvasRenderingContext2D, l: Lay, { q, said, ink, a, wide, off, ...at }: Row, x: number, y: number, o: Hand): void {
  const { p, h } = l.r, edge = at.x < x ? x - 3 : x + wide + 3; ctx.globalAlpha = 0.86 * o.shown; ctx.fillStyle = p.bg; ctx.fillRect(x - 4, y - ROW / 2, wide + 8, ROW);
  if (!off && q.said === undefined && Math.abs(edge - at.x) > 3) { ctx.globalAlpha = 0.7 * o.shown * (q.faint ?? 1); ctx.strokeStyle = q.faint === undefined ? p.text : o.color; ctx.lineWidth = 1; ctx.setLineDash(Math.abs(edge - at.x) > 30 ? [1, 4] : []); ctx.beginPath(); ctx.moveTo(at.x + Math.sign(edge - at.x), clamp(at.y, 1, h - 1)); ctx.lineTo(edge, y); ctx.stroke(); ctx.setLineDash([]); }
  ctx.globalAlpha = o.shown; ctx.font = BOLD; ctx.fillStyle = p.text; ctx.fillText(q.name, x, y); if (off) ctx.fillText('↑', x + wide - 9, y); ctx.font = q.lit ? BOLD : FONT; ctx.fillStyle = ink; ctx.fillText(said, x + a, y);
}
/**
 * At each line's right end its year and how far it had gone there: the picture's legend. The figures of the lines that run to the end, or on past the
 * plot's edge, stand in one column; a time that is not that old yet ends earlier and has its own beside its end.
 */
export function paintEnds(ctx: CanvasRenderingContext2D, l: Lay, figures: readonly Figure[], o: Hand): void {
  const { w, h } = l.r; if (!figures.length || o.shown <= 0) return; ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const rows = figures.map(q => rowOf(ctx, l, q, o)), end = Math.max(...rows.map(q => q.x)), top = o.top + ROW / 2 + 2, all = rows.filter(q => q.x > end - Math.max(60, q.wide)), column = fitting(all, top, h), wide = Math.max(0, ...column.map(q => q.wide)), far = Math.min(w - wide - 5, end + 11), at = spread(column.map(q => q.y), ROW, top, h - 9);
  const taken = column.map((q, k) => { put(ctx, l, q, far, at[k]!, o); return { x0: far - 4, x1: far + q.wide + 4, y: at[k]! }; });
  for (const q of rows) {
    if (all.includes(q)) continue; const x = q.x + BESIDE, free = (y: number): boolean => y > 9 && y < h - 9 && !taken.some(b => b.x0 < x + q.wide + 4 && b.x1 > x - 4 && Math.abs(b.y - y) < ROW), y = [-9, 9, -23, 23, -37, 37].map(k => q.y + k).find(free) ?? clamp(q.y - 9, 9, h - 9);
    put(ctx, l, q, x, y, o); taken.push({ x0: x - 4, x1: x + q.wide + 4, y });
  }
  ctx.restore();
}
/** The figures of one day, beside the pointer's line on the left (`side` -1) or the right, each as near its own line as the others let it. */
export function paintDay(ctx: CanvasRenderingContext2D, l: Lay, figures: readonly Figure[], side: 1 | -1, o: Hand): void {
  if (!figures.length) return; ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; const top = o.top + ROW / 2 + 2, rows = fitting(figures.map(q => rowOf(ctx, l, q, o)), top, l.r.h), at = spread(rows.map(q => q.y), ROW, top, l.r.h - 9);
  rows.forEach((q, k) => put(ctx, l, q, side > 0 ? q.x + BESIDE : q.x - BESIDE - q.wide, at[k]!, o)); ctx.restore();
}

/** The moments of a line there are, each a small arrow at its day and price: down where it went below, up where it came back; those of the kind asked about are filled. Gives back where they stand. */
export function paintMoments(ctx: CanvasRenderingContext2D, r: GuestRoom, moments: readonly Moment[], at: Moment, price: (day: number) => number, inks: { readonly up: string; readonly down: string }): { readonly x: number; readonly y: number; readonly m: Moment }[] {
  const { p, view: v, days, w, h } = r, out: { x: number; y: number; m: Moment }[] = []; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); ctx.lineJoin = 'round';
  for (const m of moments) {
    if (m.day === at.day) continue; const x = v.xOf(days.from + (m.day + 0.5) * DAY, w), low = m.to === 'below', y = v.yOf(price(m.day), h) + (low ? -11 : 11); if (!(x > -6 && x < w + 6) || !Number.isFinite(y)) continue;
    const tip = low ? 4.5 : -4.5, own = m.to === at.to; ctx.beginPath(); ctx.moveTo(x, y + tip); ctx.lineTo(x - 5, y - tip); ctx.lineTo(x + 5, y - tip); ctx.closePath(); ctx.strokeStyle = p.bg; ctx.lineWidth = 4; ctx.globalAlpha = 0.9; ctx.stroke(); ctx.globalAlpha = 1; ctx.fillStyle = own ? low ? inks.down : inks.up : p.bg; ctx.fill(); ctx.strokeStyle = low ? inks.down : inks.up; ctx.lineWidth = 1.4; ctx.stroke(); out.push({ x, y, m });
  }
  ctx.restore(); return out;
}
