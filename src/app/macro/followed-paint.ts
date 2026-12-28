import { DAY } from './candles.ts';
import type { GuestRoom } from './chart.ts';
import { changeText } from './dates.ts';
import type { Path } from './followed.ts';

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
/** How much is left of the lines that stand back, and of their names. */
const DIM = 0.28, DIM_NAME = 0.45;
/** How much is seen of a line that shows a period again which another stands for. */
const SHADE = 0.2;
/** How strongly one of `n` lines is drawn, the oldest (0) faintest. */
export const strength = (i: number, n: number): number => n < 2 ? 1 : 0.5 + 0.5 * i / (n - 1);

/** All of them, the oldest first and faintest; `to`: how far they are drawn already, in days; `seen`: up to which day this time's candles stand among them while it has days to go, and the lines make way for those; `marks`: the days of those a hand has brought out (null: none), before which the others step back; `leads`: the days of those that stand for a period (null: all), under which its others are a trace each. */
export function paintPaths(ctx: CanvasRenderingContext2D, l: Lay, paths: readonly Path[], color: string, to: number, seen: number, marks: ReadonlySet<number> | null = null, leads: ReadonlySet<number> | null = null): void {
  const { p } = l.r, all = paths.filter(q => leads?.has(q.day) ?? true), order = paths.map(path => ({ path, i: all.indexOf(path), on: !!marks?.has(path.day) })).sort((a, b) => Number(a.on) - Number(b.on) || Number(a.i >= 0) - Number(b.i >= 0)); ctx.save(); ctx.lineCap = ctx.lineJoin = 'round';
  for (const [since, until, wide, rim, how] of [[0, Math.min(seen, to), 1.1, 2.2, 0.6], [seen, to, 1.5, 3.6, 1]] as const) if (until > since) order.forEach(({ path, i, on: out }) => {
    const on = lineOf(l, path, until, since), back = marks !== null && !out; if (!on) return; if (i < 0 && !out) { ctx.globalAlpha = SHADE * (back ? 0.5 : 1) * how; ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.stroke(on); return; } ctx.globalAlpha = (back ? 0.3 : 0.75) * how; ctx.strokeStyle = p.bg; ctx.lineWidth = out ? rim + 2 : rim; ctx.stroke(on); ctx.globalAlpha = (out ? 1 : strength(i, all.length) * (back ? DIM : 1)) * how; ctx.strokeStyle = color; ctx.lineWidth = out ? wide + 1 : wide; ctx.stroke(on);
  });
  ctx.restore();
}
/** One of them, over the others and the candles, and stronger: the one pointed at, and the same days where they were, on the price itself. */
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
/** The price they all start from, on to its tag on the axis: over it a time was higher, under it lower. */
export function paintLevel(ctx: CanvasRenderingContext2D, l: Lay): void {
  const { p, w, h } = l.r, a = Math.max(0, xOf(l, 0)), y = Math.round(yOf(l, 1)) + 0.5; if (!(w > a) || y < 0 || y > h) return;
  ctx.save(); ctx.lineCap = 'round'; for (const [ink, wide, alpha] of [[p.bg, 4, 0.7], [p.text, 1.5, 0.8]] as const) { ctx.globalAlpha = alpha; ctx.strokeStyle = ink; ctx.lineWidth = wide; ctx.setLineDash([0.1, 5]); ctx.beginPath(); ctx.moveTo(a, y); ctx.lineTo(w, y); ctx.stroke(); } ctx.restore();
}
/** Today among the days of the earlier times: a fine upright, a dot on each of them, and a larger one on this time's own price. */
export function paintToday(ctx: CanvasRenderingContext2D, l: Lay, paths: readonly Path[], day: number, own: number, color: string, ink: string): void {
  const { p, w, h } = l.r, x = Math.round(xOf(l, day)) + 0.5; if (x < 0 || x > w) return; ctx.save(); ctx.strokeStyle = p.muted; ctx.globalAlpha = 0.5; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke(); ctx.restore();
  paintDots(ctx, l, paths, day, color); ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); dot(ctx, xOf(l, day), yOf(l, own), 4, ink, p.bg, 1.6); ctx.restore();
}
/** The ring they all start from. */
export function paintStart(ctx: CanvasRenderingContext2D, l: Lay, color: string): void { const { p, w, h } = l.r, x = xOf(l, 0), y = yOf(l, 1); if (x < -6 || x > w + 6) return; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); dot(ctx, x, y, 5, p.bg, color, 2.6); ctx.restore(); }
/**
 * What began on the day of the ring, the first of the `words` there is room for: left of it, on the side the price had not come from (under it after a fall,
 * over it after a rise), where neither the days before nor its own lie. `under`: how far down the legend reaches at a place.
 */
export function paintStartName(ctx: CanvasRenderingContext2D, l: Lay, words: readonly string[], below: boolean, under: (x: number) => number): void {
  const { p, w, h } = l.r, x = xOf(l, 0), y = yOf(l, 1); if (!words.length || x < 0 || x > w || y < 0 || y > h) return; ctx.save(); ctx.font = BOLD; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const all = words.map(text => ({ text, wide: ctx.measureText(text).width })), right = Math.min(x + 8, w - 4), { text, wide } = all.find(q => right - q.wide >= 7) ?? all.at(-1)!, x0 = Math.max(7, right - wide), free = (q: number): boolean => q > under(x0) + 9 && q < h - 9, at = [below ? 19 : -19, below ? -19 : 19].map(q => y + q).find(free);
  if (at !== undefined) { ctx.globalAlpha = 0.86; ctx.fillStyle = p.bg; ctx.fillRect(x0 - 3, at - 7, wide + 6, 14); ctx.globalAlpha = 1; ctx.fillStyle = p.text; ctx.fillText(text, x0, at); } ctx.restore();
}

/** Heights moved apart to stand at least `gap` from one another between `lo` and `hi`, each as near its own as that allows; in the order they came in. */
export function spread(ys: readonly number[], gap: number, lo: number, hi: number): number[] {
  // Taken together with their places in the row, heights that stand too close are heights in the wrong order: each such group goes to its middle.
  const order = ys.map((_, i) => i).sort((a, b) => ys[a]! - ys[b]! || a - b), groups: { sum: number; n: number }[] = [], out = new Array<number>(ys.length);
  order.forEach((i, k) => { groups.push({ sum: ys[i]! - k * gap, n: 1 }); while (groups.length > 1 && groups.at(-2)!.sum / groups.at(-2)!.n > groups.at(-1)!.sum / groups.at(-1)!.n) { const q = groups.pop()!; groups.at(-1)!.sum += q.sum; groups.at(-1)!.n += q.n; } });
  let k = 0; for (const q of groups) for (let j = 0; j < q.n; j++, k++) out[order[k]!] = clamp(q.sum / q.n, lo, Math.max(lo, hi - (ys.length - 1) * gap)) + k * gap; return out;
}

/** A line's figure on a day: whose it is, and how far it had gone by then. */
export interface Figure { readonly name: string; readonly day: number; readonly grew: number; readonly lit?: boolean; readonly faint?: number; /** The day of the time it is of, for a press on it; brought out by hand (1), or standing back for those that are (-1). */ readonly of?: number; readonly out?: 1 | 0 | -1 }
/** Where the figures of a time stand (px): a press on them means its line. */
export interface Tag { readonly of: number; readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }
/** How the figures are drawn: the lines' colour, the two inks of a rise and a fall, how clearly, and how far down they begin (under the legend, where that reaches over them). */
export interface Hand { readonly color: string; readonly up: string; readonly down: string; readonly shown: number; readonly top: number; /** On a phone the name stands over the figure: it has the height for that, and the lines get the width. */ readonly tall?: boolean }
interface Row { readonly q: Figure; readonly x: number; readonly y: number; readonly said: string; readonly ink: string; readonly a: number; readonly wide: number; readonly off: boolean }
/** The height of a row of words, of a name with its figure under it, and the room between a line and the figures beside it (px). */
const ROW = 14, PAIR = 25, BESIDE = 9;
let ruler: CanvasRenderingContext2D | null | undefined;
/** How much room the figures of lines so called take, the strokes to them and the edge included (px). */
export function endsWide(names: readonly string[], tall = false): number {
  ruler ??= typeof document === 'undefined' ? null : document.createElement('canvas').getContext?.('2d') ?? null; if (!ruler) return tall ? 72 : 104; ruler.font = BOLD;
  const name = Math.max(0, ...names.map(q => ruler!.measureText(q).width)), said = ruler.measureText('+888 %').width; return Math.ceil(tall ? Math.max(name, said + 8) : name + 5 + said) + 11 + 8;
}
function rowOf(ctx: CanvasRenderingContext2D, l: Lay, q: Figure, o: Hand): Row {
  ctx.font = BOLD; const a = ctx.measureText(q.name).width + 5, said = grewText(q.grew), y = yOf(l, q.grew), off = y < 0; ctx.font = q.lit || q.out === 1 ? BOLD : FONT;
  const own = ctx.measureText(said).width + (off ? 12 : 0); return { q, x: xOf(l, q.day), y, said, ink: q.grew >= 1 ? o.up : o.down, a, off, wide: o.tall ? Math.max(a - 5, own) : a + own };
}
/** As many of them as stand between `top` and the plot's foot: before all the one pointed at, those brought out and this time, then the highest and the lowest, then the newest. */
function fitting(rows: readonly Row[], top: number, h: number, high = ROW): Row[] {
  const n = Math.max(0, Math.floor((h - 2 - high / 2 - top) / high + 1)); if (rows.length <= n) return [...rows]; const lines = [...rows].sort((a, b) => a.y - b.y);
  const rank = (q: Row): number => q.q.lit ? 0 : q.q.faint === undefined || q.q.out === 1 ? 1 : q.q.out === -1 ? 4 : q === lines[0] || q === lines.at(-1) ? 2 : 3, kept = new Set(rows.map((q, i) => ({ q, i })).sort((a, b) => rank(a.q) - rank(b.q) || b.i - a.i).slice(0, n).map(k => k.q)); return rows.filter(q => kept.has(q));
}
/** One of them from `x` on, at `y`. Little is left of what lies under it; a stroke leads to its line where it stands away from that, a long one dotted (whole, it would read as a price that stood still), and one whose line has left at the top has an arrow there. */
function put(ctx: CanvasRenderingContext2D, l: Lay, { q, said, ink, a, wide, off, ...at }: Row, x: number, y: number, o: Hand): void {
  const { p, h } = l.r, edge = at.x < x ? x - 3 : x + wide + 3, high = o.tall ? PAIR : ROW, half = o.tall ? 6 : 0, shown = q.lit ? 1 : o.shown * (q.out === -1 ? DIM_NAME : 1); ctx.globalAlpha = 0.86 * shown; ctx.fillStyle = p.bg; ctx.fillRect(x - 4, y - high / 2, wide + 8, high);
  if (!off && Math.abs(edge - at.x) > 3) { ctx.globalAlpha = 0.7 * shown * (q.faint ?? 1); ctx.strokeStyle = q.faint === undefined ? p.text : o.color; ctx.lineWidth = 1; ctx.setLineDash(Math.abs(edge - at.x) > 30 ? [1, 4] : []); ctx.beginPath(); ctx.moveTo(at.x + Math.sign(edge - at.x), clamp(at.y, 1, h - 1)); ctx.lineTo(edge, y); ctx.stroke(); ctx.setLineDash([]); }
  ctx.globalAlpha = shown; ctx.font = BOLD; ctx.fillStyle = p.text; ctx.fillText(q.name, x, y - half); ctx.font = q.lit || q.out === 1 ? BOLD : FONT; ctx.fillStyle = ink; const from = x + (o.tall ? 0 : a); ctx.fillText(said, from, y + half); if (off) { const past = from + ctx.measureText(said).width + 3; ctx.font = BOLD; ctx.fillStyle = p.text; ctx.fillText('↑', past, y + half); }
}
/**
 * At each line's right end its year and how far it had gone there: the picture's legend. The figures of the lines that run to the end, or on past the
 * plot's edge, stand in one column; a time that is not that old yet ends earlier and has its own beside its end. Gives back where they stand.
 */
export function paintEnds(ctx: CanvasRenderingContext2D, l: Lay, figures: readonly Figure[], o: Hand): Tag[] {
  const { w, h } = l.r, tags: Tag[] = []; if (!figures.length || o.shown <= 0) return tags; ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const high = o.tall ? PAIR : ROW, foot = h - 2 - high / 2, rows = figures.map(q => rowOf(ctx, l, q, o)), end = Math.max(...rows.map(q => q.x)), top = o.top + high / 2 + 2, all = rows.filter(q => q.x > end - Math.max(60, q.wide)), column = fitting(all, top, h, high), wide = Math.max(0, ...column.map(q => q.wide)), far = Math.min(w - wide - 5, end + 11), tag = ({ q, wide: by }: Row, x: number, y: number): void => { if (q.of !== undefined) tags.push({ of: q.of, x0: x - 4, x1: x + by + 4, y0: y - high / 2, y1: y + high / 2 }); }, at = spread(column.map(q => q.y), high, top, foot);
  const taken = column.map((q, k) => { put(ctx, l, q, far, at[k]!, o); tag(q, far, at[k]!); return { x0: far - 4, x1: far + q.wide + 4, y: at[k]! }; });
  for (const q of rows) {
    if (all.includes(q)) continue; const x = q.x + BESIDE, free = (y: number): boolean => y > high / 2 + 2 && y < foot && !taken.some(b => b.x0 < x + q.wide + 4 && b.x1 > x - 4 && Math.abs(b.y - y) < high), y = [-9, 9, -23, 23, -37, 37].map(k => q.y + k).find(free) ?? clamp(q.y - 9, high / 2 + 2, foot);
    put(ctx, l, q, x, y, o); tag(q, x, y); taken.push({ x0: x - 4, x1: x + q.wide + 4, y });
  }
  ctx.restore(); return tags;
}
/** The figures of one day, beside the pointer's line on the left (`side` -1) or the right, each as near its own line as the others let it. */
export function paintDay(ctx: CanvasRenderingContext2D, l: Lay, figures: readonly Figure[], side: 1 | -1, o: Hand): void {
  if (!figures.length) return; ctx.save(); ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; const top = o.top + ROW / 2 + 2, rows = fitting(figures.map(q => rowOf(ctx, l, q, o)), top, l.r.h), at = spread(rows.map(q => q.y), ROW, top, l.r.h - 9);
  rows.forEach((q, k) => put(ctx, l, q, side > 0 ? q.x + BESIDE : q.x - BESIDE - q.wide, at[k]!, o)); ctx.restore();
}

/** Another time it went the same way: its day, the price its foot stands at, and the name its line has at the right end; null where no line stands for it. */
export interface Pin { readonly day: number; readonly price: number; readonly name: string | null; /** Left out by hand: its head is hollow. */ readonly off?: boolean; /** Its line stands back for those brought out. */ readonly back?: boolean }
/** Where a pin came to stand: its head, its foot, and the box of its name (px). */
export interface Spot { readonly day: number; readonly x: number; readonly y: number; readonly foot: number; readonly box: { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number } | null }
/** From a pin's foot to its head, the head's size, and how far the middle of its name stands from it (px). */
const STEM = 22, HEAD = 3.8, OVER = 12;

/**
 * Where the names of pins that stand at `x`, from left to right, begin on a plot `w` wide: each in the middle over its pin, or as near that as the plot's
 * edges let it; of two that stand too close for that, each on the side away from the other; null for one there is no room for.
 */
export function namesOver(pins: readonly { readonly x: number; readonly wide: number }[], w: number, gap = 7): (number | null)[] {
  const close = (a: { readonly x: number; readonly wide: number } | undefined, b: { readonly x: number; readonly wide: number } | undefined): boolean => !!a?.wide && !!b?.wide && b.x - a.x < (a.wide + b.wide) / 2 + gap; let far = -Infinity;
  return pins.map((q, i) => {
    if (!q.wide) return null; const at = close(q, pins[i + 1]) ? q.x + 5 - q.wide : close(pins[i - 1], q) ? Math.max(q.x - 5, far + gap) : clamp(q.x - q.wide / 2, 4, w - 4 - q.wide);
    if (at < 4 || at + q.wide > w - 4 || at < far + gap || at > q.x + 9) return null; far = at + q.wide; return at;
  });
}
/**
 * The other times it went the same way, each a pin on its day under the name its line has: over the price where it had gone below, under it where it had
 * come back above. A time without a line, of which there were more than are drawn or which came later, is fainter and has no name. `lit`: the day of the one
 * pointed at (-1: none). Gives back where they stand.
 */
export function paintPins(ctx: CanvasRenderingContext2D, r: GuestRoom, pins: readonly Pin[], below: boolean, color: string, lit: number): Spot[] {
  const { p, view: v, days, w, h } = r, way = below ? -1 : 1; ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); ctx.lineCap = 'round'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.font = BOLD;
  const at = pins.map(q => ({ ...q, x: v.xOf(days.from + (q.day + 0.5) * DAY, w), foot: v.yOf(q.price, h), wide: q.name === null ? 0 : ctx.measureText(q.name).width })).filter(q => q.x > -6 && q.x < w + 6 && Number.isFinite(q.foot)), names = namesOver(at, w);
  const out = at.map((q, i): Spot => { const y = q.foot + way * STEM, x0 = names[i]!, mid = y + way * OVER; return { day: q.day, x: q.x, y, foot: q.foot, box: x0 === null ? null : { x0: x0 - 3, x1: x0 + q.wide + 3, y0: mid - 7, y1: mid + 7 } }; });
  // The one pointed at last, over its neighbours.
  for (const i of at.map((_, k) => k).sort((a, b) => Number(at[a]!.day === lit) - Number(at[b]!.day === lit))) {
    const q = at[i]!, { x, y, foot, box } = out[i]!, on = q.day === lit, seen = on || (q.name !== null && !q.back) ? 1 : 0.5; ctx.globalAlpha = 0.85 * seen; ctx.strokeStyle = p.bg; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(x, foot); ctx.lineTo(x, y); ctx.stroke(); ctx.globalAlpha = seen; ctx.strokeStyle = color; ctx.lineWidth = on ? 2 : 1.4; ctx.stroke(); if (q.off) dot(ctx, x, y, on ? HEAD + 1.4 : HEAD, p.bg, color, 1.5); else dot(ctx, x, y, on ? HEAD + 1.6 : HEAD, color, p.bg, 1.2);
    if (box) { ctx.globalAlpha = 0.82; ctx.fillStyle = p.bg; ctx.fillRect(box.x0, box.y0, box.x1 - box.x0, box.y1 - box.y0); ctx.globalAlpha = q.back && !on ? DIM_NAME : 1; ctx.fillStyle = p.text; ctx.fillText(q.name!, box.x0 + 3, (box.y0 + box.y1) / 2); }
  }
  ctx.restore(); return out;
}
/** Before a press: the ring where the lines would start, and a dot at each earlier time they would show. */
export function paintHint(ctx: CanvasRenderingContext2D, { p, view: v, days, w, h }: GuestRoom, at: { readonly day: number; readonly price: number }, others: readonly { readonly day: number; readonly price: number }[], color: string): void {
  const x = (day: number): number => v.xOf(days.from + (day + 0.5) * DAY, w); ctx.save(); ctx.beginPath(); ctx.rect(0, 0, w, h); ctx.clip(); for (const q of others) dot(ctx, x(q.day), v.yOf(q.price, h), 3.2, color, p.bg, 1.3); dot(ctx, x(at.day), v.yOf(at.price, h), 4.6, p.bg, color, 2.4); ctx.restore();
}
/** The same times on the level they crossed in a strip: a dot each. */
export function paintCrossed(ctx: CanvasRenderingContext2D, at: readonly { readonly x: number; readonly day: number; readonly on: boolean }[], y: number, color: string, rim: string, lit: number): void {
  for (const q of at) { ctx.globalAlpha = q.on || q.day === lit ? 1 : 0.5; dot(ctx, q.x, y, q.day === lit ? 4.8 : 3, color, rim, 1.2); } ctx.globalAlpha = 1;
}
