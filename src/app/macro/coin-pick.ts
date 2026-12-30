import { el } from '../dom.ts';
import { isHandset } from '../device.ts';
import { t, tc } from '../i18n.ts';
import { heading, note, openPanel } from '../ui.ts';
import { monthWords } from './dates.ts';
import { MACRO_COINS, MARKET_SHARES, MARKET_SUMS, MOST_PAIRS, canDivide, dividedBy, isCoin, isMarket, isShare, isSum, measureOf, nameOf, partsOf, readMacroCoin, type MacroCoin, type Market, type Shown } from './state.ts';

/** What the window asks of the view, and tells it. */
export interface CoinHost {
  coin(): MacroCoin; setCoin(coin: MacroCoin): void | Promise<void>;
  /** Whether this page has the whole market's file, and that of the coins in circulation: what needs them is offered where they are. */
  has?(): Promise<{ readonly market: boolean; readonly cap: boolean }>;
  /** Where the chart begins later than the first of its two has a history: that day, and whose beginning it is. */
  begins?(): { readonly on: number; readonly who: string } | null;
  /** The last pairs made here (state.ts), and to keep others. */
  pairs?(): readonly string[]; keep?(pairs: readonly string[]): void;
}
/** Those most people come for, a press each; under them the last ones made by hand. */
const READY: readonly MacroCoin[] = ['ETH/BTC', 'BTC/USDT.D', 'ETH/USDT.D', 'OTHERS/BTC'];
/** What a coin's share of the whole market has a key for beside the other charts of it, and those that divide most often. */
const BTC_SHARE: MacroCoin = 'BTC/TOTAL', OFTEN: readonly Shown[] = ['BTC', 'ETH', 'USDT.D', 'STABLES.D'];
/** Whether a page with those files can show it. */
const needs = (coin: MacroCoin): { market: boolean; cap: boolean } => ({ market: partsOf(coin).some(x => x !== null && isMarket(x)), cap: measureOf(coin) === 'cap' });

/** The pairs kept: those of `made` first, the last of them before the others, then those there were; none that has a key of its own. */
export function pairsKept(had: readonly string[], made: readonly MacroCoin[]): string[] { return [...new Set([...[...made].reverse(), ...had])].filter(p => { const c = readMacroCoin(p); return c !== null && partsOf(c)[1] !== null && !READY.includes(c) && c !== BTC_SHARE; }).slice(0, MOST_PAIRS); }

/**
 * The window a chart is chosen in. What is shown stands at its head with a sentence that says what it means; then a few ready-made pairs, every coin and the
 * charts of the whole market, and what it is divided by: one row of the usual ones, and a key that unfolds the rest. A press shows it at once and the window
 * stays, so that one pair after another can be looked at. What the page has no file for is not there.
 */
export function openCoins(at: HTMLElement, host: CoinHost): void {
  let has = needs(host.coin()), as = measureOf(host.coin()), open = false; const phone = isHandset(), mine = pairsKept(host.pairs?.() ?? [], []).map(p => readMacroCoin(p)!), left: MacroCoin[] = [];
  const again = (): void => { if (panel.root.isConnected) panel.render(build); };
  const go = (next: MacroCoin): void => { if (next !== host.coin()) void Promise.resolve(host.setCoin(next)).then(again); again(); };
  const key = (name: string, on: boolean, tip: string, press: (() => void) | null): HTMLButtonElement => { const b = el('button', { type: 'button', class: `${on ? 'on' : ''}${name.length > 9 ? ' long' : ''}${press ? '' : ' mc-not'}`, textContent: name, tip, ariaPressed: String(on) }); if (press) b.onclick = press; else b.setAttribute('aria-disabled', 'true'); return b; };
  const build = (_tools: HTMLElement, body: HTMLElement): void => {
    const coin = host.coin(), [one, by] = partsOf(coin), there = (c: MacroCoin): boolean => { const n = needs(c); return (!n.market || has.market) && (!n.cap || has.cap); };
    const show = (c: MacroCoin): string => t('Show {pair}', { pair: nameOf(c) }), grid = (...keys: HTMLElement[]): HTMLElement => el('div', { class: 'mc-picks' }, ...keys), spaced = (c: MacroCoin): string => nameOf(c).replace(/ ?\/ ?/, ' / ');
    // The three sums on a row of their own, the shares under them.
    const market = (shares: readonly HTMLElement[], sums: readonly HTMLElement[]): HTMLElement => el('div', { class: `mc-picks mc-market${shares.length < 4 ? ' mc-shares-3' : ''}` }, ...sums, ...shares);
    // A coin or a chart of the whole market is shown by itself, whatever was divided before (Karl, 2026-12-30: "there seems to be no way to unselect the others/BTC");
    // what it is divided by is chosen after it, and a key that is lit, pressed again, lets go of it.
    const plain = dividedBy(one, null, as), first = (x: Shown): HTMLElement => { const next = dividedBy(x, null, as); return key(x, x === one, isMarket(x) ? meansOf(x) : show(next), () => go(next)); };
    const under = (x: Shown): HTMLElement => { const next = x === by ? plain : dividedBy(one, x, as); return !canDivide(one, x) ? key(x, false, x === one ? t('Already selected above') : t('A market share is already divided by the whole market'), null) : key(x, x === by, show(next), () => go(next)); };
    const swap = by !== null && canDivide(by, one) && dividedBy(by, one, as), turn = swap && there(swap) ? key(t('Swap'), false, show(swap), () => go(swap)) : null, begins = host.begins?.() ?? null;
    const pair = (p: MacroCoin): HTMLElement => p === coin ? key(spaced(p), true, show(plain), () => { go(plain); }) : key(spaced(p), false, show(p), () => { left.push(coin); as = measureOf(p); go(p); }), own = mine.filter(there);
    // A coin over a sum of market values counts by its market cap whatever is set, so the switch stands there and stays.
    const held = isCoin(one) && by !== null && isSum(by), cap = held || as === 'cap', count = (to: typeof as, name: string, tip: string): HTMLElement => key(name, cap === (to === 'cap'), tip, held ? null : () => { as = to; go(dividedBy(one, by, as)); });
    const why = t('Market share is always calculated from market caps'), measure = has.cap ? el('div', { class: 'seg mc-counts', role: 'group' }, count('price', t('Price'), held ? why : t('What one coin costs')), count('cap', t('Market cap'), held ? why : t('Price times the number of coins in circulation'))) : null;
    const usual: readonly Shown[] = OFTEN.filter(x => isCoin(x) || has.market), rare = by !== null && !usual.includes(by), all = key(`${rare ? by : t('All')} ${open ? '▴' : '▾'}`, rare, t('All coins and the whole market'), () => { open = !open; again(); }); all.setAttribute('aria-expanded', String(open));
    // A coin's share of the whole has a name of its own, and beside it what it is made of.
    const alone = (x: Shown): string => nameOf(dividedBy(x, null, measureOf(coin))), whole = isCoin(one) && by === 'TOTAL';
    body.append(el('div', { class: 'mc-pair' }, el('b', { textContent: whole ? nameOf(coin) : alone(one) }), ...(whole ? [el('small', { textContent: `${alone(one)} / ${by}` })] : by !== null || !isShare(one) ? [el('span', { textContent: '/' }), el('b', { textContent: by === null ? 'USD' : alone(by) })] : []), ...(turn ? [turn] : [])), note(meansOf(coin)),
      ...(begins ? [el('p', { class: 'mc-begins', textContent: t('From {month}, when {coin} data starts', { month: monthWords(begins.on), coin: begins.who }) })] : []),
      heading(t('Ready-made ratios')), el('div', { class: 'mc-picks mc-made' }, ...READY.filter(there).map(pair)), ...(own.length ? [el('div', { class: 'mc-yours' }, el('span', { textContent: t('Recently used') }), ...own.map(pair))] : []),
      measure ? el('div', { class: 'mc-headed' }, heading(tc('Coin', 'the heading over the keys of the coins')), measure) : heading(tc('Coin', 'the heading over the keys of the coins')), grid(...MACRO_COINS.map(first)),
      ...(has.market ? [heading(t('Whole market')), market([...(has.cap ? [key(nameOf(BTC_SHARE), coin === BTC_SHARE, meansOf(BTC_SHARE), () => go(BTC_SHARE))] : []), ...MARKET_SHARES.map(first)], MARKET_SUMS.map(first))] : []),
      heading(t('Divided by')), el('div', { class: 'mc-picks mc-by-row' }, key(isShare(one) ? tc('None', 'what a chart is divided by') : 'USD', by === null, show(plain), () => go(plain)), ...usual.map(under), all),
      ...(open ? [grid(...MACRO_COINS.map(under)), ...(has.market ? [el('div', { class: 'mc-ruled' }), market(MARKET_SHARES.map(under), MARKET_SUMS.map(under))] : [])] : []));
  };
  const panel = openPanel(at, { title: t('Coins and pairs'), width: 372, align: 'left', stays: !phone, onClose: () => { const was = host.pairs?.() ?? [], now = pairsKept(was, [...left, host.coin()]); if (now.join() !== was.join()) host.keep?.(now); } }, build);
  void host.has?.().then(files => { if (files.market !== has.market || files.cap !== has.cap) { has = files; again(); } });
}

/** A share by what it is a share of, for the middle of a sentence. */
const whose = (x: Shown): string => x === 'STABLES.D' ? t('USDT, USDC and DAI') : x.replace(/\.D$/, '');
/** What the whole market's own charts show, for someone who has never met their names. */
const MEANS: Readonly<Record<Market, () => string>> = {
  'TOTAL': () => t('Total value of the 125 largest coins.'),
  'TOTALES': () => t('Total value of the 125 largest coins, excluding stablecoins.'),
  'OTHERS': () => t('Total value of the 125 largest coins, excluding the ten largest.'),
  'OTHERS.D': () => t('Percentage of the whole market’s value outside the ten largest coins.'),
  'USDT.D': () => t('Percentage of the whole market’s value made up by {coin}.', { coin: whose('USDT.D') }),
  'STABLES.D': () => t('Percentage of the whole market’s value made up by {coin}.', { coin: whose('STABLES.D') }),
};
/** What a chart shows and what it means when its line rises, in a sentence or two. */
export function meansOf(chart: MacroCoin): string {
  const [one, by] = partsOf(chart), cap = measureOf(chart) === 'cap';
  if (by === null) return isMarket(one) ? MEANS[one]() : cap ? t('Total value of all {coin} in circulation, in dollars.', { coin: one }) : t('What one {coin} costs in dollars. Choose a coin under “Divided by” to see which of the two is doing better.', { coin: one });
  if (isCoin(one) && by === 'TOTAL') return t('Percentage of the whole market’s value made up by {coin}.', { coin: one });
  if (isCoin(one) && isShare(by)) return cap ? t('{coin}’s market cap divided by the market share of {by}. A higher market cap lifts the line, while a larger market share for {by} pulls it down.', { coin: one, by: whose(by) }) : t('{coin}’s price divided by the market share of {by}. A higher price lifts the line, while a larger market share for {by} pulls it down.', { coin: one, by: whose(by) });
  if (isCoin(one) && isCoin(by)) return cap ? t('{coin}’s market cap divided by {by}’s market cap. When the line rises, {coin} is gaining against {by}.', { coin: one, by }) : t('How many {by} one {coin} costs. When the line rises, {coin} is doing better than {by}.', { coin: one, by });
  if (isSum(one) && isCoin(by) && !cap) return t('The value of {coin}, measured in {by}. When the line rises, {coin} is gaining against {by}.', { coin: one, by });
  return t('{coin} divided by {by}. When the line rises, {coin} is gaining against {by}.', { coin: one, by });
}
