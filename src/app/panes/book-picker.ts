import { el } from '../dom.ts';
import { t } from '../i18n.ts';
import type { Palette } from '../theme.ts';
import { setTip } from '../tip.ts';
import { closePanel, togglePanel } from '../ui.ts';
import { loneMark } from '../ui/lone.ts';
import { drawVenueMark } from '../venue-marks.ts';
import { fill, type Rect } from './ladder-paint.ts';
import { VIEW_MARK, viewName, viewSays, type BookView } from './book-view.ts';
import { pixelRatio } from '../pixel-ratio.ts';

/**
 * One key from one view of the order book to the next (2026-12-28): it shows the view that is on, by a small picture and its name, and opens the views
 * there are, each as it would show the reader's own book now.
 */

/** What a miniature is drawn from: the book now, the nearest rows of each side first (sizes per even step), what each side holds by stretch, and the largest exchanges. */
export interface Miniature { bid: readonly number[]; ask: readonly number[]; walls: { bid: readonly number[]; ask: readonly number[] }; stretches: readonly { bid: number; ask: number }[]; venues: readonly { id: string; bid: number; ask: number }[] }
export const MINI = Object.freeze({ w: 108, h: 76 });

/** A view of the book in small: the same bars at the same places, without a word. */
export function paintMini(c: CanvasRenderingContext2D, p: Palette, view: BookView, d: Miniature, box: Rect): void {
  const { x, y, w, h } = box, pad = 7, x0 = x + pad, y0 = y + pad, iw = w - 2 * pad, ih = h - 2 * pad, most = (of: readonly number[]): number => Math.max(1e-9, ...of), quiet = 0.45;
  if (view === 'sides') {
    const n = Math.min(11, d.bid.length), rh = ih / n, gut = 9, lane = (iw - gut) / 2, top = most([...d.bid.slice(0, n), ...d.ask.slice(0, n)]), mid = x0 + iw / 2;
    for (let i = 0; i < n; i++) for (const ask of [false, true]) {
      const v = (ask ? d.ask : d.bid)[i] ?? 0, len = Math.max(1, v / top * lane), wall = (ask ? d.walls.ask : d.walls.bid).includes(i), yy = Math.round(y0 + i * rh);
      fill(c, ask ? mid + gut / 2 : mid - gut / 2 - len, yy, len, Math.max(1, Math.round(rh) - 1.5), ask ? p.ask : p.bid, wall ? 1 : quiet);
    }
    for (let i = 0; i < n; i++) fill(c, mid - 1.5, Math.round(y0 + i * rh + rh / 2) - 1, 3, 1, p.muted, 0.9);
  } else if (view === 'price') {
    const n = Math.min(7, d.bid.length), rows = 2 * n, rh = ih / rows, scale = 9, sums = Math.round(iw * 0.26), lane = iw - scale - sums, sx = x0 + lane, top = most([...d.bid.slice(0, n), ...d.ask.slice(0, n)]);
    const run = (of: readonly number[]): number[] => { let s = 0; return of.slice(0, n).map(v => (s += v)); }, cum = { bid: run(d.bid), ask: run(d.ask) }, far = most([...cum.bid, ...cum.ask]);
    fill(c, sx, y0, scale, ih, p.text, 0.1);
    for (let i = 0; i < n; i++) for (const ask of [false, true]) {
      const v = (ask ? d.ask : d.bid)[i] ?? 0, len = Math.max(1, v / top * lane), yy = Math.round(y0 + (ask ? n - 1 - i : n + i) * rh), wall = (ask ? d.walls.ask : d.walls.bid).includes(i), color = ask ? p.ask : p.bid;
      fill(c, sx - len, yy, len, Math.max(1, Math.round(rh) - 1), color, wall ? 1 : quiet); fill(c, sx + scale, yy, (ask ? cum.ask : cum.bid)[i]! / far * sums, Math.ceil(rh), color, 0.3);
    }
    fill(c, sx - 1, Math.round(y0 + n * rh) - 2, scale + 2, 4, p.text, 0.95);
  } else if (view === 'summary') {
    const n = Math.min(4, d.stretches.length), rh = ih * 0.7 / n;
    d.stretches.slice(0, n).forEach((s, i) => { const all = s.bid + s.ask, cut = all > 0 ? Math.round(iw * s.bid / all) : iw / 2, yy = Math.round(y0 + i * rh), bh = Math.round(rh) - 4; fill(c, x0, yy, cut - 0.5, bh, p.bid, s.bid >= s.ask ? 0.95 : quiet); fill(c, x0 + cut + 0.5, yy, iw - cut - 0.5, bh, p.ask, s.ask >= s.bid ? 0.95 : quiet); });
    fill(c, x0 + iw / 2 - 0.5, y0 - 1, 1, n * rh, p.panel, 0.8);
    const half = (iw - 5) / 2; for (let k = 0; k < 2; k++) for (const ask of [false, true]) fill(c, ask ? x0 + half + 5 : x0, Math.round(y0 + n * rh + 2 + k * 7), half * (k ? 0.6 : 0.95), 4, ask ? p.ask : p.bid, 0.7);
  } else {
    const list = d.venues.slice(0, 5), n = Math.max(1, list.length), cw = iw / n, rows = 9, head = 13, rh = (ih - head) / rows, half = Math.floor(rows / 2), top = most(list.flatMap(q => [q.bid, q.ask]));
    list.forEach((q, k) => {
      drawVenueMark(c, q.id, Math.round(x0 + (k + 0.5) * cw), y0 + 5, 10);
      for (let r = 0; r < rows; r++) { if (r === half) continue; const ask = r < half, i = ask ? half - 1 - r : r - half - 1, v = (ask ? q.ask : q.bid) / top * (0.35 + 0.65 * ((ask ? d.ask : d.bid)[i] ?? 0) / most(ask ? d.ask.slice(0, half) : d.bid.slice(0, half))); fill(c, x0 + k * cw + 1, Math.round(y0 + head + r * rh), cw - 2, Math.max(1, Math.round(rh) - 1), ask ? p.ask : p.bid, Math.min(1, 0.12 + 0.88 * Math.sqrt(v))); }
    });
    fill(c, x0, Math.round(y0 + head + (half + 0.5) * rh), iw, 1, p.text, 0.9);
  }
}

const markOf = (view: BookView): string => loneMark(VIEW_MARK[view], 18, 2);

/** The key, and the views it opens. */
export class ViewPicker {
  readonly key: HTMLButtonElement;
  readonly #mark = el('i', { ariaHidden: 'true', class: 'book-view-mark' });
  readonly #name = el('span');
  constructor(private readonly o: { now(): BookView; offered(): readonly BookView[]; miniature(): Miniature | null; palette(): Palette; choose(view: BookView): void }) {
    this.key = el('button', { type: 'button', class: 'book-view-key', ariaHasPopup: 'dialog' }, this.#mark, this.#name, el('i', { ariaHidden: 'true', class: 'book-view-arrow' }));
    this.key.onclick = () => this.open();
    setTip(this.key, t('How the order book is shown. Press to see the other views.'));
    this.sync();
  }
  /** Its picture and its name follow the view that is on. */
  sync(): void { const view = this.o.now(), name = viewName(view); if (this.#name.textContent === name) return; this.#name.textContent = name; this.key.ariaLabel = `${t('View')}: ${name}`; this.#mark.style.setProperty('--lone', markOf(view)); }

  open(): void {
    togglePanel(this.key, { title: t('Order book view'), width: 340, align: 'left' }, (_tools, body) => {
      const now = this.o.now(), d = this.o.miniature(), p = this.o.palette(), ratio = Math.min(3, Math.max(1, pixelRatio()));
      const list = el('div', { class: 'book-views', role: 'radiogroup', ariaLabel: t('Order book view') });
      for (const view of this.o.offered()) {
        const canvas = el('canvas', { width: Math.round(MINI.w * ratio), height: Math.round(MINI.h * ratio) }), c = canvas.getContext('2d');
        canvas.style.width = `${MINI.w}px`; canvas.style.height = `${MINI.h}px`; canvas.setAttribute('aria-hidden', 'true');
        if (c && d) { c.scale(ratio, ratio); paintMini(c, p, view, d, { x: 0, y: 0, w: MINI.w, h: MINI.h }); }
        const tile = el('button', { type: 'button', class: `book-view-tile${view === now ? ' on' : ''}`, role: 'radio', onclick: () => { closePanel(); if (view !== now) this.o.choose(view); this.key.focus({ preventScroll: true }); } },
          canvas, el('span', { class: 'book-view-words' }, el('b', { textContent: viewName(view) }), el('span', { textContent: viewSays(view) })));
        tile.ariaChecked = String(view === now); list.append(tile);
      }
      list.onkeydown = e => {
        const by = e.key === 'ArrowDown' || e.key === 'ArrowRight' ? 1 : e.key === 'ArrowUp' || e.key === 'ArrowLeft' ? -1 : 0, tiles = [...list.children] as HTMLElement[], at = tiles.indexOf(document.activeElement as HTMLElement);
        if (!by) return; e.preventDefault(); e.stopPropagation(); tiles[(at + by + tiles.length) % tiles.length]!.focus();
      };
      body.append(list);
      // The keyboard starts on the view that is on.
      if (document.activeElement === this.key) (list.children[this.o.offered().indexOf(now)] as HTMLElement | undefined)?.focus({ preventScroll: true });
    });
  }
}
