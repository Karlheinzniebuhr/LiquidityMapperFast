import { MACRO_COINS } from '../macro/coins.ts';

/**
 * What a script reads of the daily histories the page holds, by name: the Macro view's indicators (`macro("mvrvz")`) and the coins' own days
 * (`coin("ETH", "high")`). The names are the script language's own words, so they are written out here, apart from the view's code, and never
 * change once they are out; tests/script-daily.test.mts holds them to the view's catalogue. Pure: the worker, the page and the reference
 * read the same table.
 */

/** One name: what it is, in English, for the reference; whether only Bitcoin has it; and, for a line over the price, that it is in dollars. */
export interface MacroName { readonly is: string; readonly btc?: true; readonly line?: true }
const line = (is: string, btc?: true): MacroName => ({ is, line: true, ...(btc ? { btc } : {}) }), strip = (is: string, btc?: true): MacroName => ({ is, ...(btc ? { btc } : {}) });

export const MACRO_NAMES: Readonly<Record<string, MacroName>> = {
  sma200w: line('200-week average'), sma200d: line('200-day average'), mayer: strip('Mayer Multiple'),
  bmsb: line('Bull-market support band: the 20-week average'), bmsb2: line('Bull-market support band: the 21-week exponential average'),
  golden: line('Golden Ratio Multiplier: the 350-day average'), ma2y: line('Two-year multiplier: the two-year average'),
  picycle: line('Pi Cycle Top: the 111-day average'), picycle2: line('Pi Cycle Top: twice the 350-day average'),
  rsiw: strip('Weekly RSI, 0 to 100'), rsim: strip('Monthly RSI, 0 to 100'), fall: strip('Fall from the high: -0.5 is half of it'), swing: strip('Yearly volatility: 0.6 is 60 % a year'), pace: strip('Four-year growth: 0.3 is 30 % a year'),
  realized: line('Realized price', true), median: line('Median cost', true), sthcost: line('Cost of recent buyers', true), lthcost: line('Cost of long-term holders', true), tmm: line('True market mean', true),
  active: line('Active price', true), vaulted: line('Vaulted price', true), cointime: line('Cointime price', true), balanced: line('Balanced price', true), delta: line('Delta price', true), cvdd: line('Value of days destroyed', true), terminal: line('Terminal price', true),
  mvrv: strip('Market value to realized value', true), mvrvz: strip('MVRV Z-score', true), nupl: strip('Net unrealized profit and loss: 0.5 is half of the market value', true), lossshare: strip('Coins at a loss: 0.4 is 40 % of all coins', true),
  sth: strip('Recent buyers’ profit: the price over their cost', true), lthmvrv: strip('Long-term holders’ profit: the price over their cost', true), aviv: strip('Active value to investor value', true),
  woke: strip('Old coins moving: coins untouched for five years or more that moved in 30 days', true), lth: strip('Coins held long-term: 0.7 is 70 % of all coins', true),
  sopr: strip('Profit on coins that move', true), sthsopr: strip('Profit on coins recent buyers move', true), lthsopr: strip('Profit on coins long-term holders move', true),
  taken: strip('Gains against losses taken over 30 days: 0.8 is 80 % gains', true), liveliness: strip('Liveliness', true), cdd: strip('Holding time ended: days per existing coin over 30 days', true),
  reserve: strip('Reserve Risk', true), rhodl: strip('RHODL Ratio', true), exhaust: strip('Seller exhaustion', true), whales: strip('Coins at the largest addresses, as a share', true), small: strip('Coins at small addresses, as a share', true),
  nvt: strip('NVT Signal', true), exposed: strip('Coins with a known key, as a share', true),
  thermo: line('Thermocap', true), puell: strip('Puell Multiple', true), hash: strip('Hash Ribbons: the 30-day over the 60-day average', true), hashrate: strip('Computing power, hashes per second over 14 days', true), hashprice: strip('Pay for computing power: dollars a day per petahash per second', true), fees: strip('Fees in miners’ pay over 30 days, as a share', true),
  power: line('Power law', true), power2: line('Power law: its floor', true), floors: line('Power-law floors: the one by Mooij', true), floors2: line('Power-law floors: the one by Sminston', true), rainbow: line('Rainbow: its lowest band', true), s2f: line('Stock-to-flow', true), ahr999: strip('AHR999 index', true),
};

/** The plain daily figures some of them are made from, for a script that adds them up its own way: the chain's series behind each name. */
export const MACRO_FIGURES: Readonly<Record<string, { readonly is: string; readonly series: string }>> = {
  supply: { is: 'Coins in circulation', series: 'circulating_supply' },
  profits: { is: 'Gains taken that day, in dollars, by coins that moved above their cost', series: 'realized_profit_sum_24h' },
  losses: { is: 'Losses taken that day, in dollars, by coins that moved below their cost', series: 'realized_loss_sum_24h' },
  coindays: { is: 'Holding time ended that day, in coin days', series: 'coindays_destroyed' },
  minerpay: { is: 'What miners were paid that day, in dollars: new coins and fees', series: 'coinbase_usd' },
  feespaid: { is: 'Fees paid that day, in dollars', series: 'fees_usd' },
};

/** The page's own Compass, which its service works out and hands over day by day, for Bitcoin alone. */
export const COMPASS_NAMES: Readonly<Record<string, { readonly is: string }>> = {
  compass: { is: 'Compass: the price over its balance price, 1 is balance' },
  compasszone: { is: 'Compass zone: 0 Deep value, 1 Value, 2 Value watch, 3 Balanced, 4 Risk watch, 5 Cycle risk, 6 Extreme risk' },
};

export const COIN_FIELDS = ['open', 'high', 'low', 'close'] as const;
export type CoinField = (typeof COIN_FIELDS)[number];
export const DAILY_COINS: readonly string[] = MACRO_COINS;

/** One daily history a script reads. `key` is what the page answers it under (`BarInputs.daily`). */
export type DailyRef = { readonly key: string; readonly of: 'macro'; readonly name: string } | { readonly key: string; readonly of: 'coin'; readonly coin: string; readonly field: CoinField };

const known = (name: string): boolean => [MACRO_NAMES, MACRO_FIGURES, COMPASS_NAMES].some(of => Object.prototype.hasOwnProperty.call(of, name));
/** The history a name stands for, however its letters are written, or null for none. */
export function macroRef(name: string): DailyRef | null { const n = name.trim().toLowerCase(); return known(n) ? { key: `macro ${n}`, of: 'macro', name: n } : null; }
export function coinRef(coin: string, field = 'close'): DailyRef | null {
  const c = coin.trim().toUpperCase(), f = field.trim().toLowerCase();
  return DAILY_COINS.includes(c) && (COIN_FIELDS as readonly string[]).includes(f) ? { key: `coin ${c} ${f}`, of: 'coin', coin: c, field: f as CoinField } : null;
}
/** Whether only Bitcoin has what a name stands for. */
export const btcOnly = (name: string): boolean => !!MACRO_NAMES[name]?.btc || name in MACRO_FIGURES || name in COMPASS_NAMES;

/** How many letters must change to make one word of the other. */
function apart(a: string, b: string): number {
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) { const next = [i]; for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j]! + 1, next[j - 1]! + 1, row[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1)); row = next; }
  return row[b.length]!;
}
/** The names nearest to one that is none: by its letters, or by a word of what it is ("realised price"), the nearest first. */
export function nearest(said: string, most = 3): string[] {
  const plain = (s: string): string => s.toLowerCase().replace(/[^a-z0-9]/g, ''), want = plain(said).slice(0, 40); if (!want) return [];
  const all = [...Object.entries(MACRO_NAMES), ...Object.entries(MACRO_FIGURES), ...Object.entries(COMPASS_NAMES)].map(([name, { is }], i) => {
    const title = plain(is.split(':')[0]!), far = Math.min(apart(want, name), title.includes(want) || want.includes(name) && name.length > 2 ? 1 : Infinity, apart(want, title)); return { name, far, i };
  });
  return all.filter(x => x.far <= Math.max(2, want.length / 2)).sort((a, b) => a.far - b.far || a.i - b.i).slice(0, most).map(x => x.name);
}

/**
 * Daily histories laid on candles: which day each candle reads. A candle of a day or longer reads its own last day; a shorter one the last day
 * that had ended when it began, so nothing is read before it was known. `from`: the first day's start; the day under way counts as one that has
 * not ended. Answers each candle's place among the days, -1 before the first.
 */
export function daysOfCandles(time: ArrayLike<number>, tf: number, from: number, days: number): Int32Array {
  const DAY = 86_400_000, out = new Int32Array(time.length);
  for (let i = 0; i < out.length; i++) { const at = Math.floor(((tf < DAY ? time[i]! - DAY : time[i]! + tf - DAY) - from) / DAY); out[i] = at < 0 ? -1 : Math.min(at, days - 1); }
  return out;
}
/** Those days' values, one a candle: where a day's figure is not out yet, the last one known, a few days back at most. */
export function onCandles(days: ArrayLike<number>, at: Int32Array, back = 10): Float64Array {
  const out = new Float64Array(at.length).fill(NaN);
  for (let i = 0; i < out.length; i++) { let d = at[i]!; if (d < 0) continue; if (d >= days.length - back) for (let k = d; k >= 0 && k >= d - back; k--) if (Number.isFinite(days[k]!)) { d = k; break; } out[i] = days[d]!; }
  return out;
}

/** Whether a script reads what no daily history holds: who bought and who sold, liquidations, changes of open interest, the order book. */
export const readsLive = (a: { readonly inputs: ReadonlySet<string> }): boolean => ['vbuy', 'vsell', 'recorded', 'lbuy', 'lsell', 'oichg', 'depth', 'standing'].some(k => a.inputs.has(k));
