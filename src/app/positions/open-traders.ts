/**
 * The position a wallet holds open, as its circle on the chart: what a step of the levels' curves leads to (step-wallets.ts names the wallet). Hyperliquid
 * holds one position a wallet and coin, so there is at most one. Looked for where it is known soonest: among those read from the trades themselves (the
 * map's own, live-orders.ts), then in the days' files the map holds already, where the levels service says which row it is (`place`), then in the wallet's record as the trader card reads it (one small answer, kept a minute), and only for a circle clicked in
 * the older days' files, about a megabyte each. One opened on the day under way is in today's file alone, which is read for it where the map does not hold it (the layer off). One with
 * no circle on record is told by its size and entry alone, as Hyperliquid has them.
 */
import { dayText, type Life } from './format.ts';
import { traderWords } from './hover.ts';
import type { LivesSource } from './lives-source.ts';
import type { LifeRows } from './lives.ts';
import { openedSince, type Gone } from './live-orders.ts';
import { recordRows, underWay, type LifeKey, type TraderAnswer } from './trader/model.ts';
import { MORE_DAYS, type TraderSource } from './trader/source.ts';

/** A wallet's open position: its line, its group's name, and what the trader card opens it by: its day's row, or a position read from the trades. */
export interface OpenOf { life: Life; group: string; key: LifeKey | null; live: { id: number; address: string } | null }
/** What Hyperliquid says of it, where no circle of it is on record. */
export interface OpenFacts { long: boolean; entry: number; coins: number }

const KEPT_MS = 60_000, FAILED_MS = 30_000, HELD = 40;
interface Asked { at: number; busy: boolean; answer: TraderAnswer | null; next: number; files: Map<string, { rows: LifeRows; asOf: number }>; digging: boolean; facts: OpenFacts | 'soon' | null | undefined; found: { key: string; open: OpenOf | null } | null }

export class OpenTraders {
  readonly #asked = new Map<string, Asked>();
  /** Called when more is known of a wallet. */
  onChange: () => void = () => {};
  constructor(readonly d: { source: Pick<TraderSource, 'ask' | 'day' | 'account'>; lives: Pick<LivesSource, 'life' | 'version' | 'readToday'>; live: (address: string, long: boolean) => OpenOf | Gone | null; now: () => number }) {}

  /** The position `address` holds open on that side, `soon` while its record is being read, or null where none is on record. `place`: the row it is, where that is known. */
  of(address: string, long: boolean, place: LifeKey | null = null): OpenOf | 'soon' | null {
    // Closed or turned by the trades, which know it first: the files behind them may still have it open. One opened since, which they missed, is in the files alone.
    const live = this.d.live(address, long);
    if (live && 'life' in live) return live;
    const isOpen = (key: LifeKey, life: Life): boolean => !life.end && (life.side > 0) === long && (!live || openedSince(live, key.id, life.t));
    const now = this.d.now(), coming = place?.day === dayText(now) && this.d.lives.readToday(place.day) !== null, near = place && this.#nearOf(place, long);
    if (near && isOpen(place, near.life)) return { ...near, life: { ...near.life, asOf: Math.max(near.life.asOf, now) } };
    if (coming) return 'soon';
    const asked = this.#of(address);
    if (!asked.busy && now >= asked.next) this.#ask(address, asked);
    if (!asked.answer) return asked.busy ? 'soon' : null;
    const today = underWay(asked.answer), reading = today !== null && this.d.lives.readToday(today) !== null;
    const key = `${this.d.lives.version}|${asked.at}|${asked.files.size}|${long}|${live?.t ?? 0}`;
    if (asked.found?.key !== key) {
      // The newest that has not closed. That it is still open is known from the levels, which are of now; the rows are of the last check.
      const row = recordRows(asked.answer, k => this.d.lives.life(k.day, k.id), asked.files).find(r => r.life && isOpen(r.key, r.life));
      asked.found = { key, open: row?.life && row.rows ? { life: row.life, group: traderWords(row.rows.group[row.i]!, row.rows.band[row.i]!), key: row.key, live: null } : null };
    }
    const open = asked.found.open;
    return open ? { ...open, life: { ...open.life, asOf: Math.max(open.life.asOf, now) } } : asked.digging || reading ? 'soon' : null;
  }

  /** The row at `place` among the days the map holds, while it is open and on that side: nothing is asked for. */
  #near: { key: string; open: OpenOf | null } | null = null;
  #nearOf(place: LifeKey, long: boolean): OpenOf | null {
    const key = `${this.d.lives.version}|${place.day}|${place.id}|${long}`;
    if (this.#near?.key !== key) {
      const row = this.d.lives.life(place.day, place.id);
      this.#near = { key, open: row && !row.life.end && (row.life.side > 0) === long ? { life: row.life, group: traderWords(row.rows.group[row.i]!, row.rows.band[row.i]!), key: place, live: null } : null };
    }
    return this.#near.open;
  }

  /** Its size and entry by Hyperliquid, asked for where no position of it is on record; `soon` while they are on their way, null where there is none on that side. */
  facts(address: string, long: boolean): OpenFacts | 'soon' | null {
    const asked = this.#of(address);
    if (asked.facts === undefined) {
      asked.facts = 'soon';
      void this.d.source.account(address).catch(() => null).then(account => {
        const p = account?.positions.find(q => q.coin === 'BTC');
        asked.facts = p ? { long: p.side > 0, entry: p.entry, coins: p.size } : null;
        this.onChange();
      });
    }
    const f = asked.facts;
    return f && f !== 'soon' && f.long !== long ? null : f;
  }

  /** Read the older days its record names, that of `place` first and then the newest, as many as the trader card reads, until its open position is found or it is not `wanted` any more: for a circle clicked. */
  dig(address: string, long: boolean, place: LifeKey | null = null, wanted: () => boolean = () => true): void {
    const asked = this.#of(address);
    if (asked.digging) return;
    asked.digging = true;
    void (async () => {
      for (let waits = 0; asked.busy && waits < 100; waits++) await new Promise(r => setTimeout(r, 100));
      const days = [...(asked.answer?.more ?? [])].reverse(), first = place && days.includes(place.day) ? [place.day, ...days.filter(d => d !== place.day)] : days;
      for (const day of first.slice(0, MORE_DAYS)) {
        if (!wanted()) break;
        const open = this.of(address, long);
        if (open && open !== 'soon') break;
        if (asked.files.has(day)) continue;
        const file = await this.d.source.day(day);
        if (file === 'refused' || file === 'busy') break;
        if (file !== 'failed') asked.files.set(day, file);
      }
    })().catch(() => {}).then(() => { asked.digging = false; this.onChange(); });
  }
  /** Nothing is held past the pass it was read with. */
  clear(): void { this.#asked.clear(); }

  #of(address: string): Asked {
    let asked = this.#asked.get(address);
    if (!asked) {
      asked = { at: 0, busy: false, answer: null, next: -Infinity, files: new Map(), digging: false, facts: undefined, found: null };
      this.#asked.set(address, asked);
      if (this.#asked.size > HELD) this.#asked.delete(this.#asked.keys().next().value!);
    }
    return asked;
  }
  #ask(address: string, asked: Asked): void {
    asked.busy = true;
    void this.d.source.ask(address).catch(() => 'failed' as const).then(answer => {
      const now = this.d.now();
      asked.busy = false; asked.next = now + (typeof answer === 'string' ? FAILED_MS : KEPT_MS);
      if (typeof answer !== 'string') { asked.answer = answer; asked.at = now; }
      this.onChange();
    });
  }
}
