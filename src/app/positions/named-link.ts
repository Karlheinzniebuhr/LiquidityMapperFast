/**
 * What names one position on the chart (named.ts draws it): a circle on the levels' curves, whose step one trader makes, and an order of the Tape's two
 * columns by PnL. Pointing at a circle shows it, a click holds it with its trader's card; a click on an order holds the order and the position it opened,
 * changed or closed. One thing is held at a time, the newest: the card closed lets go of the circle, a card opened lets go of the order. Karl, 2026-12-29.
 */
import { clockSeconds } from '../format.ts';
import type { InfoLine } from '../infobox.ts';
import { t } from '../i18n.ts';
import type { StepWalletsSource } from '../step-wallets.ts';
import { ordersOfRow, type PairRow } from '../trades/pairs.ts';
import { dayText, type Life } from './format.ts';
import { didText } from './life-words.ts';
import type { LiveOrder, LiveOrders } from './live-orders.ts';
import { StepRest, stepLines, type OrderPoint, type StepPoint } from './named.ts';
import type { OpenOf, OpenTraders } from './open-traders.ts';
import { lifeKey, liveKey } from './trader/model.ts';
import type { Clicked, TraderRings } from './trader/card.ts';

/** What is shown: the position (null: only the order is known), the step it waits at or the order, and a key that says when it is another. */
export interface Named { key: string; life: Life | null; step: StepPoint | null; order: OrderPoint | null; held: boolean }
/** An order held, for the line under its column (panes/trades-traders.ts). */
export interface HeldOrder { id: number; column: 0 | 1; words: string; buy: boolean; usd: number; coins: number }

export interface NamedDeps {
  wallets: Pick<StepWalletsSource, 'who' | 'known' | 'stands' | 'placeOf'>; opens: Pick<OpenTraders, 'of' | 'facts' | 'dig'>;
  /** The orders told apart, and a position of theirs as its circle stands; `on`: the circles are drawn, so the orders are being read. */
  live: Pick<LiveOrders, 'labelOf' | 'floor'> | null; lifeOf: (position: number) => Life | null; on: () => boolean;
  /** Whether positions can be named at all: BTC, live, a pass in force. */
  allowed: () => boolean;
  card: { readonly open: boolean; readonly selected: string | null; show(c: Clicked): void; showWallet(address: string): void; close(): void };
  /** Bring an order into view, and the circle of its position with it. */
  bringIn: (at: { t: number; p: number }, from: { t: number; p: number } | null) => void;
  /** An order is held from now on: a bar held in another pane is let go. */
  holding: () => void;
  /** What is shown changed: the map draws again, and the Tape's columns. */
  changed: () => void;
  clock: () => number;
}

const pairSide = (r: Pick<PairRow, 'buy'>): 'buy' | 'sell' => r.buy ? 'buy' : 'sell';

export class NamedLink {
  readonly #rest = new StepRest();
  #timer: ReturnType<typeof setTimeout> | null = null;
  /** The circle pointed at, and whether the pointer has rested on it. */
  #point: StepPoint | null = null; #rested = '';
  #step: { point: StepPoint; who: string; card: string | null } | null = null;
  #order: { row: PairRow; column: 0 | 1 } | null = null;
  /** What is known of each row, until more orders are told apart. */
  #told = new WeakMap<PairRow, { seq: number; count: number; found: { order: LiveOrder; at: OrderPoint } | null }>();
  #seq = 0;
  constructor(readonly d: NamedDeps) {}

  // ---- a step's circle --------------------------------------------------------------------------------------------------------------

  /** The circle pointed at, said once a drawing of the map; null: none. */
  point(s: StepPoint | null): void {
    const allowed = s !== null && this.d.allowed(), left = this.#rest.on(allowed ? s.key : '', this.d.clock());
    this.#point = allowed ? s : null;
    if (this.#timer !== null) { clearTimeout(this.#timer); this.#timer = null; }
    const rested = left === 0 && this.#point ? this.#point.key : '';
    if (rested !== this.#rested) { this.#rested = rested; this.d.changed(); }
    if (left !== null && left > 0) this.#timer = setTimeout(() => { this.#timer = null; this.d.changed(); }, left + 5);
  }
  /** Whose step it is, and their open position. The one held stays its trader's: its dollars move with the price, and a newer file may no longer tell it by them. */
  #openOf(s: StepPoint): { who: string; open: OpenOf | 'soon' | null } | null {
    const who = this.#step?.point.key === s.key ? this.#step.who : this.d.wallets.who(s);
    return typeof who !== 'string' || who === 'soon' ? null : { who, open: this.d.opens.of(who, s.closes === 'long', this.d.wallets.placeOf(who)) };
  }
  /** What a circle's card says of the position beside the step, once the pointer has rested on it; none where the trader is not known: the card is then as it always was. Null for the circle held: its trader's card stands there and says it all. */
  card(s: StepPoint): InfoLine[] | null {
    if (this.d.allowed() && this.#step?.point.key === s.key && this.d.card.open) return null;
    if (!this.d.allowed() || (this.#rested !== s.key && this.#step?.point.key !== s.key)) return [];
    const got = this.#openOf(s), long = s.closes === 'long';
    if (!got || got.open === 'soon') return [];
    const { who, open } = got, step = { price: s.price, waiting: s.waiting };
    if (open) return stepLines({ long, position: { entry: open.life.entry, coins: open.life.coins }, opened: { t: open.life.t, price: open.life.first }, address: who }, step);
    const facts = this.d.opens.facts(who, long);
    return facts === 'soon' ? [] : stepLines({ long, position: facts, opened: null, address: who }, step);
  }
  /** Whether a click on a circle leads to its trader, by what is held already: a pointer on its way past asks for nothing. */
  leads(s: StepPoint): boolean { return this.d.allowed() && (this.#step?.point.key === s.key || this.d.wallets.known(s) !== null); }
  /** A click on a circle: its trader's card, and the picture held while that is open; a second one lets go. False where the trader is not known. */
  click(s: StepPoint, box: Clicked['box']): boolean {
    const got = this.d.allowed() ? this.#openOf(s) : null;
    if (!got) return false;
    if (this.#step?.point.key === s.key) { this.release(); return true; }
    const { who, open } = got, { card } = this.d;
    let key: string | null = null;
    if (open && open !== 'soon') {
      key = open.live ? liveKey(open.live.id) : lifeKey(open.key!);
      // The card of that very position is open already (its circle on the chart was clicked): it stays.
      if (!(card.open && card.selected === key)) card.show({ key: open.key ?? { day: dayText(open.life.t), id: 0 }, life: open.life, group: open.group, box, ...(open.live ? { live: open.live } : {}) });
    } else card.showWallet(who);
    this.#order = null; this.#step = { point: s, who, card: key };
    if (key === null) this.d.opens.dig(who, s.closes === 'long', this.d.wallets.placeOf(who), () => this.#step?.who === who && this.d.allowed());
    this.d.changed();
    return true;
  }
  /** What the trader card rings on the map changed; null: it closed, and lets go of its circle. One opened, or moved to another position, takes the place of what was held. */
  cardSaid(r: TraderRings | null): void {
    const step = this.#step, other = !!step && r !== null && (r.address ? r.address !== step.who : false) || (!!step?.card && !!r?.selected && r.selected !== step.card);
    if ((step && (r === null || other)) || (this.#order && r !== null)) { this.#step = null; this.#order = r === null ? this.#order : null; this.d.changed(); }
  }

  // ---- an order of the Tape -----------------------------------------------------------------------------------------------------------

  /** More orders are told apart: what the rows lead to is looked up again. */
  heard(): void { this.#seq++; this.#told = new WeakMap(); if (this.#order) this.d.changed(); }
  /** The one position the orders of a row changed, by the largest of them it knows; null where none is known, or they lead to several. */
  #found(row: PairRow): { order: LiveOrder; at: OrderPoint } | null {
    if (!this.d.live || !this.d.on()) return null;
    const known = this.#told.get(row);
    if (known && known.seq === this.#seq && known.count === row.count) return known.found;
    // A row of more orders than are kept one by one may hold another position's: it leads to none.
    const orders = ordersOfRow(row);
    let found: { order: LiveOrder; at: OrderPoint } | null = null, several = row.count > orders.length;
    for (const o of orders) {
      const order = this.d.live.labelOf({ t: o.t, side: pairSide(row), usd: o.usd, price: o.price });
      if (!order || order.did === 'several' || !order.position) continue;
      if (found && found.order.position !== order.position) several = true;
      if (!found || o.usd > found.at.usd) found = { order, at: { id: row.id, t: o.t, buy: row.buy, usd: o.usd, price: o.price } };
    }
    if (several || (found && !this.d.lifeOf(found.order.position))) found = null;
    this.#told.set(row, { seq: this.#seq, count: row.count, found });
    return found;
  }
  /** Whether the rows have a place for the mark of a position. */
  get marks(): boolean { return this.d.live !== null && this.d.allowed() && this.d.on(); }
  /** Whose circle a row leads to: a long's or a short's, null for none. */
  mark(row: PairRow): 'long' | 'short' | null { const found = this.#found(row); return found ? found.order.long ? 'long' : 'short' : null; }
  /** What the box of a row adds: what its order did, and where a click leads. */
  lines(row: PairRow): { did: string; go: string; hint: string } {
    const found = this.#found(row), live = this.d.live, off = !!live && this.d.allowed() && !this.d.on() && row.usd >= (Number.isFinite(live.floor) ? live.floor : 25_000);
    return { did: found ? didText(found.order) : '', go: found ? t('Click to show the position on the chart') : t('Click to show it on the map'), hint: off ? t('Switch on PnL positions and a click shows the position too.') : '' };
  }
  /** A click on a row: its order held and brought into view, with its position's circle where that is known; the same row again lets go. */
  hold(row: PairRow, column: 0 | 1): void {
    if (this.#order?.row.id === row.id) { this.release(); return; }
    this.#step = null;
    this.#order = { row, column };
    this.d.holding();
    if (this.d.card.open) this.d.card.close();
    this.back(); this.d.changed();
  }
  /** To the order held. */
  back(): void {
    const held = this.#order;
    if (!held) return;
    const found = this.#found(held.row), life = found ? this.d.lifeOf(found.order.position) : null, at = this.#at(held.row);
    this.d.bringIn({ t: at.t, p: at.price }, life ? { t: life.t, p: life.first } : null);
  }
  #at(row: PairRow): OrderPoint {
    const found = this.#found(row);
    if (found) return found.at;
    const most = ordersOfRow(row).reduce((a, b) => b.usd > a.usd ? b : a);
    return { id: row.id, t: most.t, buy: row.buy, usd: most.usd, price: most.price };
  }
  get held(): HeldOrder | null {
    const o = this.#order;
    if (!o || !this.d.allowed()) return null;
    const found = this.#found(o.row);
    return { id: o.row.id, column: o.column, words: found ? didText(found.order) : clockSeconds(o.row.t), buy: o.row.buy, usd: o.row.usd, coins: o.row.coins };
  }

  /** Whatever is held is let go, its trader's card with it. */
  release(): void {
    if (!this.#step && !this.#order) return;
    const step = this.#step;
    this.#step = null; this.#order = null;
    if (step && this.d.card.open) this.d.card.close();
    this.d.changed();
  }
  /** The pass changed: without one in force nothing stays held, nor the card opened from a circle. */
  accessChanged(): void { if (!this.d.allowed()) this.release(); }
  letOrderGo(): void { if (this.#order) { this.#order = null; this.d.changed(); } }

  /** What the chart shows: the circle pointed at, over what is held. */
  now(): Named | null {
    if (!this.d.allowed()) return null;
    const p = this.#point, step = p && this.#rested === p.key ? p : null, held = this.#step;
    for (const s of [step, held?.point ?? null]) {
      const got = s && this.#openOf(s);
      if (s && got && got.open && got.open !== 'soon') {
        const mine = held?.point.key === s.key;
        // Held, and nothing of theirs waits there any more: the position alone, no line on to a step that is gone.
        return { key: `${got.who}|${s.key}`, life: got.open.life, step: !mine || this.d.wallets.stands(s, got.who) ? s : null, order: null, held: mine };
      }
    }
    const o = this.#order;
    if (!o) return null;
    const found = this.#found(o.row), at = this.#at(o.row);
    return { key: `order|${at.id}|${found?.order.position ?? 0}`, life: found ? this.d.lifeOf(found.order.position) : null, step: null, order: at, held: true };
  }
}
