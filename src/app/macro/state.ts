import { DRAW_DEFAULTS, readDrawSettings, type DrawSettings } from '../draw/settings.ts';
import type { Grain } from './candles.ts';
import { AXIS_SAYS, SCALES, type AxisSays, type Scale } from './scale.ts';
import { FOLDS, type FoldBy } from './fold.ts';
import type { Holders } from './data.ts';
import type { Count, Counted } from './dates.ts';
import { CATCHES, type Catches } from './magnet.ts';
import { GAUGE_LOOK, readGaugeLook, type GaugeLook } from './meter.ts';
import { BELLS_OFF, readBells, type Bells } from './bells.ts';

/**
 * What the Macro view remembers, in a key of its own beside the page's settings: a layout or a backup of the live view never changes it. Read
 * field by field, so a setting this page does not know is left out and the rest stand. Pure but for the storage; tests/macro-state.test.mts.
 */
export const MACRO_KEY = 'hlm-macro-v1';

/**
 * The coins with a history file. The first ten have a key of their own in a computer's bar; the others, by the dollars traded in them, are those on Binance
 * for dollars with at least five years of days there, which every signal made from the price needs, and five million dollars traded on the usual day of the
 * last year (December 2026).
 */
export const MACRO_COINS = ['BTC', 'ETH', 'XRP', 'SOL', 'BNB', 'DOGE', 'ADA', 'TRX', 'LINK', 'ZEC', 'NEAR', 'AVAX', 'UNI', 'LTC', 'AAVE', 'FET', 'XLM', 'BCH', 'HBAR', 'FIL', 'DOT', 'DASH', 'INJ', 'ICP'] as const;
export const COIN_KEYS = 10;
export type Coin = (typeof MACRO_COINS)[number];
/**
 * What there is of the whole market beside the coins, where the page has the file for it (market.ts): sums of market values in dollars, and shares of the
 * largest of them in per cent. In everything else they are coins whose chain is not read.
 */
export const MARKET_SUMS = ['TOTAL', 'TOTALES', 'OTHERS'] as const, MARKET_SHARES = ['OTHERS.D', 'USDT.D', 'STABLES.D'] as const, MARKETS = [...MARKET_SUMS, ...MARKET_SHARES] as const;
export type MarketSum = (typeof MARKET_SUMS)[number];
export type MarketShare = (typeof MARKET_SHARES)[number];
export type Market = MarketSum | MarketShare;
/** What stands on either side of a division. */
export type Shown = Coin | Market;
/** What a coin counts by: the price of one, or its market cap, which is that price times the coins in circulation. One for the whole chart. */
export type Measure = 'price' | 'cap';
type Ratio = Shown | `${Shown}/${Shown}`;
/**
 * What the chart can show, by the name it is kept under: one of them, or one divided by another (pair.ts), as ETH/BTC or BTC/USDT.D; with `.cap` at its end
 * where the coins in it count by market cap, so that such a chart has drawings and an address of its own. A coin divided by a sum of market values always
 * counts so, and is that coin's share of it: its name says no more than BTC/TOTAL.
 */
export type MacroCoin = Ratio | `${Ratio}.cap`;
const CAP = '.cap', within = <T extends string>(all: readonly T[]) => (name: string): name is T => (all as readonly string[]).includes(name);
export const isCoin = within(MACRO_COINS), isMarket = within(MARKETS), isSum = within(MARKET_SUMS), isShare = within(MARKET_SHARES);
const isShown = (name: string): name is Shown => isCoin(name) || isMarket(name);
/** Whether one can be divided by the other: by itself says nothing, and a share is one of the whole market's value already. */
export const canDivide = (one: Shown, by: Shown): boolean => one !== by && !(isShare(one) && isSum(by));
/** One divided by another; by none, or by one it cannot be divided by, it stands alone. */
export function dividedBy(one: Shown, by: Shown | null, as: Measure = 'price'): MacroCoin {
  const under = by !== null && canDivide(one, by) ? by : null, cap = as === 'cap' && (under === null ? isCoin(one) : isCoin(one) ? !isSum(under) : isCoin(under)); return `${under === null ? one : `${one}/${under}` as const}${cap ? CAP : ''}` as MacroCoin;
}
/** A chart by its name, from an address or from storage; null where it names none. */
export function readMacroCoin(name: unknown): MacroCoin | null {
  if (typeof name !== 'string') return null; const cap = name.endsWith(CAP), [one, by, more] = (cap ? name.slice(0, -CAP.length) : name).split('/') as [string, string?, string?];
  // By the name it is read under, too.
  if (one.endsWith('.D') && isCoin(one.slice(0, -2)) && by === undefined && !cap) return `${one.slice(0, -2) as Coin}/TOTAL`;
  return !isShown(one) || more !== undefined || by !== undefined && (!isShown(by) || !canDivide(one, by)) ? null : dividedBy(one, by ?? null, cap ? 'cap' : 'price');
}
export const isMacroCoin = (name: string): name is MacroCoin => readMacroCoin(name) === name;
/** What is shown, and what it is divided by; null: nothing, so it is in dollars, or a share. */
export function partsOf(coin: MacroCoin): readonly [Shown, Shown | null] { const [one, by] = (coin.endsWith(CAP) ? coin.slice(0, -CAP.length) : coin).split('/') as [Shown, Shown?]; return [one, by ?? null]; }
export function measureOf(coin: MacroCoin): Measure { const [one, by] = partsOf(coin); return coin.endsWith(CAP) || isCoin(one) && by !== null && isSum(by) ? 'cap' : 'price'; }
/** A chart's name as it is read: ETH/BTC, ETH cap / BTC cap where the coins count by market cap, and SOL.D for a coin's share of the whole market; `pairName`: a coin's own with the dollars it is in. */
export function nameOf(coin: MacroCoin): string {
  const [one, by] = partsOf(coin); if (isCoin(one) && by === 'TOTAL') return `${one}.D`;
  const cap = measureOf(coin) === 'cap', said = (x: Shown): string => cap && isCoin(x) ? `${x} cap` : x; return by === null ? said(one) : `${said(one)}${cap ? ' / ' : '/'}${said(by)}`;
}
export const pairName = (coin: MacroCoin): string => isCoin(coin) ? `${coin}/USD` : nameOf(coin);
/**
 * How a chart's figures are written (dates.ts): in dollars, in the coin they are divided by, or as a bare number, as whatever is divided by a share is
 * (49,400 over 8.2 is 6,024). A part of the whole market is in per cent. A share over a market cap, with a dozen noughts, is one over a trillion dollars of it.
 */
export function countedIn(coin: MacroCoin): Count {
  const [one, by] = partsOf(coin), cap = measureOf(coin) === 'cap', kind = (x: Shown): Counted => isShare(x) ? 'share' : isSum(x) || cap ? 'value' : 'price', a = kind(one); if (by === null) return a === 'share' ? { by: null, as: a, most: 100 } : { by: null, as: a };
  const b = kind(by); if (b === 'value') return by === 'TOTAL' || isCoin(one) && isSum(by) ? { by: '', as: 'share', times: 100, ...(by === 'TOTAL' ? { most: 1 } : {}) } : a === 'share' ? { by: '', as: 'price', times: 1e12 } : { by: '', as: 'price' };
  return { by: b === 'share' || a === 'share' ? '' : by, as: a === 'value' ? 'value' : 'price' };
}
/** The chart the view opens on: the one the address names, the one last chosen here while the live view is still on the coin it was on then, or that coin. Null: it has no history here. */
export function opensOnCoin(search: string, kept: MacroSettings['market'], live: string): MacroCoin | null {
  return readMacroCoin(new URLSearchParams(search).get('market')) ?? (kept.live === live ? readMacroCoin(kept.shown) : null) ?? (isCoin(live) ? live : null);
}

/** How many months ahead the lines of what followed can run; 0: as far as this time has come itself. */
export const FOLLOWED_MONTHS = [0, 6, 12, 24] as const;
export type FollowedMonths = (typeof FOLLOWED_MONTHS)[number];

/** Of several starts in one period, the one whose line is drawn clearly: the first, the last, or all of them alike (followed.ts, `periodsOf`). */
export const FOLLOWED_STARTS = ['first', 'last', 'all'] as const;
export type FollowedStarts = (typeof FOLLOWED_STARTS)[number];

/** How new drawings measure price: in growth (equal steps are equal percentages) or in dollars. */
export type DrawRuler = 'growth' | 'dollars';

export interface MacroSettings {
  /** The candles: of the length that suits the zoom, or held at one. */
  grain: Grain | 'auto';
  scale: Scale;
  /** What the price axis says: prices, or how far each is from the current one. */
  axis: AxisSays;
  /** The indicators drawn, over the price or in a strip under it, by id. */
  on: string[];
  /** The bar's instruments, in the order they stand. */
  pins: string[];
  /** The multiple each line over the price is drawn at (left out: 1). */
  by: Record<string, number>;
  /** Where the coins there are last moved, drawn behind the candles: every coin, those that lay still for five months, or none. */
  holders: 'off' | Holders;
  /** How strongly it is drawn, 0.15 to 1. */
  tint: number;
  /** The column at the right that adds the coins up by price for the day pointed at. */
  ladder: boolean;
  /** The line the price is measured against ('' : in dollars). */
  measure: string;
  /** The history folded on itself ('' : not). */
  fold: '' | FoldBy;
  /** Marks on the chart: the great highs and lows named, the halvings, days old coins moved. */
  turns: boolean; halvings: boolean; woke: boolean;
  /** A disc on every day for the coins that moved then and not since. */
  stay: boolean;
  draw: DrawSettings;
  /** The Compass, a member's: its strip and all that goes with it, and over the price its balance line, the four years before each day, and the outer zones' days shaded. */
  compass: { on: boolean; line: boolean; rails: boolean; stripes: boolean };
  /** Horizon, a member's too: the range of the two years ahead, right of today. */
  horizon: { on: boolean };
  /** The lines of what followed the earlier times (followed.ts): how many months ahead they run, whether each is brought to how much the price moves now, and which start of a period stands for it. */
  followed: { months: FollowedMonths; calm: boolean; starts: FollowedStarts };
  /** What the magnet catches beside the candles' prices: the highs and lows that mattered, what the coins cost, the lines drawn. */
  catches: Catches;
  ruler: DrawRuler;
  /** The tool last used of each family: the one its key in the rail takes up. */
  tools: Record<string, string>;
  /** How tall a strip under the price stands where a hand has set it: a share of the chart, by its id. */
  tall: Record<string, number>;
  /** Whether the price is a line in the colours of all signals instead of candles, while their strip is drawn. */
  dyed: boolean;
  /** Whether the line of all signals has marks in time: the earlier tops and lows, and the days as long after the last ones (cycle-marks.ts). */
  times: boolean;
  /** How the gauges look: their type, the colour of their light, their face, and how far back the faint mark stands (the Design Studio's Macro part). */
  gauge: GaugeLook;
  /** Whether the rail of drawing tools is out (not on a phone, where it covers the chart: there it is asked for each time). */
  tray: boolean;
  /** The chart last chosen here and the coin the live view was on then (`opensOnCoin`); and the last pairs made in the window for them (coin-pick.ts), the newest first. */
  market: { shown: string; live: string }; pairs: string[];
  /** The bells: where each one rings and since when it is on (bells.ts). */
  bells: Bells;
}
/** So many pairs of one's own have a key in the window. */
export const MOST_PAIRS = 2;

/** What a first visit finds. Under the price stands the heat map of all signals (Karl, 2026-12-23); the Compass's strip opens from its gauge in the bar. */
export const MACRO_DEFAULTS: Readonly<MacroSettings> = {
  grain: 'auto', scale: 'log', axis: 'price', on: ['sma200w', 'realized', 'together'],
  pins: ['sma200w', 'mayer', 'picycle', 'rsiw', 'realized', 'mvrvz', 'lossshare', 'sth', 'woke', 'lth', 'thermo', 'puell', 'hash', 'power', 'rainbow'],
  by: {}, holders: 'all', tint: 0.75, ladder: true, measure: '', fold: '', turns: true, halvings: true, woke: false, stay: false,
  compass: { on: false, line: true, rails: false, stripes: false }, horizon: { on: false }, followed: { months: 12, calm: false, starts: 'first' }, draw: { ...DRAW_DEFAULTS }, catches: { ...CATCHES }, ruler: 'growth', tools: {}, tall: {}, dyed: false, times: true, gauge: { ...GAUGE_LOOK }, tray: true, market: { shown: '', live: '' }, pairs: [], bells: BELLS_OFF,
};

/** What a first visit on a phone finds otherwise: the heat map's 33 rows would take half of its chart. */
const ON_A_PHONE = { on: MACRO_DEFAULTS.on.filter(id => id !== 'together') };

/**
 * A phone's bar shows the gauge of all signals and one or two more before it is slid: of those pinned, these stand first there (Karl, 2026-12-23), what
 * the coins say of their holders before the averages. A computer has them all in sight, each in its group.
 */
const PHONE_FIRST: readonly string[] = ['lossshare', 'realized', 'sma200w'];
export const phoneOrder = (pins: readonly string[]): string[] => [...PHONE_FIRST.filter(id => pins.includes(id)), ...pins.filter(id => !PHONE_FIRST.includes(id))];

/** The most indicators drawn at once and pinned to the bar: more is a chart nobody reads. */
export const MOST_ON = 12, MOST_PINS = 24;
const ID = /^[a-z][a-z0-9-]{1,23}$/;
const ids = (v: unknown, most: number): string[] | null => Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && ID.test(x)))].slice(0, most) : null;
const flag = (v: unknown, fallback: boolean): boolean => typeof v === 'boolean' ? v : fallback;
const oneOf = <T extends string>(v: unknown, all: readonly T[], fallback: T): T => all.includes(v as T) ? v as T : fallback;

/** Settings from storage: what is missing or not one of the choices is the default. */
export function readMacroSettings(saved: unknown): MacroSettings {
  const s = (saved && typeof saved === 'object' ? saved : {}) as Record<string, unknown>, d = MACRO_DEFAULTS;
  const by: Record<string, number> = {}, tools: Record<string, string> = {}, tall: Record<string, number> = {}, c = (s.catches && typeof s.catches === 'object' ? s.catches : {}) as Record<string, unknown>, q = (s.compass && typeof s.compass === 'object' ? s.compass : {}) as Record<string, unknown>, h = (s.horizon && typeof s.horizon === 'object' ? s.horizon : {}) as Record<string, unknown>, m = (s.market && typeof s.market === 'object' ? s.market : {}) as Record<string, unknown>, f = (s.followed && typeof s.followed === 'object' ? s.followed : {}) as Record<string, unknown>;
  if (s.by && typeof s.by === 'object') for (const [id, k] of Object.entries(s.by)) if (ID.test(id) && typeof k === 'number' && k >= 0.01 && k <= 10_000) by[id] = k;
  if (s.tools && typeof s.tools === 'object') for (const [family, id] of Object.entries(s.tools)) if (ID.test(family) && typeof id === 'string' && ID.test(id)) tools[family] = id;
  if (s.tall && typeof s.tall === 'object') for (const [id, k] of Object.entries(s.tall)) if (ID.test(id) && typeof k === 'number' && k >= 0.03 && k <= 0.9) tall[id] = k;
  return {
    grain: oneOf(s.grain, ['auto', 'day', 'week', 'month'] as const, d.grain), scale: oneOf(s.scale, SCALES, d.scale), axis: oneOf(s.axis, AXIS_SAYS, d.axis),
    on: ids(s.on, MOST_ON) ?? [...d.on], pins: ids(s.pins, MOST_PINS) ?? [...d.pins], by,
    holders: oneOf(s.holders, ['off', 'all', 'old'] as const, d.holders), tint: typeof s.tint === 'number' && s.tint >= 0.15 && s.tint <= 1 ? s.tint : d.tint, ladder: flag(s.ladder, d.ladder),
    measure: typeof s.measure === 'string' && (s.measure === '' || ID.test(s.measure)) ? s.measure : d.measure,
    fold: oneOf(s.fold, ['', ...FOLDS] as const, d.fold),
    turns: flag(s.turns, d.turns), halvings: flag(s.halvings, d.halvings), woke: flag(s.woke, d.woke), stay: flag(s.stay, d.stay),
    compass: { on: flag(q.on, d.compass.on), line: flag(q.line, d.compass.line), rails: flag(q.rails, d.compass.rails), stripes: flag(q.stripes, d.compass.stripes) }, horizon: { on: flag(h.on, d.horizon.on) }, followed: { months: FOLLOWED_MONTHS.find(m => m === f.months) ?? d.followed.months, calm: flag(f.calm, d.followed.calm), starts: oneOf(f.starts, FOLLOWED_STARTS, d.followed.starts) },
    draw: readDrawSettings(s.draw), catches: Object.fromEntries((Object.keys(CATCHES) as (keyof Catches)[]).map(k => [k, flag(c[k], CATCHES[k])])) as unknown as Catches,
    ruler: oneOf(s.ruler, ['growth', 'dollars'] as const, d.ruler), tools, tall, dyed: flag(s.dyed, d.dyed), times: flag(s.times, d.times), gauge: readGaugeLook(s.gauge), tray: flag(s.tray, d.tray),
    market: { shown: readMacroCoin(m.shown) ?? '', live: typeof m.live === 'string' ? m.live.slice(0, 24) : '' }, pairs: Array.isArray(s.pairs) ? [...new Set((s.pairs as unknown[]).flatMap(p => { const c = readMacroCoin(p); return c && partsOf(c)[1] ? [c] : []; }))].slice(0, MOST_PAIRS) : [], bells: readBells(s.bells),
  };
}

/** The settings in use, kept as they change; every listener hears of a change once, after all of it is made. */
export class MacroStore {
  /** The settings as they are drawn with: the person's own, under what is lent. */
  state: MacroSettings;
  #own: MacroSettings; #lent: Partial<MacroSettings> = {};
  readonly #listeners = new Set<(s: MacroSettings, changed: ReadonlySet<keyof MacroSettings>) => void>();
  readonly #storage: Storage | null;
  /** `small`: on a phone, where a first visit starts with less (`ON_A_PHONE`). */
  constructor(storage: Storage | null = safeStorage(), small = false) {
    this.#storage = storage; let saved: unknown = null;
    try { const raw = storage?.getItem(MACRO_KEY); saved = raw ? JSON.parse(raw) : null; } catch { /* kept nothing readable: the defaults */ }
    this.state = this.#own = readMacroSettings(saved ?? (small ? ON_A_PHONE : null));
  }
  subscribe(f: (s: MacroSettings, changed: ReadonlySet<keyof MacroSettings>) => void): () => void { this.#listeners.add(f); return () => { this.#listeners.delete(f); }; }
  /**
   * The bells are one set for every tab of this browser, where all else in here is the look of one: a bell turned on in another tab is on in this one too, and a
   * tab still open from before does not put its old ones back with the next thing that is set in it. Settings kept by a page that knew no bells say nothing of them.
   */
  reread(): void {
    let kept: unknown; try { kept = (JSON.parse(this.#storage?.getItem(MACRO_KEY) ?? 'null') as { bells?: unknown } | null)?.bells; } catch { return; }
    if (!kept) return; const bells = readBells(kept); if (JSON.stringify(bells) !== JSON.stringify(readBells(this.#own.bells))) { this.#own = { ...this.#own, bells }; this.#tell({ ...this.#own, ...this.#lent }, ['bells']); }
  }
  /** What the person sets is theirs: it is kept, and stays when a loan ends. */
  set(patch: Partial<MacroSettings>): void {
    if (!patch.bells) this.reread();
    // Lines drawn for the tour are not taken over with the one that was pressed, and those of one's own that it hid are not lost.
    const lines = this.#lent.on, own = this.#own.on, { on } = patch, mine = on && lines ? { ...patch, on: [...own.filter(id => on.includes(id) || !lines.includes(id)), ...on.filter(id => !own.includes(id) && !lines.includes(id))] } : patch;
    this.#own = { ...this.#own, ...mine }; for (const k of Object.keys(patch) as (keyof MacroSettings)[]) if (k in this.#lent) { const { [k]: _, ...rest } = this.#lent; this.#lent = rest; }
    try { this.#storage?.setItem(MACRO_KEY, JSON.stringify(this.#own)); } catch { /* storage full or switched off: they last as long as the page */ }
    this.#tell({ ...this.#own, ...this.#lent }, Object.keys(patch) as (keyof MacroSettings)[]);
  }
  /**
   * Settings lent for a while, for a scene of the tour: the chart is drawn with them and nothing of them is kept, so a tab closed in the middle opens
   * again as it was. What the person sets meanwhile takes the place of the loan. Null: all of it is given back.
   */
  lend(patch: Partial<MacroSettings> | null): void {
    const was = this.#lent; this.#lent = patch ? { ...was, ...patch } : {}; const next = { ...this.#own, ...this.#lent };
    const keys = [...new Set([...Object.keys(was), ...Object.keys(this.#lent)])].filter(k => JSON.stringify(next[k as keyof MacroSettings]) !== JSON.stringify(this.state[k as keyof MacroSettings])) as (keyof MacroSettings)[]; if (keys.length) this.#tell(next, keys);
  }
  #tell(next: MacroSettings, keys: readonly (keyof MacroSettings)[]): void { this.state = next; const changed = new Set(keys); for (const f of [...this.#listeners]) f(next, changed); }
}
function safeStorage(): Storage | null { try { return window.localStorage; } catch { return null; } }
