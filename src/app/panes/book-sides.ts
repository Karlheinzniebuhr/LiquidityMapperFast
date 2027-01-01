import { textOn, type Palette } from '../theme.ts';
import { price as fmtPrice } from '../format.ts';
import { figure } from '../units.ts';
import { t } from '../i18n.ts';
import type { AppState } from '../store.ts';
import { FONT, fill, paintWindow, say, sayWrapped, widthOf, type Rect } from './ladder-paint.ts';
import { farText, firstWidth, fullBar, lineAt, middle, peakOf, perStep, planSteps, pricesOf, reachWorth, rowOfUnit, rowsOf, sizeOf, stepWalls, unitOf, unitsIn, unitsOf, type Row, type Side, type StepWall, type Steps } from './book-steps.ts';
import { covered, onGrid, stretches, type BookSource } from './book-data.ts';
import { BLOCK_FROM, BLOCK_H, BLOCK_LOW, paintReadout, paintStretches, type ReadSide } from './book-head.ts';
import type { Grouped } from './levels-data.ts';

/** What a view of the book is drawn with: the material canvas and the ink over it, the room (`top`: under the answer), the books and how far they are shown. */
export interface FaceEnv extends BookSource { mat: CanvasRenderingContext2D; ctx: CanvasRenderingContext2D; p: Palette; w: number; h: number; top: number; phone: boolean; reach: number; tone: string; /** Whether the walls are shown (the page's Highlights). */ walls: boolean }

/** The margins, the line over the rows, the line where the rows grow wider, and a row's height at rest (a finger's, a pointer's, and where the book is low). */
const EDGE = 8, BAND_H = 22, SEAM_H = 16, ROW = { phone: 18, full: 18, low: 16, most: 24 } as const;

export interface SideRow { size: number; per: number; wall: (StepWall & { price: number }) | null }
export interface Laid { env: FaceEnv; steps: Steps; line: number; rows: Row[]; bid: SideRow[]; ask: SideRow[]; units: { bid: Float64Array; ask: Float64Array }; sides: { bid: Side; ask: Side }; said: Grouped; usual: number; full: number; y0: number; rowH: number; x: { l0: number; l1: number; r0: number; r1: number }; /** The room at each edge that the rows' prices take (0: the book is too narrow for them); a plain bar ends before it, a wall says its own price. */ edge: number; block: Rect; zone: Rect }
/** What is read: a side's price (it keeps to that price as the rows move), pinned by a press or only while the pointer is there. */
interface Read { ask: boolean; price: number; pinned: boolean }

/**
 * Both sides (2026-12-28): the order book by distance from the price, bids growing to the left and asks to the right of the distances, the nearest on top.
 * The numbers are book-steps.ts's; this lays them out, draws them and answers the pointer.
 */
export class BookSides {
  #steps: { key: string; mark: number; steps: Steps } | null = null;
  #reach: number | null = null;
  #line: number | null = null;
  #full = 0;
  #walls = { step: 0, held: new Set<string>() };
  #read: Read | null = null;
  #laid: Laid | null = null;

  /** What the last drawing laid out, for the tests and the picker's miniature. */
  get laid(): Laid | null { return this.#laid; }
  get pinned(): boolean { return this.#read?.pinned === true; }
  forget(): void { this.#laid = null; this.#read = null; }

  /** Lay the rows out for a room of `rows`; the steps stay while the price is about where they were chosen. */
  #plan(env: FaceEnv, rows: number): Steps {
    const reach = this.#reach = reachWorth(env.reach, covered(env), this.#reach), key = `${rows}|${reach}`, held = this.#steps;
    if (held && held.key === key && Math.abs(env.mark / held.mark - 1) < 0.03) return held.steps;
    const steps = planSteps({ mark: env.mark, reach, rows }); this.#steps = { key, mark: env.mark, steps };
    if (held && held.steps.step !== steps.step) { this.#line = null; this.#full = 0; }
    return steps;
  }

  /** Everything the drawing needs, worked out: the Summary takes its walls from it, and the picker its miniature. */
  layOut(env: FaceEnv): Laid {
    const { w, h, top } = env, low = h - top < BLOCK_FROM, blockH = low ? BLOCK_LOW : BLOCK_H, block = { x: EDGE, y: top + 4, w: w - 2 * EDGE, h: blockH }, y0 = block.y + blockH + 4 + BAND_H;
    const room = Math.max(80, h - y0 - 4 - SEAM_H), want = low ? ROW.low : env.phone ? ROW.phone : ROW.full, steps = this.#plan(env, Math.min(44, Math.floor(room / want)));
    const rows = rowsOf(steps), rowH = Math.min(ROW.most, Math.floor(room / rows.length)), n = unitsIn(steps), line = this.#line = lineAt(env.mark, steps.step, this.#line, this.#read !== null);
    const { bid, ask, said } = onGrid(env, steps.base, (line - n - 3) * steps.per, (line + n + 3) * steps.per), units = { bid: unitsOf(bid, false, line, steps), ask: unitsOf(ask, true, line, steps) };
    const first = { bid: firstWidth(env.mark, line, steps.step, false), ask: firstWidth(env.mark, line, steps.step, true) };
    const sized = (of: Float64Array, f: number): SideRow[] => rows.map(r => { const size = sizeOf(of, r); return { size, per: perStep(size, r, f), wall: null }; });
    const b = sized(units.bid, first.bid), a = sized(units.ask, first.ask), usual = middle([...b.slice(0, steps.even), ...a.slice(0, steps.even)].map(r => r.per));
    if (this.#walls.step !== steps.step) this.#walls = { step: steps.step, held: new Set() };
    const c = env.ctx, gutter = 2 * Math.ceil((Math.max(...rows.map(r => widthOf(c, FONT.figure, this.#far(r, steps, env.mark)))) + 12) / 2), l1 = Math.round((w - gutter) / 2), r0 = l1 + gutter, lane = l1 - EDGE;
    const priced = widthOf(c, FONT.small, fmtPrice((line + n) * steps.step, steps.step)) + 8, edge = priced <= lane * 0.36 ? priced : 0;
    const held = this.#walls.held, now = new Set<string>(); let largest = 0;
    for (const [isAsk, of, list, side] of [[false, units.bid, b, bid], [true, units.ask, a, ask]] as const) {
      const key = (u: number): string => `${isAsk ? 'a' : 'b'}${isAsk ? line + u : line - 1 - u}`;
      if (env.walls) for (const wall of stepWalls(of, steps, usual, u => held.has(key(u)))) { list[wall.row]!.wall = { ...wall, price: peakOf(side, isAsk, wall.unit, line, steps) }; now.add(key(wall.unit)); }
      for (const r of list) largest = Math.max(largest, r.wall ? r.wall.size : r.per * lane / (lane - edge));
    }
    this.#walls.held = now;
    const full = this.#full = fullBar(usual, largest, this.#full);
    return { env, steps, line, rows, bid: b, ask: a, units, sides: { bid, ask }, said, usual, full, y0, rowH, x: { l0: EDGE, l1, r0, r1: w - EDGE }, edge, block, zone: low ? { ...block, h: blockH + 4 + BAND_H } : block };
  }
  /** How far a row reaches from the price, as its label. */
  #far(r: Row, s: Steps, mark: number): string { return farText(r.to * s.step / mark, (r.to - r.from) * s.step / mark); }
  #top(l: Laid, k: number): number { return l.y0 + k * l.rowH + (k >= l.steps.even ? SEAM_H : 0); }

  draw(env: FaceEnv): void {
    const l = this.#laid = this.layOut(env), { ctx: c, mat: m, p } = env, { x, rowH, steps } = l;
    const read = this.#read, at = read ? this.#rowOf(l, read) : -1;
    if (read && at < 0 && !read.pinned) this.#read = null;
    if (read && at >= 0) paintReadout(m, c, p, l.zone, { distance: this.#far(l.rows[at]!, steps, env.mark), bid: this.#sideRead(l, at, false), ask: this.#sideRead(l, at, true), on: read.ask ? 'ask' : 'bid', pinned: read.pinned });
    else paintStretches(m, c, p, l.block, stretches(env), l.block.h < BLOCK_H);
    const low = l.block.h < BLOCK_H, lane = x.l1 - x.l0, most = lane - l.edge, px = (v: number, end = most): number => Math.min(end, Math.round(v / l.full * lane)), bandY = l.block.y + l.block.h + 4 + BAND_H / 2, mid = Math.round((x.l1 + x.r0) / 2);
    const usualPx = px(l.usual);
    // The line over the rows: whose each half is, the live price between them, and what the usual row holds, over its own line.
    if (!(read && at >= 0 && low)) {
      say(c, t('Bids'), x.l0, bandY, FONT.name, p.bid); say(c, t('Asks'), x.r1, bandY, FONT.name, p.ask, 'right');
      const tag = fmtPrice(env.mark), tw = widthOf(c, FONT.window, tag) + 14;
      paintWindow(c, p, { x: Math.round(mid - tw / 2), w: Math.round(tw), y: bandY, text: tag, tone: env.tone, left: false, right: false, edge: null });
      if (l.usual > 0) for (const dir of [-1, 1]) { const text = figure(l.usual), ux = dir < 0 ? x.l1 - usualPx : x.r0 + usualPx, half = widthOf(c, FONT.small, text) / 2, edge = widthOf(c, FONT.name, dir < 0 ? t('Bids') : t('Asks')) + 6; if (Math.abs(ux - mid) - half > tw / 2 + 4 && Math.abs(ux - mid) + half < w2(env.w) - EDGE - edge) say(c, text, ux, bandY + 1, FONT.small, p.muted, 'center'); }
    }
    // The rows.
    const seamY = this.#top(l, steps.even) - SEAM_H, foot = this.#top(l, l.rows.length);
    for (const s of [0.0025, 0.005, 0.01]) { const y = Math.round(l.y0 + s * env.mark / steps.step * rowH); if (y < seamY - 2) { fill(c, x.l0, y, lane, 1, p.text, 0.16); fill(c, x.r0, y, lane, 1, p.text, 0.16); } }
    // The usual row, a line down each half: under what is written.
    if (l.usual > 0) { c.save(); c.strokeStyle = p.text; c.globalAlpha = 0.42; c.setLineDash([2, 3]); c.beginPath(); for (const ux of [x.l1 - usualPx, x.r0 + usualPx]) for (const [a, b] of [[l.y0, seamY], [seamY + SEAM_H, foot]] as const) { c.moveTo(ux + 0.5, a); c.lineTo(ux + 0.5, b); } c.stroke(); c.restore(); }
    l.rows.forEach((r, k) => {
      const y = this.#top(l, k), inset = rowH >= 16 ? 2 : 1, bh = rowH - 2 * inset, by = y + inset, my = Math.round(y + rowH / 2), pair = [l.bid[k]!, l.ask[k]!] as const;
      const lens = pair.map(s => s.per > 0 ? Math.max(1, px(s.per)) : 0) as [number, number], both = Math.min(...lens);
      pair.forEach((s, i) => {
        const isAsk = i === 1, color = isAsk ? p.ask : p.bid, len = lens[i]!, wall = s.wall, bar = (from: number, to: number, a: number): void => { if (to > from) fill(m, isAsk ? x.r0 + from : x.l1 - to, by, to - from, bh, color, a); };
        // As much as the other side has there is pale, what it has more is not.
        bar(0, both, p.dark ? 0.3 : 0.26); bar(both, len, p.dark ? 0.72 : 0.66);
        if (!wall && s.per / l.full * lane > most + 1) fill(c, isAsk ? x.r0 + most - 3 : x.l1 - most, by, 3, bh, p.text, 0.9);
        if (wall) {
          const wl = Math.max(2, px(wall.size, lane)); bar(0, wl, 1);
          if (wall.size > l.full * 1.001) fill(c, isAsk ? x.r1 - 3 : x.l0, by, 3, bh, textOn(color, 1, p), 0.95);
          this.#sayWall(c, p, l, wall, isAsk, wl, my, color);
        } else if (l.edge) { const [lo, hi] = pricesOf(r, isAsk, l.line, steps.step); say(c, fmtPrice(isAsk ? hi : lo, steps.step), isAsk ? x.r1 : x.l0, my, FONT.small, p.muted, isAsk ? 'right' : 'left', 0.9); }
      });
      const strong = at === k, label = this.#far(r, steps, env.mark);
      if (strong) { fill(m, x.l0 - 4, y, x.r1 - x.l0 + 8, rowH, p.text, 0.08); fill(c, x.l1 + 1, y + 1, x.r0 - x.l1 - 2, rowH - 2, p.text, 0.92); c.save(); c.strokeStyle = p.text; c.lineWidth = 1; c.strokeRect((read!.ask ? x.r0 : x.l0 - 4) + 0.5, y + 0.5, lane + 3, rowH - 1); c.restore(); }
      say(c, label, mid, my, strong ? FONT.strong : FONT.figure, strong ? p.panel : p.muted, 'center');
    });
    // Where the rows grow wider.
    const seam = t('Rows of {step} from here', { step: fmtPrice(steps.step * steps.wide, steps.step * steps.wide) }), sw = widthOf(c, FONT.word, seam), sy = Math.round(seamY + SEAM_H / 2);
    fill(c, x.l0, sy, mid - sw / 2 - 8 - x.l0, 1, p.text, 0.3); fill(c, mid + sw / 2 + 8, sy, x.r1 - mid - sw / 2 - 8, 1, p.text, 0.3); say(c, seam, mid, sy, FONT.word, p.muted, 'center');
    if (!(l.usual > 0)) sayWrapped(c, t('No orders within reach of the price'), env.w / 2, l.y0 + 60, env.w - 40, p.muted);
  }
  /** A wall's size and price at its bar's far end: outside it where there is room, or inside at that end. In a book too narrow for either, the size stands in the bar and the price at the edge, as another row's does. */
  #sayWall(c: CanvasRenderingContext2D, p: Palette, l: Laid, w: StepWall & { price: number }, ask: boolean, len: number, y: number, color: string): void {
    const size = figure(w.size), at = `@ ${fmtPrice(w.price, l.steps.base)}`, sw = widthOf(c, FONT.strong, size), aw = widthOf(c, FONT.figure, at), all = sw + 5 + aw, lane = l.x.l1 - l.x.l0, out = lane - len - 5 >= all;
    const inside = !out && len - 8 >= all, ink = inside ? textOn(color, 1, p) : p.text, dir = ask ? 1 : -1;
    if (!out && !inside) {
      const far = dir * lane + (ask ? l.x.r0 : l.x.l1), price = fmtPrice(w.price, l.steps.base), pw = widthOf(c, FONT.small, price), held = len - 8 >= sw, align = ask ? 'left' : 'right';
      if (held) say(c, size, (ask ? l.x.r0 : l.x.l1) + dir * 5, y, FONT.strong, textOn(color, 1, p), align); else if (lane - len - 5 >= sw) say(c, size, (ask ? l.x.r0 : l.x.l1) + dir * (len + 5), y, FONT.strong, p.text, align);
      if (lane - len - (held ? 6 : sw + 16) >= pw) say(c, price, far, y, FONT.small, p.text, ask ? 'right' : 'left');
      return;
    }
    let x = (ask ? l.x.r0 : l.x.l1) + dir * (out ? len + 5 : len - 5 - all);
    const words: [string, string, number][] = [[size, FONT.strong, sw], [at, FONT.figure, aw]];
    if (out) c.clearRect(ask ? x - 2 : x - all - 2, y - 7, all + 4, 14);
    // Read from left to right on both sides, so the words change places on the left one.
    for (const [text, font, wide] of ask ? words : [...words].reverse()) { say(c, text, x, y, font, ink, ask ? 'left' : 'right'); x += dir * (wide + 5); }
  }

  /* ---- what is read ---------------------------------------------------------------------------------------------------------------------------- */

  #rowOf(l: Laid, r: Read): number { return rowOfUnit(l.steps, unitOf(r.price, r.ask, l.line, l.steps.step)); }
  /** The row and side at a point, or null (`near`: a finger beyond the rows' ends reads the last one). */
  #at(x: number, y: number, near = false): { row: number; ask: boolean } | null {
    const l = this.#laid; if (!l) return null;
    const { even } = l.steps, seam = this.#top(l, even) - SEAM_H, foot = this.#top(l, l.rows.length);
    if (!near && (y < l.y0 || y >= foot)) return null;
    const yy = Math.max(l.y0, Math.min(foot - 1, y)), row = yy < seam ? Math.floor((yy - l.y0) / l.rowH) : yy < seam + SEAM_H ? (yy < seam + SEAM_H / 2 ? even - 1 : even) : even + Math.floor((yy - seam - SEAM_H) / l.rowH);
    return { row: Math.max(0, Math.min(l.rows.length - 1, row)), ask: x >= (l.x.l1 + l.x.r0) / 2 };
  }
  #reads(row: number, ask: boolean, pinned: boolean): Read {
    const l = this.#laid!, r = l.rows[row]!, wall = (ask ? l.ask : l.bid)[row]!.wall, [lo, hi] = pricesOf(r, ask, l.line, l.steps.step);
    // It keeps to the wall's own price where the row has one.
    return { ask, price: wall ? wall.price : (lo + hi) / 2, pinned };
  }
  /** The pointer over the book, or gone from it (null): a pinned row stays. True where the book is to be drawn again. */
  point(at: { x: number; y: number } | null, finger = false): boolean {
    if (this.#read?.pinned) return false;
    const hit = at && this.#at(at.x, at.y, finger), was = this.#read, l = this.#laid;
    if (!hit || !l) { this.#read = null; return was !== null; }
    if (was && was.ask === hit.ask && this.#rowOf(l, was) === hit.row) return false;
    this.#read = this.#reads(hit.row, hit.ask, false); return true;
  }
  /** A press: on a row it stays read, on the row that is it is let go, and on the figures too. */
  tap(x: number, y: number): boolean {
    const l = this.#laid, was = this.#read; if (!l) return false;
    if (was?.pinned && y < l.zone.y + l.zone.h) { this.#read = null; return true; }
    const hit = this.#at(x, y); if (!hit) return false;
    this.#read = was?.pinned && was.ask === hit.ask && this.#rowOf(l, was) === hit.row ? null : this.#reads(hit.row, hit.ask, true);
    return true;
  }
  /** Whether a press at a point does something. */
  reads(x: number, y: number): boolean { return this.#at(x, y) !== null || (this.pinned && this.#laid !== null && y < this.#laid.zone.y + this.#laid.zone.h); }
  letGo(): boolean { const was = this.#read; this.#read = null; return was !== null; }
  /** What is read now, put back when called. */
  keep(): () => void { const was = this.#read; return () => { this.#read = was; }; }
  /** The keyboard: a row up or down, or the other side; the first key reads the nearest bids. */
  move(rows: number, side = 0): void {
    const l = this.#laid; if (!l) return;
    const was = this.#read, row = was ? this.#rowOf(l, was) : -1;
    this.#read = this.#reads(Math.max(0, Math.min(l.rows.length - 1, was ? Math.max(0, row) + rows : 0)), side ? side > 0 : was?.ask ?? false, true);
  }
  /** Read a price from elsewhere (the Summary's walls and stretches): it is pinned as soon as the book is laid out. */
  open(price: number, ask: boolean): void { this.#read = { ask, price, pinned: true }; }
  /** The prices read, for the map's line. */
  get shared(): AppState['bookHover'] {
    const l = this.#laid, r = this.#read, row = l && r ? this.#rowOf(l, r) : -1; if (!l || !r || row < 0) return null;
    const wall = (r.ask ? l.ask : l.bid)[row]!.wall, [lo, hi] = pricesOf(l.rows[row]!, r.ask, l.line, l.steps.step);
    return wall && l.rows[row]!.wide ? { lo: (r.ask ? l.line + wall.unit : l.line - wall.unit - 1) * l.steps.step, step: l.steps.step, side: r.ask ? 'ask' : 'bid' } : { lo, step: hi - lo, side: r.ask ? 'ask' : 'bid' };
  }

  #sideRead(l: Laid, row: number, ask: boolean): ReadSide {
    const { steps, line, said } = l, r = l.rows[row]!, me = (ask ? l.ask : l.bid)[row]!, [lo, hi] = pricesOf(r, ask, line, steps.step), units = ask ? l.units.ask : l.units.bid;
    let total = 0; for (let u = 0; u < r.to; u++) total += units[u]!;
    const from = (ask ? line + r.from : line - r.to) * steps.per - said.bin0, to = from + (r.to - r.from) * steps.per, first = r.from === 0;
    const venues = said.ids.map((id, i) => { const v = (ask ? said.ask : said.bid)[i]!; let size = 0; for (let k = first && ask ? 0 : Math.max(0, from); k < (first && !ask ? v.length : Math.min(v.length, to)); k++) size += v[k]!; return { id, size }; }).filter(q => q.size > 0).sort((a, b) => b.size - a.size);
    let best = r.from; for (let u = r.from; u < r.to; u++) if (units[u]! > units[best]!) best = u;
    const peak = r.wide && units[best]! > 0 ? `${figure(units[best]!)} @ ${fmtPrice(peakOf(ask ? l.sides.ask : l.sides.bid, ask, best, line, steps), steps.base)}` : '';
    return { prices: `${fmtPrice(lo, steps.step)} – ${fmtPrice(hi, steps.step)}`, size: me.size, total, venues, ...(peak ? { peak } : {}), ...(me.wall ? { wall: me.wall.times } : {}) };
  }
}
const w2 = (w: number): number => w / 2;
