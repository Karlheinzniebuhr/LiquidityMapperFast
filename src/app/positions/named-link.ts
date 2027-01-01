/**
 * What names one position on the chart (named.ts draws it): a circle on the levels' curves, whose step one trader makes, and an order of the Tape's two
 * columns by PnL. Pointing at a circle shows it, a click holds it with its trader's card; a click on an order holds the order and the position it opened,
 * changed or closed. One thing is held at a time, the newest: the card closed lets go of the circle, a card opened lets go of the order. Karl, 2026-12-29.
 * Card and position come together: a click waits a moment for the position, so that the card opens where it does not cover it.
 */
import { clockSeconds, usd as usdText } from '../format.ts';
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
  wallets: Pick<StepWalletsSource, 'who' | 'least' | 'stands' | 'placeOf'>; opens: Pick<OpenTraders, 'of' | 'facts' | 'dig'>;
  /** The orders told apart, and a position of theirs as its circle stands; `on`: the circles are drawn, so the orders are being read. */
  live: Pick<LiveOrders, 'labelOf' | 'floor'> | null; lifeOf: (position: number) => Life | null; on: () => boolean;
  /** Whether positions can be named at all: BTC, live, a pass in force. */
  allowed: () => boolean;
  card: { readonly open: boolean; readonly selected: string | null; show(c: Clicked): void; showWallet(address: string, at: { box: Clicked['box'] }): void; close(): void };
  /** The box the card opens beside: the step's, and where it would stand over the position's own circle, one that begins there. */
  beside: (box: Clicked['box'], life: Life) => Clicked['box'];
  /** Bring an order into view, and the circle of its position with it. */
  bringIn: (at: { t: number; p: number }, from: { t: number; p: number } | null) => void;
  /** An order is held from now on: a bar held in another pane is let go. */
  holding: () => void;
  /** What is shown changed: the map draws again, and the Tape's columns. */
  changed: () => void;
  clock: () => number;
}

/** A circle clicked before its trader is known: the click is carried out when the answer comes within this long. Once they are, it waits this long for their position, then goes on without. */
const CLICK_WAITS_MS = 10_000;
export const POSITION_WAITS_MS = 2_500;
const pairSide = (r: Pick<PairRow, 'buy'>): 'buy' | 'sell' => r.buy ? 'buy' : 'sell';

export class NamedLink {
  readonly #rest = new StepRest();
  #timer: ReturnType<typeof setTimeout> | null = null;
  /** The circle pointed at, and whether the pointer has rested on it. */
  #point: StepPoint | null = null; #rested = '';
  #step: { point: StepPoint; who: string; card: string | null } | null = null;
  #order: { row: PairRow; column: 0 | 1 } | null = null;
  /** The position the trader's card was asked to show on the map, by the key the card has it by: held while the card is about it. */
  #shown: { key: string; life: Life } | null = null;
  /** The circle clicked last whose trader or position was not known then: its card says so, and the click waits for the answer. */
  #clicked: { point: StepPoint; box: Clicked['box']; at: number } | null = null;
  #late: ReturnType<typeof setTimeout> | null = null;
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
    const clicked = this.#clicked?.point.key === s.key;
    if (!this.d.allowed() || (this.#rested !== s.key && this.#step?.point.key !== s.key && !clicked)) return [];
    const got = this.#openOf(s), long = s.closes === 'long';
    if (clicked && (!got || got.open === 'soon')) return [{ label: t('Trader'), text: got ? t('Searching…') : this.#why(s), rule: true }];
    if (!got || got.open === 'soon') return [];
    const { who, open } = got, step = { price: s.price, waiting: s.waiting };
    if (open) return stepLines({ long, position: { entry: open.life.entry, coins: open.life.coins }, opened: { t: open.life.t, price: open.life.first }, address: who }, step);
    const facts = this.d.opens.facts(who, long);
    return facts === 'soon' ? [] : stepLines({ long, position: facts, opened: null, address: who }, step);
  }
  /** Whether a click on a circle is answered here: with its trader, or with why there is none. Nothing is asked for. */
  leads(_: StepPoint): boolean { return this.d.allowed(); }
  /** Why a circle clicked leads to nobody, or not yet. */
  #why(s: StepPoint): string {
    const { wallets } = this.d;
    return wallets.who(s) === 'soon' ? t('Searching…') : s.usd < wallets.least ? t('Named from {usd}', { usd: `$${usdText(wallets.least)}` }) : t('Not known');
  }
  /** Whether a click waits for its trader or their position. */
  get waits(): boolean { return this.#clicked !== null; }
  /** The file that names the traders came, or one with a trader's positions, or did not: a click that waited for it is carried out. */
  answered(): void {
    const c = this.#clicked;
    if (c && this.d.allowed() && this.d.clock() - c.at < CLICK_WAITS_MS) this.#carryOut(c.point, c.box);
    this.d.changed();
  }
  /** A click on a circle: its trader's card, and the picture held while that is open; a second one lets go. One whose trader or position is not known yet waits for the answer. False where nobody can be named at all. */
  click(s: StepPoint, box: Clicked['box']): boolean {
    if (!this.d.allowed()) return false;
    this.#wait(null);
    if (this.#step?.point.key === s.key) { this.release(); return true; }
    this.#clicked = { point: s, box, at: this.d.clock() };
    this.#carryOut(s, box);
    this.d.changed();
    return true;
  }
  /** Goes on with a click that has waited for the position long enough (`late`), or for nothing. */
  #wait(late: (() => void) | null): void { if (this.#late !== null) clearTimeout(this.#late); this.#late = late && setTimeout(() => { this.#late = null; late(); }, POSITION_WAITS_MS); }
  /** The click on `s`, once its trader and their position are known; `late`: the position is not waited for any longer. */
  #carryOut(s: StepPoint, box: Clicked['box'], late = false): void {
    const got = this.#openOf(s);
    if (!got) return;
    if (got.open === 'soon' && !late) { if (this.#late === null) this.#wait(() => { if (this.#clicked?.point === s && this.d.allowed()) { this.#carryOut(s, box, true); this.d.changed(); } }); return; }
    this.#wait(null); this.#clicked = null;
    const { who, open } = got, { card } = this.d;
    let key: string | null = null;
    if (open && open !== 'soon') {
      key = open.live ? liveKey(open.live.id) : lifeKey(open.key!);
      // The card of that very position is open already (its circle on the chart was clicked): it stays.
      if (!(card.open && card.selected === key)) card.show({ key: open.key ?? { day: dayText(open.life.t), id: 0 }, life: open.life, group: open.group, box: this.d.beside(box, open.life), ...(open.live ? { live: open.live } : {}) });
    } else card.showWallet(who, { box });
    this.#order = null; this.#step = { point: s, who, card: key };
    if (key === null) this.d.opens.dig(who, s.closes === 'long', this.d.wallets.placeOf(who), () => this.#step?.who === who && this.d.allowed());
  }
  /**
   * "Show on map" in the trader's card: that position marked as a circle's is, whether or not the map draws it. It went to the place alone, where nothing stood when the trader is in
   * none of the groups shown (Karl, 2026-12-31).
   */
  show(key: string, life: Life): void {
    if (!this.d.allowed()) return;
    this.#shown = { key, life };
    this.d.changed();
  }
  /** What the trader card rings on the map changed; null: it closed, and lets go of its circle. One opened, or moved to another position, takes the place of what was held. */
  cardSaid(r: TraderRings | null): void {
    if (r !== null) { this.#clicked = null; this.#wait(null); }   // another card was opened since: a click that waits is not carried out over it
    if (this.#shown && r?.selected !== this.#shown.key) { this.#shown = null; this.d.changed(); }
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
    this.#step = null; this.#clicked = null; this.#shown = null;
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
    this.#clicked = null;
    if (!this.#step && !this.#order && !this.#shown) return;
    const step = this.#step;
    this.#step = null; this.#order = null; this.#shown = null;
    if (step && this.d.card.open) this.d.card.close();
    this.d.changed();
  }
  /** The pass changed: without one in force nothing stays held, nor the card opened from a circle. */
  accessChanged(): void { if (!this.d.allowed()) this.release(); }
  letOrderGo(): void { if (this.#order || this.#step || this.#shown) { this.#order = this.#step = this.#shown = null; this.d.changed(); } }

  /** What the chart shows: the circle pointed at, over what is held. Of a card opened from a circle, another position it was asked to show takes that circle's place. */
  now(): Named | null {
    if (!this.d.allowed()) return null;
    const p = this.#point, step = p && this.#rested === p.key ? p : null, held = this.#step, shown = this.#shown?.key === held?.card ? null : this.#shown;
    for (const s of [step, shown ? null : held?.point ?? null]) {
      const got = s && this.#openOf(s);
      if (s && got && got.open && got.open !== 'soon') {
        const mine = held?.point.key === s.key;
        // Held, and nothing of theirs waits there any more: the position alone, no line on to a step that is gone.
        return { key: `${got.who}|${s.key}`, life: got.open.life, step: !mine || this.d.wallets.stands(s, got.who) ? s : null, order: null, held: mine };
      }
    }
    if (this.#shown) return { key: `shown|${this.#shown.key}`, life: this.#shown.life, step: null, order: null, held: true };
    const o = this.#order;
    if (!o) return null;
    const found = this.#found(o.row), at = this.#at(o.row);
    return { key: `order|${at.id}|${found?.order.position ?? 0}`, life: found ? this.d.lifeOf(found.order.position) : null, step: null, order: at, held: true };
  }
}
