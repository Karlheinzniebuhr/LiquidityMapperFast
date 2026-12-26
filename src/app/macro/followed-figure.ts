import { t } from '../i18n.ts';
import type { Scene, Theme } from '../guide/figures.ts';
import type { PointingKit } from '../inner/skiron-figure.ts';
import { changeText } from './dates.ts';

/**
 * The moving figure of what followed (guide/figures.ts, on its Guide page): a made-up price that falls below its own average three times and then once
 * more. What it did after each of the three is lifted out of its place and laid onto the fourth, as the page draws it (followed-paint.ts); then a hand
 * goes over the days to come and the figures at the lines' ends follow it. It rests on the lines with their figures, which is all a reader without
 * motion sees. A pointer right of today takes the hand's place.
 */
type Ctx = CanvasRenderingContext2D;
export interface FollowedWords { readonly before: string; readonly after: string; readonly laid: string; readonly read: string; readonly line: string; readonly one: string; readonly fell: string }

/** The price by week, as logarithms: its turns, eased from one to the next, with small moves that are the same every time. */
const TURNS = [[0, 0], [26, 0.95], [34, 0.8], [41, 0.45], [52, 0.2], [60, 0.42], [72, 0.62], [88, 1.35], [97, 1.55], [104, 1.2], [110, 0.95], [118, 1.3], [134, 1.62], [142, 1.3], [150, 1.02], [160, 0.72], [172, 0.88], [186, 1.5], [200, 1.95], [209, 2.05], [217, 1.62], [223, 1.42]] as const;
const WEEKS = 224, OVER = 46, STAYED = 10, AHEAD = 56;
const hash = (i: number): number => { const x = Math.sin(i * 127.1 + 11.7) * 43_758.5453; return x - Math.floor(x); };
export const PRICE: readonly number[] = Array.from({ length: WEEKS }, (_, i) => { const k = Math.max(1, TURNS.findIndex(q => i <= q[0])), [a, from] = TURNS[k - 1]!, [b, to] = TURNS[k]!; return from + (to - from) * (1 - Math.cos(Math.PI * (i - a) / (b - a))) / 2 + (hash(i) - 0.5) * 0.09; });
/** Its average over the 46 weeks before; and the weeks it fell below that after ten in a row above it, this time the last of them. */
export const AVERAGE: readonly number[] = PRICE.map((_, i) => { const own = PRICE.slice(Math.max(0, i - OVER + 1), i + 1); return own.reduce((a, b) => a + b, 0) / own.length; });
export const FELL: readonly number[] = PRICE.flatMap((v, i) => i > OVER / 2 && v <= AVERAGE[i]! && PRICE.slice(i - STAYED, i).every((q, k) => q > AVERAGE[i - STAYED + k]!) ? [i] : []);
const HERE = FELL.at(-1)!, EARLIER = FELL.slice(0, -1), LOW = -0.12, HIGH = 2.74;

/** When: the earlier times are marked, their weeks after light up, each is laid onto this time, the figures stand, the hand sets out and is back. */
const MS = 16_000, MARKS = 0.03, LIGHT = 0.2, LAID = 0.34, SLIDES = 0.14, STAND = 0.64, HAND = 0.72, BACK = 0.95, STRIP = 44;
/** From the price to the head of a pin (px): the earlier times stand under pins, as they do on the chart. */
const PIN = 18;

interface Layout { readonly x0: number; readonly x1: number; readonly top: number; readonly foot: number; readonly dx: number; readonly dy: number }
function layout(w: number, h: number): Layout { const x0 = 10, x1 = w - 10, top = STRIP + 4, foot = h - 24; return { x0, x1, top, foot, dx: (x1 - x0 - 58) / (HERE + AHEAD), dy: (foot - top - 12) / (HIGH - LOW) }; }
const xOf = (l: Layout, week: number): number => l.x0 + 2 + week * l.dx, yOf = (l: Layout, v: number): number => l.foot - 6 - (v - LOW) * l.dy;

export function followedScene(k: PointingKit, words: () => FollowedWords): Scene {
  const ring = (g: Ctx, x: number, y: number, r: number, ink: string, th: Theme): void => { g.fillStyle = th.bg; g.strokeStyle = ink; g.lineWidth = 2; g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.stroke(); };
  return {
    duration: MS, rest: 0.68, height: 300,
    draw(g, w, h, u, th, ptr) {
      const l = layout(w, h), said = words(), x = (i: number): number => xOf(l, i), y = (v: number): number => yOf(l, v), gone = 1 - k.smooth((u - BACK) / (1 - BACK)), trace = (from: number, to: number, at: (i: number) => readonly [number, number]): void => { g.beginPath(); for (let i = from; i <= to; i++) g.lineTo(...at(i)); g.stroke(); };
      g.fillStyle = th.bg; g.fillRect(0, 0, w, h); g.fillStyle = th.panel; g.fillRect(l.x0, l.top, l.x1 - l.x0, l.foot - l.top); g.strokeStyle = th.line; g.lineWidth = 1; g.strokeRect(l.x0 + 0.5, l.top + 0.5, l.x1 - l.x0 - 1, l.foot - l.top - 1); g.lineJoin = g.lineCap = 'round';
      const today = Math.round(x(WEEKS - 1)) + 0.5; g.strokeStyle = th.muted; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(today, l.top); g.lineTo(today, l.foot + 3); g.stroke(); g.setLineDash([]); k.note(g, t('Today'), today, l.foot + 13, th, 'center');
      g.strokeStyle = th.ui; g.lineWidth = 1.6; g.globalAlpha = 0.55; trace(0, WEEKS - 1, i => [x(i), y(AVERAGE[i]!)]); g.globalAlpha = 1; g.strokeStyle = th.muted; g.lineWidth = 1.4; trace(0, WEEKS - 1, i => [x(i), y(PRICE[i]!)]);
      const start = PRICE[HERE]!, stand = k.smooth((u - STAND) / 0.04) * gone;
      if (stand > 0) { g.globalAlpha = stand * 0.7; g.strokeStyle = th.text; g.lineWidth = 1; g.setLineDash([1.5, 3.5]); g.beginPath(); g.moveTo(x(HERE), y(start)); g.lineTo(x(HERE + AHEAD), y(start)); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; }
      // The hand's day to come, or the pointer's: the figures at the ends are those of that day, else those of the last.
      const mine = ptr && ptr.x > x(HERE) + 2 && ptr.x < x(HERE + AHEAD) + 4 && ptr.y > l.top && ptr.y < l.foot, led = u >= HAND && u < BACK, day = mine ? Math.max(1, Math.min(AHEAD, Math.round((ptr.x - x(HERE)) / l.dx))) : led ? Math.round(AHEAD * (1 - 0.72 * Math.sin(Math.PI * (u - HAND) / (BACK - HAND)))) : AHEAD;
      EARLIER.forEach((from, n) => {
        const base = PRICE[from]!, go = k.smooth((u - LAID - n * 0.07) / SLIDES), lit = k.smooth((u - LIGHT) / 0.05) * gone, sx = x(from) + (x(HERE) - x(from)) * go, sy = y(base) + (y(start) - y(base)) * go, at = (i: number): readonly [number, number] => [sx + i * l.dx, sy - (PRICE[from + i]! - base) * l.dy];
        if (lit > 0) { g.globalAlpha = lit * 0.8; g.strokeStyle = th.panel; g.lineWidth = 4.4; trace(0, AHEAD, at); g.globalAlpha = lit * (0.6 + 0.2 * n); g.strokeStyle = th.ui; g.lineWidth = 2; trace(0, AHEAD, at); g.globalAlpha = 1; }
        const seen = k.smooth((u - MARKS - n * 0.045) / 0.03); if (seen > 0) { const px = x(from), foot = y(base), head = foot - PIN * seen; g.globalAlpha = seen; g.strokeStyle = th.panel; g.lineWidth = 4.4; g.beginPath(); g.moveTo(px, foot); g.lineTo(px, head); g.stroke(); g.strokeStyle = th.ui; g.lineWidth = 1.6; g.stroke(); g.fillStyle = th.ui; g.beginPath(); g.arc(px, head, 4, 0, Math.PI * 2); g.fill(); k.note(g, String(n + 1), px, head - 11, th, 'center', th.text, 11, 700); g.globalAlpha = 1; }
        if (stand > 0) { const grew = Math.exp(PRICE[from + day]! - base) - 1, [ex, ey] = at(AHEAD), [dx, dy] = at(day); g.globalAlpha = stand; k.note(g, String(n + 1), ex + 6, ey, th, 'left', th.text, 11, 700); k.note(g, changeText(grew), ex + 15, ey, th, 'left', grew < 0 ? th.ask : th.bid, k.fitSize(g, '+000 %', l.x1 - ex - 18, 11, 600), 600); if (day < AHEAD) { g.fillStyle = th.ui; g.beginPath(); g.arc(dx, dy, 3, 0, Math.PI * 2); g.fill(); } g.globalAlpha = 1; }
      });
      if (u >= MARKS + 0.13) ring(g, x(HERE), y(start), 4.6, th.text, th);
      if (stand > 0 && day < AHEAD) { const hx = Math.round(x(HERE + day)) + 0.5; g.globalAlpha = stand; g.strokeStyle = th.muted; g.lineWidth = 1; g.setLineDash([3, 3]); g.beginPath(); g.moveTo(hx, l.top); g.lineTo(hx, l.foot); g.stroke(); g.setLineDash([]); g.globalAlpha = 1; if (!mine) k.pointer(g, hx, y(start) + 26, th); }
      k.strip(g, w, th, u, MS, [[0, said.before], [LIGHT, said.after], [LAID, said.laid], [HAND, said.read]]);
    },
    describe(w, h, px, py) {
      const l = layout(w, h), said = words(); if (px < l.x0 || px > l.x1 || py < l.top || py > l.foot) return null; if (px > xOf(l, WEEKS - 1)) return said.one;
      if (FELL.some(i => { const foot = yOf(l, PRICE[i]!); return Math.hypot(px - xOf(l, i), py - Math.max(foot - (i === HERE ? 0 : PIN + 8), Math.min(foot, py))) < 12; })) return said.fell; const i = Math.max(0, Math.min(WEEKS - 1, Math.round((px - l.x0 - 2) / l.dx))); return Math.abs(py - yOf(l, AVERAGE[i]!)) < 10 ? said.line : null;
    },
  };
}
