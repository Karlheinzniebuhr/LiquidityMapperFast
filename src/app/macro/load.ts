import { DAY, startOf, withNewer, type Days } from './candles.ts';
import { INDICATORS, WOKE_SERIES } from './catalog.ts';
import { joined, readBitview, readChain, readCost, readLeft, readMarket, readPrices, readSupply, type ChainSeries, type CostMap, type LeftTable, type PriceFile } from './data.ts';
import { isoDay } from './dates.ts';
import { capPrices, marketPrices } from './market.ts';
import { besides, pairFile } from './pair.ts';
import { isCoin, isMarket, measureOf, partsOf, type Coin, type MacroCoin, type Shown } from './state.ts';

/**
 * How the Macro view gets its histories: files of the page's own (public/macro/), which the site's daily run brings to the last finished day
 * (scripts/macro-files.mts), each fetched once while the page is open and held; then the day under way, and any before it that a file lacks, straight
 * from their sources, a price's from Binance's public market data and an on-chain series' from Bitview (bitview.space, free and open). Neither is
 * waited for: the file is drawn as soon as it is there and grows by its newest days when they come. What the whole market is worth nobody is asked for: those
 * charts end with their file.
 */
const FILES = 'macro/';
export const KLINES = 'https://data-api.binance.vision/api/v3/klines', BITVIEW = 'https://bitview.space/api';
/** How long an answer from outside is waited for (ms), and one of the page's own files: those can stand in line behind the live view's requests on a page served from one's own computer. */
const PATIENCE_MS = 12_000, OWN_MS = 60_000;

const get = async (url: string): Promise<Response> => {
  const r = await fetch(url, { signal: AbortSignal.timeout(url.startsWith(FILES) ? OWN_MS : PATIENCE_MS) });
  if (!r.ok) throw new Error(`${r.status} for ${url}`);
  return r;
};
/** A fetch made once: a failure is forgotten, so the next ask tries again. */
function once<K, T>(make: (key: K) => Promise<T | null>): (key: K) => Promise<T | null> {
  const held = new Map<K, Promise<T | null>>();
  return key => {
    let p = held.get(key);
    if (!p) { p = make(key).catch(error => { console.warn('Macro:', error); return null; }).then(v => { if (v === null) held.delete(key); return v; }); held.set(key, p); }
    return p;
  };
}

const loadCoin = once<Coin, PriceFile>(async coin => readPrices(await (await get(`${FILES}prices/${coin}.json`)).json()));
/** A file not every site has (the whole market's, the coins in circulation), asked for only when a chart made of it or the window that offers them is opened. Where it is not, nobody asks twice and nothing is said of it. */
export function ifThere<T>(name: string, read: (raw: unknown) => T | null): () => Promise<T | null> {
  let none = false; const load = once<string, T>(async file => { const r = await fetch(FILES + file, { signal: AbortSignal.timeout(OWN_MS) }); if (r.status === 404) { none = true; return null; } if (!r.ok) throw new Error(`${r.status} for ${file}`); return read(await r.json()); });
  return () => none ? Promise.resolve(null) : load(name);
}
export const loadMarket = ifThere('market.json', readMarket), loadSupply = ifThere('supply.json', readSupply);
/** A chart's file, made of a coin's own prices, a chart of the whole market, or two of these divided; `own`: a coin's prices as they are now. */
async function madeOf(coin: MacroCoin, own: (coin: Coin) => Promise<PriceFile | null>): Promise<PriceFile | null> {
  const [one, by] = partsOf(coin), cap = measureOf(coin) === 'cap', side = async (x: Shown): Promise<PriceFile | null> => {
    if (isMarket(x)) { const m = await loadMarket(); return m && marketPrices(x, m); }
    const [f, supply] = await Promise.all([own(x), cap ? loadSupply() : null]); return cap ? f && supply && capPrices(f, supply) : f;
  };
  if (by === null) return side(one); const [a, b] = await Promise.all([side(one), side(by)]); return a && b && pairFile(a, b, besides(one, by));
}
export const loadPrices = (coin: MacroCoin): Promise<PriceFile | null> => madeOf(coin, loadCoin);
export const loadChain = once<string, ChainSeries>(async id => readChain(await (await get(`${FILES}chain/${id}.json`)).json()));
export const loadCost = once<'cost', CostMap>(async () => readCost(await (await get(`${FILES}cost.bin`)).arrayBuffer()));
export const loadLeft = once<'left', LeftTable>(async () => readLeft(await (await get(`${FILES}left.bin`)).arrayBuffer()));

/** The newest days as last asked for: until they are in, the last day the view knows of is its file's. */
let newest: Promise<Days> | null = null;
/** The days since a chart's files were made, with the one under way, from the exchange. The same days where it cannot be reached, and where nothing has moved. */
export const newerDays = (coin: MacroCoin, days: Days): Promise<Days> => isCoin(coin) ? newest = daysSince(coin, days).then(got => got ?? days) : newerMade(coin, days);
/** What is made of coins grows with the coins' own days, each held until the next asking, and only while all of them come: one from now is never divided by one from before. With the whole market in it, it ends as that file does, so a coin is asked for only where its own file ends before. */
const grown = new Map<Coin, Days>();
async function newerMade(coin: MacroCoin, days: Days): Promise<Days> {
  const market = partsOf(coin).some(x => x !== null && isMarket(x)) ? await loadMarket() : null, until = market ? market.from + market.n * DAY : Infinity;
  const made = (await madeOf(coin, async x => { const file = await loadCoin(x); if (!file) return null; let own = grown.get(x) ?? file.days; if (own.from + own.n * DAY < until) { const got = await daysSince(x, own); if (!got) return null; grown.set(x, own = got); } return { ...file, days: own }; }))?.days;
  const last = days.n - 1; return !made || made.n < days.n || made.n === days.n && (['h', 'l', 'c'] as const).every(k => made[k][last] === days[k][last]) ? days : made;
}
/** Null where the exchange does not answer. */
export async function daysSince(coin: Coin, days: Days): Promise<Days | null> {
  if (!days.n) return days;
  try {
    const since = days.from + (days.n - 1) * DAY, rows: number[][] = [];
    for (let from = since; from < Date.now() && rows.length < 4000;) {
      const got = await (await get(`${KLINES}?symbol=${coin}USDT&interval=1d&startTime=${from}&limit=1000`)).json() as unknown;
      if (!Array.isArray(got) || !got.length) break;
      // [open time, open, high, low, close, coins, close time, dollars, ...], the prices as text.
      for (const k of got) if (Array.isArray(k)) rows.push([Number(k[0]), Number(k[1]), Number(k[2]), Number(k[3]), Number(k[4]), Number(k[7])]);
      if (got.length < 1000) break;
      from = rows[rows.length - 1]![0]! + DAY;
    }
    return withNewer(days, rows);
  } catch { return null; }
}

/** How long an answer about the day under way is gone by (a block comes every ten minutes or so), and where a browser session keeps it. */
const KEEP_MS = 20 * 60_000, KEPT = 'hlm-macro-bitview-v1';
/**
 * Bitview, a free service, asked no more than need be: an answer is kept for a while in this browser session, so that opening the view again or switching a
 * layer asks nothing. Midnight UTC ends it: another day is under way. Every visitor asks the same questions, because its servers' own copies go by the question;
 * they last a second for the day under way, which helps only where many open the view at once, and for good where a question ends before today.
 */
export class Bitview {
  #kept: Record<string, { at: number; raw: unknown }> | null = null; readonly #asked = new Map<string, Promise<unknown>>();
  constructor(private ask: (url: string) => Promise<unknown> = async url => (await get(url)).json(), private storage: () => Pick<Storage, 'getItem' | 'setItem'> = () => window.sessionStorage, readonly now: () => number = Date.now) {}

  /** The answer to a question as `read` reads it: null where it cannot (such an answer is not kept). Throws where there is none. */
  async answer<T>(question: string, read: (raw: unknown) => T | null): Promise<T | null> {
    const kept = this.#held()[question]; if (kept && this.#young(kept.at)) return read(kept.raw);
    let asked = this.#asked.get(question);
    if (!asked) { asked = this.ask(`${BITVIEW}/${question}`).finally(() => { this.#asked.delete(question); }); this.#asked.set(question, asked); }
    const raw = await asked, got = read(raw); if (got !== null) this.#keep(question, raw);
    return got;
  }
  #young(at: number): boolean { const now = this.now(); return at <= now && now - at < KEEP_MS && startOf(at, 'day') === startOf(now, 'day'); }
  #held(): Record<string, { at: number; raw: unknown }> {
    if (this.#kept) return this.#kept;
    this.#kept = {}; let was: unknown = null; try { was = JSON.parse(this.storage().getItem(KEPT) ?? 'null'); } catch { /* nothing kept, or nothing may be */ }
    for (const [question, k] of Object.entries((was ?? {}) as Record<string, { at?: unknown; raw?: unknown } | null>)) if (typeof k?.at === 'number') this.#kept[question] = { at: k.at, raw: k.raw };
    return this.#kept;
  }
  #keep(question: string, raw: unknown): void {
    const held = this.#held(); held[question] = { at: this.now(), raw }; for (const [q, k] of Object.entries(held)) if (!this.#young(k.at)) delete held[q];
    try { this.storage().setItem(KEPT, JSON.stringify(held)); } catch { /* kept while the page is open */ }
  }
}
const bitview = new Bitview();

const inThirtyTwos = (ids: readonly string[]): string[][] => { const out: string[][] = []; for (let i = 0; i < ids.length; i += 32) out.push(ids.slice(i, i + 32)); return out; };
/** All the series the view may draw, 32 a question (the most Bitview takes): asked for together, whichever of them a visitor needs, so that everybody asks the same. */
const QUESTIONS = inThirtyTwos([...new Set([...INDICATORS.flatMap(i => i.chain), ...WOKE_SERIES])]);

/** On-chain series with the days their files lack, up to the one under way; those that cannot be reached stay as the file has them. */
export async function newerChain(series: readonly ChainSeries[], from = bitview): Promise<ChainSeries[]> {
  const out = [...series], today = startOf(from.now(), 'day'), needs = (ids: readonly string[]): number[] => out.flatMap((s, i) => ids.includes(s.id) ? [i] : []);
  const others = out.map(s => s.id).filter(id => !QUESTIONS.some(ids => ids.includes(id)));
  await Promise.all([...QUESTIONS, ...inThirtyTwos(others)].map(async ids => {
    const mine = needs(ids); if (!mine.length) return;
    // From the first day a file lacks: today, but in the hours before the daily run, or where it failed. No more than 400 days.
    const start = Math.max(today - 400 * DAY, Math.min(today, ...mine.map(i => out[i]!.from + out[i]!.data.length * DAY)));
    try {
      const list = await from.answer(`series/bulk?series=${ids.join(',')}&index=day1&start=${isoDay(start)}`, raw => Array.isArray(raw) && raw.length === ids.length ? raw as unknown[] : null);
      if (list) for (const i of mine) { const s = out[i]!, fresh = readBitview(list[ids.indexOf(s.id)], s.id); if (fresh) out[i] = joined(s, fresh); }
    } catch { /* the file's own days stand */ }
  }));
  return out;
}

/** One day of the holder map as Bitview has it now, by the map's own rows (coins that last moved in each price step): all of them, and those still for five months. */
export async function costOf(day: string, map: CostMap, from = bitview): Promise<{ all: Float64Array; old: Float64Array | null; close: number; free: { all: number; old: number | null } } | null> {
  // The last day of the files is not asked for while the exchange is about to name the one under way (asked for in the same breath as this, so looked at after it).
  if (day !== isoDay(from.now())) { await null; const days = await newest; if (days?.n && isoDay(days.from + (days.n - 1) * DAY) !== day) return null; }
  const column = (cohort: string): Promise<{ rows: Float64Array; close: number; free: number } | null> => from.answer(`urpd/${cohort}/${day}?agg=log100`, raw => readProfile(raw, map));
  try {
    const [all, old] = await Promise.all([column('all'), column('lth').catch(() => null)]);
    return all ? { all: all.rows, old: old?.rows ?? null, close: all.close, free: { all: all.free, old: old?.free ?? null } } : null;
  } catch { return null; }
}
/** That answer checked and laid on the map's rows: each of its steps is named by its lower edge. Coins mined before Bitcoin had a price stand at nothing and are counted apart (`free`), as in the file. */
export function readProfile(raw: unknown, map: Pick<CostMap, 'rows' | 'rowFrom'>): { rows: Float64Array; close: number; free: number } | null {
  const j = raw as { close?: unknown; buckets?: { price?: unknown; supply?: unknown } } | null, price = j?.buckets?.price, supply = j?.buckets?.supply;
  if (typeof j?.close !== 'number' || !Array.isArray(price) || !Array.isArray(supply) || price.length !== supply.length) return null;
  const rows = new Float64Array(map.rows); let free = 0;
  price.forEach((p: unknown, k: number) => { const n = Number(supply[k]); if (typeof p !== 'number' || !(n > 0)) return; if (p > 0) rows[Math.max(0, Math.min(map.rows - 1, map.rowFrom(p)))]! += n; else if (p === 0) free += n; });
  return { rows, close: j.close, free };
}

/** The first block of every day since 1 January 2009, to tell a block's day: of those before `today`, an answer that Bitview's own copies may keep for good. */
const loadHeights = once<string, number[]>(async today => {
  const raw = await (await get(`${BITVIEW}/series/first_height/day1?end=${today}`)).json() as { data?: unknown };
  return Array.isArray(raw.data) && raw.data.every(x => typeof x === 'number') ? raw.data as number[] : null;
});
/** Where the coins that moved on one day had lain: the days they last moved before, and how many of each. Asked for a day at a time. */
export const originsOf = once<string, { from: number; coins: number }[]>(async day => {
  const [first, raw] = await Promise.all([loadHeights(isoDay(Date.now())), get(`${BITVIEW}/utxo-set/${day}/diff`).then(r => r.json() as Promise<unknown>)]);
  return first ? readOrigins(raw, first) : null;
});
/** The answer's coins spent, by the day of the block each last moved in; those that moved twice within the day itself are left out. */
export function readOrigins(raw: unknown, first: readonly number[]): { from: number; coins: number }[] | null {
  const j = raw as { first?: unknown; spent?: { height?: unknown; supply?: unknown } } | null, height = j?.spent?.height, supply = j?.spent?.supply;
  if (typeof j?.first !== 'number' || !Array.isArray(height) || !Array.isArray(supply) || height.length !== supply.length) return null;
  const by = new Map<number, number>(); let d = 0;
  for (let k = 0; k < height.length; k++) {
    const h = Number(height[k]), n = Number(supply[k]); if (!(h >= 0) || !(n > 0) || h >= j.first) continue;
    if (h < first[d]!) d = 0;
    while (d + 1 < first.length && h >= first[d + 1]!) d++;
    by.set(d, (by.get(d) ?? 0) + n);
  }
  return [...by].map(([day, coins]) => ({ from: Date.UTC(2009, 0, 1) + day * DAY, coins })).sort((a, b) => a.from - b.from);
}
