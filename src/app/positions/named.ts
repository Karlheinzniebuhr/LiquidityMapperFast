/**
 * One position that another part of the page names, shown on the chart (Karl, 2026-12-29): the trader's behind a step of the levels' curves (its circle
 * pointed at, or clicked), or the one an order of the Tape opened, changed or closed (its row clicked). The three marks keep their meaning: the position's
 * own circle is where it began, a small triangle is an order at its own moment and price, the step's circle is where the position would be taken off.
 *
 * - **A step.** After a moment's rest the position's circle is ringed and its line runs from its entry to now, as when the circle itself is pointed at; from
 *   there it goes on, fainter, to the price of the step and level to the step's circle. So one line reads: opened here, stands here, waits there. The
 *   level part runs right of now alone: through the candles before, it would say that the order had stood there then, which nobody knows.
 * - **An order.** The triangle, and a short upright from the position's entry to it where the two are apart.
 * - Its circle out of the view: the line comes in from the edge, and a plate there says when and where it was opened; held, a click on it goes there.
 *   Nothing steps back then, since there is no circle among the others to find.
 *
 * Fable, Astra and Neon each designed it, then argued (2026-12-29): one line and not a dashed one more, the map's zoom left alone, no words about what is not known.
 * Pure but for the painting (tests/app-named-position.test.mts).
 */
import { clock, price as priceText, usd as usdText } from '../format.ts';
import { t } from '../i18n.ts';
import type { InfoLine } from '../infobox.ts';
import type { LiqGroup } from '../liq-url.ts';
import type { LevelsKind } from '../liq-levels.ts';
import type { Palette } from '../theme.ts';
import { amount, inCoins } from '../units.ts';
import type { Life } from './format.ts';
import { shortAddress } from './trader/model.ts';

/** A step's circle pointed at or clicked: what names its trader (step-wallets.ts `StepAsked`), the price of their largest order there, the dollars of it still waiting, and where the circle stands on the plot (`x` beyond its right end) and its colour. */
export interface StepPoint { key: string; kind: LevelsKind; group: LiqGroup; k: number; closes: 'long' | 'short'; usd: number; price: number; waiting: number; x: number; y: number; ink: string }
/** An order of the Tape, clicked: its row's id, and the order as the files tell it. */
export interface OrderPoint { id: number; t: number; buy: boolean; usd: number; price: number }

/** The rest on a circle before the chart answers, so that a pointer on its way past lights nothing; one gone to from another answers at once for this long. */
export const NAMED_REST_MS = 150, NAMED_WARM_MS = 1_500;
/** The step a pointer rests on: `lit` once it has rested. */
export class StepRest {
  #key = ''; #since = 0; #left = -Infinity;
  /** The pointer is on `key` ('' for none) at `now`: how long until it counts, 0 when it does, null on none. */
  on(key: string, now: number): number | null {
    if (key !== this.#key) {
      if (this.#key && now - this.#since >= 0) this.#left = now;
      this.#key = key; this.#since = now - this.#left < NAMED_WARM_MS ? now - NAMED_REST_MS : now;
    }
    return key ? Math.max(0, NAMED_REST_MS - (now - this.#since)) : null;
  }
}

/** A position's average entry at a moment. */
export function entryAt(life: Pick<Life, 'first' | 'steps'>, at: number): number {
  let entry = life.first;
  for (const s of life.steps) { if (s.t > at) break; entry = s.entry; }
  return entry;
}
/** What the part of a position that waits at a step makes there, in dollars, and as a share of its average entry. */
export function madeAt(o: { long: boolean; entry: number; coins: number }, step: { price: number; waiting: number }): { usd: number; share: number } {
  const part = Math.min(o.coins, step.waiting / step.price), way = o.long ? 1 : -1;
  return { usd: way * (step.price - o.entry) * part, share: way * (step.price / o.entry - 1) };
}

const sign = (v: number): string => v < 0 ? '−' : '+';
/**
 * What a step's card says of its trader's position, under what it says of the step: which it is, since when, what it makes at the step, and whose. `opened` null: when is
 * not known; `position` null: nor is its size, and the trader stands alone.
 */
export function stepLines(o: { long: boolean; position: { entry: number; coins: number } | null; opened: { t: number; price: number } | null; address: string }, step: { price: number; waiting: number }): InfoLine[] {
  const { position: p } = o, whose: InfoLine = { label: t('Trader'), text: `${shortAddress(o.address)} ›`, ...(p ? {} : { rule: true }) };
  if (!p) return [whose];
  const made = madeAt({ long: o.long, ...p }, step), share = Math.abs(made.share) * 100;
  return [
    { label: t('Their position'), text: `${o.long ? '▲' : '▼'} ${o.long ? t('Long') : t('Short')} · ${amount(inCoins() ? p.coins : p.coins * p.entry)}`, bold: true, color: o.long ? 'buy' : 'sell', rule: true },
    ...(o.opened ? [{ label: t('Opened'), text: t('{when} · at {price}', { when: clock(o.opened.t, true), price: priceText(o.opened.price, 1) }) }] : []),
    { label: made.usd < 0 ? t('Loses here') : t('Makes here'), text: t('{made} ({move} from {entry})', { made: `${made.usd < 0 ? '' : '+'}$${usdText(Math.abs(made.usd))}`, move: `${sign(made.share)}${share.toFixed(share < 1 ? 2 : 1)}%`, entry: priceText(p.entry, 1) }) },
    whose,
  ];
}

/** Where the line goes on from the price now to a step's circle: up or down at now (null where now is out of the view), then level to the circle, whose own rim it stops at. A step above or below the view: to the plot's edge, and no level part. */
export function wayToStep(o: { now: { x: number; y: number | null }; step: { x: number; y: number }; pw: number; ph: number }): { up: { x: number; y0: number; y1: number } | null; level: { x0: number; x1: number; y: number } } {
  const { now, step, pw, ph } = o, here = now.x >= 0 && now.x <= pw, x = here ? now.x : pw;
  const inView = (y: number): number => Math.max(0, Math.min(ph, y)), from = now.y === null ? null : inView(now.y), to = inView(step.y);
  return { up: here && from !== null && Math.abs(from - to) > 1 ? { x, y0: from, y1: to } : null, level: { x0: x, x1: to === step.y ? Math.max(x, step.x - 6) : x, y: to } };
}

/** Which way a point out of a plot lies: its place at the plot's edge, `inset` from it, and the way to it (-1, 0, 1 across and down); null for one inside. */
export function edgeOf(p: { x: number; y: number }, pw: number, ph: number, inset = 14): { x: number; y: number; dx: number; dy: number } | null {
  const dx = p.x < 0 ? -1 : p.x > pw ? 1 : 0, dy = p.y < 0 ? -1 : p.y > ph ? 1 : 0;
  return dx || dy ? { x: Math.max(inset, Math.min(pw - inset, p.x)), y: Math.max(inset, Math.min(ph - inset, p.y)), dx, dy } : null;
}

export interface Plate { x: number; y: number; w: number; h: number }
/** The plate at the plot's edge towards a circle out of the view: an arrow that way, and when and where the position was opened. Returns where it stands. */
export function paintEdgePlate(ctx: CanvasRenderingContext2D, at: { x: number; y: number; dx: number; dy: number }, life: Pick<Life, 't' | 'first'>, ink: string, p: Palette, pw: number, ph: number): Plate {
  const words = `${t('Opened')} ${t('{when} · at {price}', { when: clock(life.t, true), price: priceText(life.first, 1) })}`;
  ctx.save(); ctx.setLineDash([]); ctx.globalAlpha = 1;
  ctx.font = '600 11px ui-sans-serif, system-ui, sans-serif'; ctx.textBaseline = 'middle'; ctx.textAlign = 'left';
  const w = ctx.measureText(words).width + 30, h = 22, right = at.dx > 0;
  const x = Math.round(Math.max(4, Math.min(pw - w - 4, right ? pw - w - 4 : at.dx < 0 ? 4 : at.x - w / 2))), y = Math.round(Math.max(4, Math.min(ph - h - 4, at.y - h / 2)));
  ctx.beginPath(); ctx.roundRect(x + 0.5, y + 0.5, w - 1, h - 1, 5); ctx.fillStyle = p.panel; ctx.fill(); ctx.strokeStyle = ink; ctx.lineWidth = 1; ctx.stroke();
  // The arrow on the side it points to.
  const ax = right ? x + w - 12 : x + 12, ay = y + h / 2, turn = Math.atan2(at.dy, at.dx);
  ctx.save(); ctx.translate(ax, ay); ctx.rotate(turn); ctx.beginPath(); ctx.moveTo(5, 0); ctx.lineTo(-3.5, -4.5); ctx.lineTo(-3.5, 4.5); ctx.closePath(); ctx.fillStyle = ink; ctx.fill(); ctx.restore();
  ctx.fillStyle = p.text; ctx.fillText(words, right ? x + 9 : x + 22, y + h / 2 + 0.5);
  ctx.restore();
  return { x, y, w, h };
}

/** The line on from now to a step (`wayToStep`), `k` of the way (0 to 1): the upright in the position's colour, faint, the level part in the step's. */
export function paintWay(ctx: CanvasRenderingContext2D, way: ReturnType<typeof wayToStep>, k: number, ink: string, stepInk: string, ground: string): void {
  if (!(k > 0)) return;
  const { up, level } = way, tall = up ? Math.abs(up.y1 - up.y0) : 0, long = level.x1 - level.x0, gone = (tall + long) * Math.min(1, k);
  const line = (x0: number, y0: number, x1: number, y1: number, color: string, alpha: number, width: number): void => {
    ctx.strokeStyle = ground; ctx.lineWidth = width + 2; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
    ctx.strokeStyle = color; ctx.lineWidth = width; ctx.globalAlpha = alpha; ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke();
  };
  ctx.save(); ctx.setLineDash([]); ctx.lineCap = 'butt';
  if (up) line(up.x, up.y0, up.x, up.y0 + (up.y1 - up.y0) * (tall > 0 ? Math.min(1, gone / tall) : 1), ink, 0.55, 2);
  if (gone > tall && long > 0) { const y = Math.round(level.y) + 0.5; line(level.x0, y, level.x0 + Math.min(long, gone - tall), y, stepInk, 0.9, 1); }
  ctx.restore();
}

/** How long the circle that draws the eye to an order just clicked opens. */
export const PING_MS = 700;
/** A ring that spreads once from a position's circle: the answer to a click that leads to it. `k` from 0 to 1. */
export function paintPing(ctx: CanvasRenderingContext2D, at: { x: number; y: number; r: number; ink: string }, k: number, pw: number, ph: number): void {
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip(); ctx.setLineDash([]); ctx.strokeStyle = at.ink; ctx.globalAlpha = 1 - k; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.arc(at.x, at.y, at.r + 4 + 30 * k, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
}
/** An order at its own moment and price: a triangle, up for a buy and down for a sell, whose tip is the place; `ping` (0 to 1): a circle opening round it. `from`: the height of its position's entry there, joined to it where they are apart. */
export function paintOrderMark(ctx: CanvasRenderingContext2D, x: number, y: number, buy: boolean, color: string, p: Palette, ping: number, from: number | null = null): void {
  const way = buy ? 1 : -1, tip = y + way * 2, foot = tip + way * 12;
  ctx.save(); ctx.setLineDash([]); ctx.lineJoin = 'round';
  if (from !== null && Math.abs(from - y) > 10) { ctx.strokeStyle = color; ctx.globalAlpha = 0.6; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(x, from); ctx.lineTo(x, y); ctx.stroke(); }
  if (ping < 1) { ctx.strokeStyle = color; ctx.globalAlpha = 1 - ping; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y, 6 + 24 * ping, 0, Math.PI * 2); ctx.stroke(); }
  ctx.globalAlpha = 1; ctx.beginPath(); ctx.moveTo(x, tip); ctx.lineTo(x - 7.5, foot); ctx.lineTo(x + 7.5, foot); ctx.closePath();
  ctx.strokeStyle = p.bg; ctx.lineWidth = 4; ctx.stroke(); ctx.strokeStyle = p.text; ctx.lineWidth = 1.5; ctx.stroke(); ctx.fillStyle = color; ctx.fill();
  ctx.restore();
}
