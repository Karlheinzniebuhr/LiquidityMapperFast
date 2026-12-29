import { textOn } from '../theme.ts';
import { price as fmtPrice } from '../format.ts';
import { figure, unitName } from '../units.ts';
import { t } from '../i18n.ts';
import { FONT, fill, say, widthOf, type Rect } from './ladder-paint.ts';
import { DEFAULT_REACH, STRETCHES, type Stretch } from './book-steps.ts';
import { stretches } from './book-data.ts';
import { paintSplit, shareText, verdictOf } from './book-head.ts';
import type { BookSides, FaceEnv, SideRow } from './book-sides.ts';

/** The Summary's stretches: the ones every view compares, and one more out to where Both sides ends. */
export const SUMMARY_STRETCHES: readonly number[] = [...STRETCHES, DEFAULT_REACH / 100];
/** How many of the largest walls a side it names: one more where the book is high. */
const WALLS = 3, HIGH = 540;
/** What it takes at rest, in px: a stretch's words, its bar and the room under it; the walls' heading, and a wall. */
const SIZE = { words: 20, bar: 26, gap: 14, head: 26, wall: 28 } as const, SCALE = { least: 0.62, most: 1.6 } as const;
const MONO = FONT.figure.slice(5), SANS = FONT.word.slice(5);

/** Something of the Summary that opens the full view where it stands: a price on a side. */
export interface Target { box: Rect; price: number; ask: boolean }

/**
 * Summary (2026-12-28): the order book in ten figures. Four stretches, each a bar parted between the sides with both totals in it and the side that leads
 * named with what it has more, and the largest walls of each side. A press on any of them opens Both sides with that row read.
 */
export class BookSummary {
  #targets: Target[] = [];
  #on = -1;
  get targets(): readonly Target[] { return this.#targets; }

  draw(env: FaceEnv, sides: BookSides): void {
    const { ctx: c, mat: m, p, w, h, top } = env, list = stretches(env, SUMMARY_STRETCHES), laid = sides.layOut(env), was = this.#on;
    this.#targets = [];
    // Side by side where the book is wide and low (a phone held sideways), the walls under the stretches otherwise.
    const beside = h - top < 380 && w >= 360, many = WALLS + (h - top >= HIGH ? 1 : 0), need = list.length * (SIZE.words + SIZE.bar + SIZE.gap) + (beside ? 0 : SIZE.head + many * SIZE.wall), k = Math.max(SCALE.least, Math.min(SCALE.most, (h - top - 16) / need));
    const px = (v: number): number => Math.round(v * k), pad = 12, sw = beside ? Math.round((w - 3 * pad) / 2) : w - 2 * pad, type = (size: number, weight: number, face = MONO): string => `${weight} ${Math.max(10, Math.min(size + 4, Math.round(size * (k > 1 ? 1 + (k - 1) * 0.5 : k))))}px ${face}`;
    const name = type(12, 500), lead = type(15, 700, SANS), more = type(12, 500), sum = type(14, 700);
    const spanOf = (s: Stretch): string => s.from > 0 ? `${shareText(s.from).slice(0, -1)}–${shareText(s.to)}` : `0–${shareText(s.to)}`;
    // All four in the same words: who leads by how much, or only by how much (its colour says who) where one of them would meet its distance.
    const brief = list.some(s => widthOf(c, name, spanOf(s)) + 10 + widthOf(c, lead, verdictOf(s.bid, s.ask, p).text) > sw);
    let y = top + 8;
    list.forEach((s: Stretch, i) => {
      const box = { x: pad, y, w: sw, h: px(SIZE.words + SIZE.bar) }, v = verdictOf(s.bid, s.ask, p), mid = y + px(SIZE.words) / 2 - 1, by = y + px(SIZE.words), bh = px(SIZE.bar), all = s.bid + s.ask;
      if (this.#on === i) fill(m, box.x - 6, box.y - 3, box.w + 12, box.h + 8, p.text, 0.07);
      const span = spanOf(s), leads = brief ? v.short : v.text;
      say(c, span, box.x, mid, name, p.muted);
      say(c, leads, box.x + sw, mid, lead, v.color, 'right');
      const extra = v.lead ? `+${figure(Math.abs(s.bid - s.ask))} ${unitName()}` : '', lw = widthOf(c, lead, leads) + 10;
      if (extra && widthOf(c, more, extra) + lw + widthOf(c, name, '0.25–0.5%') + 10 <= sw) say(c, extra, box.x + sw - lw, mid, more, v.color, 'right', 0.9);
      paintSplit(m, c, p, box.x, by, sw, bh, s.bid, s.ask);
      if (all > 0) for (const ask of [false, true]) { const full = v.lead === 0 || (v.lead < 0) === ask; say(c, figure(ask ? s.ask : s.bid), ask ? box.x + sw - 8 : box.x + 8, by + bh / 2, sum, full ? textOn(ask ? p.ask : p.bid, 0.9, p) : p.text, ask ? 'right' : 'left'); }
      const ask = v.lead < 0; this.#targets.push({ box, ask, price: env.mark * (1 + (ask ? 1 : -1) * s.to * 0.985) });
      y += px(SIZE.words + SIZE.bar + SIZE.gap);
    });
    const x0 = beside ? pad * 2 + sw : pad, full = beside ? w - x0 - pad : sw; if (beside) y = top + 8;
    say(c, t('Largest walls'), x0, y + px(SIZE.head) / 2 - 2, type(12, 600, SANS), p.text);
    y += px(SIZE.head);
    const walls = [laid.bid, laid.ask].map(rows => rows.map(r => r.wall).filter((x): x is NonNullable<SideRow['wall']> => x !== null).sort((a, b) => b.size - a.size).slice(0, many)), largest = Math.max(1, ...walls.flat().map(x => x.size));
    // One size of words for all of them: smaller, and without the sign between size and price, where the book is narrow.
    const cw = beside ? full : Math.round((full - 10) / 2), priceOf = (x: { price: number }): string => fmtPrice(x.price, laid.steps.base), small = [`700 11px ${MONO}`, `500 10px ${MONO}`] as const;
    const forms = [[type(13, 700), more, '@ '], [...small, '@ '], [...small, '']] as const, [bold, plain, sign] = forms.find(([b, q, at]) => walls.flat().every(x => widthOf(c, b, figure(x.size)) + 5 + widthOf(c, q, at + priceOf(x)) + 11 <= cw)) ?? forms[2];
    walls.forEach((of, i) => {
      const ask = i === 1, x = beside ? x0 : ask ? x0 + full - cw : x0, color = ask ? p.ask : p.bid; let yy = beside && ask ? y + (many * px(SIZE.wall)) + 6 : y;
      if (!of.length) say(c, ask ? t('No walls on the ask side') : t('No walls on the bid side'), x, yy + px(SIZE.wall) / 2, FONT.word, p.muted);
      for (const wall of of) {
        const box = { x, y: yy, w: cw, h: px(SIZE.wall) - 3 }, my = Math.round(yy + box.h / 2), n = this.#targets.length;
        fill(m, x, yy, cw, box.h, color, this.#on === n ? 0.22 : 0.09); fill(m, x, yy, Math.max(3, Math.round(cw * wall.size / largest)), box.h, color, this.#on === n ? 0.5 : 0.36);
        const size = figure(wall.size), at = sign + priceOf(wall), far = `${ask ? '+' : '−'}${(Math.abs(wall.price / env.mark - 1) * 100).toFixed(Math.abs(wall.price / env.mark - 1) < 0.01 ? 2 : 1)}%`;
        say(c, size, x + 7, my, bold, p.text); const ax = x + 7 + widthOf(c, bold, size) + 5;
        say(c, at, ax, my, plain, p.text); if (ax + widthOf(c, plain, at) + widthOf(c, FONT.figure, far) + 12 <= x + cw) say(c, far, x + cw - 6, my, FONT.figure, p.text, 'right', 0.8);
        this.#targets.push({ box, price: wall.price, ask }); yy += px(SIZE.wall);
      }
    });
    if (was >= this.#targets.length) this.#on = -1;
  }

  /** What stands at a point. */
  at(x: number, y: number): Target | null { return this.#targets.find(q => x >= q.box.x && x < q.box.x + q.box.w && y >= q.box.y && y < q.box.y + q.box.h) ?? null; }
  /** The pointer over it (null: gone). True where it is to be drawn again. */
  point(at: { x: number; y: number } | null): boolean { const hit = at ? this.at(at.x, at.y) : null, on = hit ? this.#targets.indexOf(hit) : -1; if (on === this.#on) return false; this.#on = on; return true; }
  /** The keyboard: the next of them, or the one before; and the one it stands on. */
  move(by: number): void { const n = this.#targets.length; if (n) this.#on = this.#on < 0 ? 0 : (this.#on + by + n) % n; }
  get chosen(): Target | null { return this.#targets[this.#on] ?? null; }
}
