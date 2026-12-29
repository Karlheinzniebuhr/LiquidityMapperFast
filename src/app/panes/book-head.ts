import type { InfoLine } from '../infobox.ts';
import { EVEN, leading } from '../pane-answers.ts';
import type { Palette } from '../theme.ts';
import { wrapText } from '../text-fit.ts';
import { figure, unitName } from '../units.ts';
import { drawVenueMark } from '../venue-marks.ts';
import { t } from '../i18n.ts';
import { FONT, fill, say, widthOf, type Rect } from './ladder-paint.ts';
import type { Stretch } from './book-steps.ts';

/**
 * The block at the head of the order book, the same in each of its views: at rest both sides compared by stretch (which leads near the price, and which
 * further out), and while a row is read the figures of that row. What is read is said up here and never over the rows, so nothing covers what it is about.
 */
type C = CanvasRenderingContext2D;

/** The block's height: three stretches, or one line of three where the book is low (a phone held sideways), and from which height of the whole book it has all three. */
export const BLOCK_H = 72, BLOCK_LOW = 22, BLOCK_FROM = 420;
const MONO = FONT.figure.slice(5), BOLD = `600 12px ${MONO}`, SIZE = `700 14px ${MONO}`;

/** A distance as a label: "0.25%", "1%". */
export const shareText = (share: number): string => { const pct = Number((share * 100).toPrecision(3)); return `${pct < 1 && pct > 0 ? pct.toFixed(2).replace(/0$/, '') : pct}%`; };
/** Which side leads and by how much, in its colour. */
export function verdictOf(bid: number, ask: number, p: Palette): { text: string; short: string; color: string; lead: 1 | -1 | 0 } {
  const r = leading(bid, ask);
  if (!r) return { text: '–', short: '–', color: p.muted, lead: 0 };
  if (!r.lead) return { text: t('About even'), short: '1×', color: p.text, lead: 0 };
  const a = { value: r.text };
  return { text: r.lead > 0 ? t('Bids {value}', a) : t('Asks {value}', a), short: r.text, color: r.lead > 0 ? p.bid : p.ask, lead: r.lead };
}
/** Both sides' shares of a stretch as one bar parted between them, the leading one in full, a tick at the middle. */
export function paintSplit(m: C, c: C, p: Palette, x: number, y: number, w: number, h: number, bid: number, ask: number): void {
  const all = bid + ask; if (!(w > 0)) return;
  if (!(all > 0)) { fill(m, x, y, w, h, p.line, 0.5); return; }
  const cut = Math.max(1, Math.min(w - 1, Math.round(w * bid / all))), even = Math.max(bid, ask) < EVEN * Math.min(bid, ask);
  fill(m, x, y, cut, h, p.bid, even || bid > ask ? 0.9 : 0.42); fill(m, x + cut, y, w - cut, h, p.ask, even || ask > bid ? 0.9 : 0.42);
  fill(c, x + cut - 1, y, 1, h, p.panel);
  const mid = x + Math.round(w / 2); fill(c, mid, y - 2, 1, h + 4, p.text, 0.85);
}

/** The stretches in the block: a line each (the distance, both totals with the bar between them, the side that leads), or all in one line where it is low. */
export function paintStretches(m: C, c: C, p: Palette, box: Rect, list: readonly Stretch[], low: boolean): void {
  if (low) {
    const w = box.w / list.length, y = Math.round(box.y + box.h / 2);
    const labels = list.map(s => shareText(s.to)), ends = list.map(s => verdictOf(s.bid, s.ask, p)), lw = Math.max(...labels.map(l => widthOf(c, FONT.small, l))), ew = Math.max(...ends.map(e => widthOf(c, FONT.strong, e.short)));
    list.forEach((s, i) => {
      const x = Math.round(box.x + i * w), right = Math.round(box.x + (i + 1) * w) - (i < list.length - 1 ? 14 : 0), e = ends[i]!;
      say(c, labels[i]!, x, y, FONT.small, p.muted); say(c, e.short, right, y, FONT.strong, e.color, 'right');
      paintSplit(m, c, p, x + lw + 6, y - 4, right - x - lw - ew - 12, 8, s.bid, s.ask);
    });
    return;
  }
  const h = box.h / list.length, ends = list.map(s => verdictOf(s.bid, s.ask, p)), sums = list.map(s => [figure(s.bid), figure(s.ask)] as const);
  const long = list.map(s => s.from > 0 ? `${shareText(s.from).slice(0, -1)}–${shareText(s.to)}` : `0–${shareText(s.to)}`), brief = list.map(s => shareText(s.to));
  const wide = (of: readonly string[], font: string): number => Math.ceil(Math.max(...of.map(x => widthOf(c, font, x))));
  const bw = wide(sums.map(s => s[0]), FONT.figure), aw = wide(sums.map(s => s[1]), FONT.figure);
  // The words shorten before the bar does: first the side's name in the verdict, then the distance's beginning.
  const forms = [[long, true], [long, false], [brief, false]] as const;
  const [names, named] = forms.find(([n, full]) => box.w - wide(n, FONT.figure) - bw - aw - wide(ends.map(e => full ? e.text : e.short), FONT.name) - 34 >= 64) ?? forms[2];
  const nw = wide(names, FONT.figure), ew = wide(ends.map(e => named ? e.text : e.short), FONT.name), x0 = box.x + nw + 10 + bw + 7, x1 = box.x + box.w - ew - 10 - aw - 7;
  list.forEach((s, i) => {
    const y = Math.round(box.y + (i + 0.5) * h), e = ends[i]!;
    say(c, names[i]!, box.x, y, FONT.figure, p.muted);
    say(c, sums[i]![0], x0 - 7, y, FONT.figure, p.text, 'right', e.lead >= 0 ? 1 : 0.75); say(c, sums[i]![1], x1 + 7, y, FONT.figure, p.text, 'left', e.lead <= 0 ? 1 : 0.75);
    paintSplit(m, c, p, x0, y - 5, x1 - x0, 10, s.bid, s.ask);
    say(c, named ? e.text : e.short, box.x + box.w, y, FONT.name, e.color, 'right');
  });
}

/* ---- what is read ------------------------------------------------------------------------------------------------------------------------------ */

/** One side of a row that is read: its prices, what rests there, and on the way out to its far edge; the exchanges, the largest first; the largest single price where the row holds many; how many times its neighbours it holds where it is a wall; what changed last. */
export interface ReadSide { prices: string; size: number; total: number | null; venues: readonly { id: string; size: number }[]; peak?: string; wall?: number; note?: string }
/** A row that is read, on both sides at one distance: `on` is the side pointed at. `pinned`: it stays until it is let go (the cross, or the same row again). */
export interface Readout { distance: string; bid: ReadSide | null; ask: ReadSide | null; on: 'bid' | 'ask'; pinned: boolean }

const times = (x: number): string => Number.isFinite(x) ? `${x < 10 ? x.toFixed(1) : Math.round(x)}×` : '';
/** The row read, in the block: bids on the left and asks on the right of the distance, each side's words running outward from it. */
export function paintReadout(m: C, c: C, p: Palette, box: Rect, r: Readout): void {
  const lines = box.h >= 62 ? 4 : 3, h = box.h / lines, cw = Math.max(58, Math.ceil(Math.max(widthOf(c, BOLD, r.distance), widthOf(c, FONT.word, t('Total')))) + 14), cx = Math.round(box.x + box.w / 2), y = (i: number): number => Math.round(box.y + (i + 0.5) * h);
  const half = (box.w - cw) / 2;
  fill(m, r.on === 'bid' ? box.x : cx + cw / 2, box.y, half, box.h, r.on === 'bid' ? p.bid : p.ask, p.dark ? 0.14 : 0.09);
  say(c, r.distance, cx, y(0), BOLD, p.text, 'center'); say(c, unitName(), cx, y(1), FONT.word, p.muted, 'center');
  if (lines === 4) say(c, t('Total'), cx, y(2), FONT.word, p.muted, 'center');
  const last = lines - 1;
  if (r.pinned) { const s = 3.500, yy = y(last) + 0.5, xx = cx + 0.5; c.save(); c.strokeStyle = p.text; c.lineWidth = 1.5; c.lineCap = 'round'; c.beginPath(); c.moveTo(xx - s, yy - s); c.lineTo(xx + s, yy + s); c.moveTo(xx + s, yy - s); c.lineTo(xx - s, yy + s); c.stroke(); c.globalAlpha = 0.35; c.lineWidth = 1; c.beginPath(); c.arc(xx, yy, 8, 0, Math.PI * 2); c.stroke(); c.restore(); }
  const sides = [r.bid, r.ask], larger = (of: (s: ReadSide) => number | null): number => { const [b, a] = sides.map(s => s ? of(s) ?? 0 : 0) as [number, number]; const l = leading(b, a); return l ? l.lead : 0; };
  const bySize = larger(s => s.size), byTotal = larger(s => s.total);
  sides.forEach((s, i) => {
    const bid = i === 0, color = bid ? p.bid : p.ask, align = bid ? 'right' : 'left', dir = bid ? -1 : 1, x0 = cx + dir * cw / 2, edge = x0 + dir * (half - 4);
    if (!s) { say(c, '–', x0 + dir * 4, y(1), FONT.figure, p.muted, align); return; }
    /** Words one after another outward, those that no longer fit left out. */
    const run = (row: number, words: readonly { text: string; font: string; color: string; alpha?: number }[]): void => {
      let x = x0 + dir * 4;
      for (const w of words) { if (!w.text) continue; const ww = widthOf(c, w.font, w.text); if (Math.abs(x + dir * ww - x0) > half - 2) continue; say(c, w.text, x, y(row), w.font, w.color, align, w.alpha ?? 1); x += dir * (ww + 8); }
    };
    const lead = bySize === (bid ? 1 : -1), ratio = lead ? leading(s.size, (bid ? r.ask : r.bid)?.size ?? 0)?.text ?? '' : '', leadT = byTotal === (bid ? 1 : -1);
    run(0, [{ text: s.prices, font: BOLD, color: p.text }, { text: s.wall ? t('{value} the usual row', { value: times(s.wall) }) : '', font: FONT.figure, color: p.muted }]);
    run(1, [{ text: figure(s.size), font: SIZE, color: lead || !bySize ? color : p.text }, { text: ratio, font: FONT.strong, color }, { text: s.peak ?? '', font: FONT.figure, color: p.text, alpha: 0.85 }, { text: s.note ?? '', font: FONT.figure, color: p.muted }]);
    if (lines === 4 && s.total !== null) run(2, [{ text: figure(s.total), font: leadT ? FONT.strong : FONT.figure, color: leadT ? color : p.text }, { text: leadT ? leading(s.total, (bid ? r.ask : r.bid)?.total ?? 0)?.text ?? '' : '', font: FONT.strong, color }]);
    // The exchanges, the largest nearest the middle, as many as there is room for.
    let x = x0 + dir * 4; const mid = y(last);
    for (let k = 0; k < s.venues.length; k++) {
      const q = s.venues[k]!, text = figure(q.size), more = s.venues.length - k, w = 13 + 3 + widthOf(c, FONT.figure, text), rest = `+${more}`, need = more > 1 ? widthOf(c, FONT.figure, `+${more - 1}`) + 8 : 0;
      if (Math.abs(x + dir * (w + need) - x0) > half - 2) { say(c, rest, x, mid, FONT.figure, p.muted, align); break; }
      drawVenueMark(c, q.id, x + dir * 6.500, mid, 12); say(c, text, x + dir * 16, mid, FONT.figure, p.text, align);
      x += dir * (w + 9);
    }
  });
}

/** Anything else that is pointed at, in the block: its name, then its facts in columns. What is only said in passing (`wrap`) stands alone, over the whole width. */
export function paintFacts(m: C, c: C, p: Palette, box: Rect, lines: readonly InfoLine[]): void {
  fill(m, box.x, box.y, box.w, box.h, p.text, p.dark ? 0.06 : 0.04);
  const rowH = 17, x0 = box.x + 6, w = box.w - 12, tone = (l: InfoLine): string => l.color === 'above' || l.color === 'sell' ? p.ask : l.color === 'below' || l.color === 'buy' ? p.bid : l.color === 'muted' ? p.muted : p.text;
  const facts = lines.filter(l => !l.wrap), [title, ...rest] = facts, rows = Math.max(1, Math.floor((box.h - 2) / rowH)), top = box.y + (box.h - rows * rowH) / 2, y = (i: number): number => Math.round(top + (i + 0.5) * rowH);
  if (!title) return;
  if (title.mark) drawVenueMark(c, title.mark, x0 + 6, y(0), 12);
  say(c, title.text, x0 + (title.mark ? 17 : 0), y(0), FONT.name, tone(title));
  if (!rest.length) { const words = lines.filter(l => l.wrap).map(l => l.text).join(' '); if (words) wrapText(text => widthOf(c, FONT.word, text), words, w, rows - 1).forEach((line, i) => say(c, line, x0, y(1) + i * (rowH - 2), FONT.word, p.text, 'left', 0.9)); return; }
  const cols = w >= 300 && rest.length > rows - 1 ? 2 : 1, cw = (w - (cols - 1) * 16) / cols;
  rest.slice(0, cols * (rows - 1)).forEach((l, i) => {
    const col = Math.floor(i / (rows - 1)), yy = y(1 + i % (rows - 1)), x = x0 + col * (cw + 16);
    let lx = x; if (l.mark) { drawVenueMark(c, l.mark, x + 6, yy, 12); lx += 16; }
    if (l.label) { const vw = widthOf(c, FONT.strong, l.text); if (widthOf(c, FONT.word, l.label) + vw + (lx - x) + 8 <= cw) say(c, l.label, lx, yy, FONT.word, p.muted); say(c, l.text, x + cw, yy, FONT.strong, tone(l), 'right'); }
    else say(c, l.text, lx, yy, l.bold ? FONT.strong : FONT.figure, tone(l));
  });
}
