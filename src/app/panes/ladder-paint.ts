import { activeInfoLook, chromeOf } from '../infobox.ts';
import { wrapText } from '../text-fit.ts';
import { textOn, type Palette } from '../theme.ts';
import { drawVenueMark } from '../venue-marks.ts';

/**
 * How the order book's instrument is drawn (2026-12-24): the scale of prices with the live price in its window, the lamps that say which side holds
 * more, the exchanges' shares and the running totals. Each is a function of where it stands and what it says; the pane (`ladder-pane.ts`) decides both.
 * `m` is the material canvas (under the cues' light), `c` the ink above it. Nothing here blurs, and everything stands on whole pixels.
 */
type C = CanvasRenderingContext2D;
export interface Rect { x: number; y: number; w: number; h: number }

// Consolas by its name: `monospace` alone is another, thinner face on a Russian or a Japanese page.
const MONO = 'ui-monospace, SFMono-Regular, Menlo, Consolas, monospace', SANS = 'ui-sans-serif, system-ui, sans-serif';
/** The book's type: figures in the page's figure face, words in its text face. */
export const FONT = Object.freeze({ figure: `11px ${MONO}`, strong: `600 11px ${MONO}`, window: `600 12px ${MONO}`, small: `9px ${MONO}`, wait: `10px ${MONO}`, word: `10px ${SANS}`, name: `600 11px ${SANS}` });
export const leadFont = (px: number): string => `600 ${px}px ${SANS}`;

const widths = new Map<string, number>();
/** A text's width in a font, kept between frames (the same prices, names and sizes are measured again and again); emptied when it grows large. */
export function widthOf(c: C, font: string, text: string): number {
  const key = `${font}\u0001${text}`, held = widths.get(key);
  if (held !== undefined) return held;
  if (widths.size >= 4_000) widths.clear();
  c.font = font; const w = c.measureText(text).width;
  widths.set(key, w);
  return w;
}
export function fill(c: C, x: number, y: number, w: number, h: number, color: string, alpha = 1): void {
  if (!(w > 0) || !(h > 0)) return;
  c.globalAlpha = alpha; c.fillStyle = color; c.fillRect(x, y, w, h); c.globalAlpha = 1;
}
export function say(c: C, text: string, x: number, y: number, font: string, color: string, align: CanvasTextAlign = 'left', alpha = 1): void {
  if (c.font !== font) c.font = font;
  c.textAlign = align; c.textBaseline = 'middle'; c.globalAlpha = alpha; c.fillStyle = color; c.fillText(text, x, y + 0.5); c.globalAlpha = 1;
}
/** Words that may lie over a line or an area's edge: a thin rim of the pane's own ground around them keeps them readable. */
export function sayOver(c: C, text: string, x: number, y: number, font: string, color: string, ground: string, align: CanvasTextAlign = 'left', alpha = 1): void {
  c.save(); c.font = font; c.textAlign = align; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 3; c.strokeStyle = ground; c.globalAlpha = 0.7; c.strokeText(text, x, y + 0.5); c.restore();
  say(c, text, x, y, font, color, align, alpha);
}

/* ---- the scale ----------------------------------------------------------------------------------------------------------------------------- */

/** What the scale is made of in the look that is on: a drum behind the glass of an instrument, a raised bar of the 1990s desktop, or a plain strip. */
type Tape = 'drum' | 'bevel' | 'plain';
function tapeOf(): Tape {
  const look = activeInfoLook();
  return look.frame === 'bevel' ? 'bevel' : look.frame === 'textmode' || look.philosophy === 'flat' || look.philosophy === 'minimal' ? 'plain' : 'drum';
}
/** The scale's ground from `y0` to `y1`: the ink laid thinly over whatever the pane is made of (glass included), darker toward both ends as a drum turning away. */
export function paintTape(m: C, p: Palette, x: number, w: number, y0: number, y1: number): void {
  const tape = tapeOf(), h = y1 - y0;
  if (tape === 'bevel') { const chrome = chromeOf(p); fill(m, x, y0, w, h, chrome.face); fill(m, x, y0, 1, h, chrome.hi); fill(m, x + w - 1, y0, 1, h, chrome.lo); return; }
  fill(m, x, y0, w, h, p.text, p.dark ? 0.055 : 0.04);
  if (tape === 'drum') {
    const shade = p.dark ? 0.32 : 0.06, drum = m.createLinearGradient(0, y0, 0, y1);
    drum.addColorStop(0, `rgba(0,0,0,${shade})`); drum.addColorStop(0.16, 'rgba(0,0,0,0)'); drum.addColorStop(0.84, 'rgba(0,0,0,0)'); drum.addColorStop(1, `rgba(0,0,0,${shade})`);
    m.fillStyle = drum; m.fillRect(x, y0, w, h);
  }
  fill(m, x, y0, 1, h, p.line); fill(m, x + w - 1, y0, 1, h, p.line);
}
/** The scale's ticks, one a row on both its edges, longer where a price is written: `mids` the rows' middles (whole pixels), `long` which are the long ones. */
export function paintTicks(m: C, p: Palette, x: number, w: number, mids: readonly number[], long: readonly boolean[]): void {
  m.fillStyle = p.muted;
  for (const major of [false, true]) {
    m.globalAlpha = major ? 0.95 : 0.5;
    const len = major ? 7 : 3;
    mids.forEach((y, i) => { if (long[i] === major) { m.fillRect(x + 1, y, len, 1); m.fillRect(x + w - 1 - len, y, len, 1); } });
  }
  m.globalAlpha = 1;
}

/** The live price's window: its height, how far its pointers reach into the lanes, and how far from its middle no other price is written. */
export const WINDOW_H = 20, POINTER = 6, CLEAR = 16;
/**
 * The live price in its window on the scale, in the price line's colour, a pointer to each lane there is. `edge`: the price is past the top or the
 * bottom of the rows, and the window waits there and points the way.
 */
export function paintWindow(c: C, p: Palette, o: { x: number; w: number; y: number; text: string; tone: string; left: boolean; right: boolean; edge: 'top' | 'bottom' | null }): void {
  const { x, w } = o, y0 = Math.round(o.y - WINDOW_H / 2), y1 = y0 + WINDOW_H, mid = y0 + WINDOW_H / 2, tip = x + w / 2;
  c.fillStyle = o.tone; c.beginPath(); c.moveTo(x, y0);
  if (o.edge === 'top') { c.lineTo(tip - POINTER, y0); c.lineTo(tip, y0 - POINTER + 1); c.lineTo(tip + POINTER, y0); }
  c.lineTo(x + w, y0); if (o.right && !o.edge) c.lineTo(x + w + POINTER, mid); c.lineTo(x + w, y1);
  if (o.edge === 'bottom') { c.lineTo(tip + POINTER, y1); c.lineTo(tip, y1 + POINTER - 1); c.lineTo(tip - POINTER, y1); }
  c.lineTo(x, y1); if (o.left && !o.edge) c.lineTo(x - POINTER, mid);
  c.closePath(); c.fill();
  say(c, o.text, x + w / 2, mid, FONT.window, textOn(o.tone, 1, p), 'center');
}
/** A price of the scale in a box: the row the pointer is on. */
export function paintPointed(c: C, p: Palette, x: number, w: number, y: number, text: string): void {
  const y0 = Math.round(y) - 8;
  fill(c, x + 1, y0, w - 2, 16, p.panel, 0.97);
  c.strokeStyle = p.text; c.lineWidth = 1; c.strokeRect(x + 1.5, y0 + 0.5, w - 3, 15);
  say(c, text, x + w / 2, y0 + 8, FONT.strong, p.text, 'center');
}

/* ---- the running totals --------------------------------------------------------------------------------------------------------------------- */

/** A row of the totals, from the price outward: where it stands, how far its own side's total reaches and how far the other side's at the same distance (x). */
export interface TotalRow { near: number; far: number; own: number; other: number }
/**
 * A side's running total as an area growing from the scale (`x0`): what it holds up to each row, laid thinly, and what it holds beyond the other side
 * within the same distance, stronger. The other side's total is the dashed line; without it (`compare` false) the area is one tone.
 */
export function paintTotal(m: C, c: C, rows: readonly TotalRow[], x0: number, color: string, other: string, compare: boolean): void {
  if (!rows.length) return;
  const area = (from: (q: TotalRow) => number, to: (q: TotalRow) => number, part: readonly TotalRow[]): void => {
    m.beginPath(); m.moveTo(from(part[0]!), part[0]!.near);
    for (const q of part) { m.lineTo(to(q), q.near); m.lineTo(to(q), q.far); }
    for (let i = part.length - 1; i >= 0; i--) { const q = part[i]!; m.lineTo(from(q), q.far); m.lineTo(from(q), q.near); }
    m.closePath(); m.fill();
  };
  m.fillStyle = color;
  m.globalAlpha = compare ? 0.2 : 0.3; area(() => x0, q => compare ? Math.min(q.own, q.other) : q.own, rows);
  if (compare) {
    // What it holds beyond the other side, in runs of rows (the lead can come and go with the distance).
    m.globalAlpha = 0.55;
    for (let i = 0; i < rows.length; i++) { if (rows[i]!.own <= rows[i]!.other) continue; let j = i; while (j + 1 < rows.length && rows[j + 1]!.own > rows[j + 1]!.other) j++; area(q => q.other, q => q.own, rows.slice(i, j + 1)); i = j; }
  }
  m.globalAlpha = 1;
  // Its edge where the other side holds more, so that the thin area ends in a line.
  outline(m, rows, q => q.own, color, 0.75, []);
  if (compare) outline(c, rows, q => q.other, other, 0.85, [2, 2]);
}
/** One exchange's own part of a side's running total (`own`), as a line over the area: the exchange held alight. */
export const paintPart = (c: C, rows: readonly TotalRow[], color: string): void => outline(c, rows, q => q.own, color, 0.95, [], 2);
function outline(c: C, rows: readonly TotalRow[], at: (q: TotalRow) => number, color: string, alpha: number, dash: number[], width = 1): void {
  c.save(); c.strokeStyle = color; c.globalAlpha = alpha; c.lineWidth = width; c.setLineDash(dash); c.beginPath();
  rows.forEach((q, i) => { const x = at(q) + (width === 2 ? 0 : dash.length ? 0.5 : -0.5); if (!i) c.moveTo(x, q.near); else c.lineTo(x, q.near); c.lineTo(x, q.far); });
  c.stroke(); c.restore();
}

/** Words on as many lines as a lane `w` px wide needs: why there is nothing to see in it. Centred on (`x`, `y`), or from there down when `align` is left. */
export function sayWrapped(c: C, text: string, x: number, y: number, w: number, color: string, align: 'center' | 'left' = 'center'): void {
  const lines = wrapText(words => widthOf(c, FONT.word, words), text, w), from = align === 'center' ? y - (lines.length - 1) / 2 * 13 : y;
  lines.forEach((line, i) => say(c, line, x, from + i * 13, FONT.word, color, align));
}
