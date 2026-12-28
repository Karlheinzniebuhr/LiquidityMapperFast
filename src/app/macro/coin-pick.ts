import { el } from '../dom.ts';
import { isHandset } from '../device.ts';
import { t } from '../i18n.ts';
import { heading, note, openPanel } from '../ui.ts';
import { monthWords } from './dates.ts';
import { MACRO_COINS, MARKETS, MARKET_SUMS, MOST_PAIRS, canDivide, dividedBy, isCoin, isMarket, isShare, isSum, measureOf, nameOf, partsOf, readMacroCoin, type MacroCoin, type Market, type Shown } from './state.ts';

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
const BTC_SHARE: MacroCoin = 'BTC/TOTAL', OFTEN: readonly Shown[] = ['BTC', 'ETH', 'USDT.D'];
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
  const key = (name: string, on: boolean, tip: string, press: (() => void) | null): HTMLButtonElement => { const b = el('button', { type: 'button', class: `${on ? 'on' : ''}${name.length > (name.includes('/') ? 15 : 9) ? ' longest' : name.length > 7 ? ' long' : ''}${press ? '' : ' mc-not'}`, textContent: name, tip, ariaPressed: String(on) }); if (press) b.onclick = press; else b.setAttribute('aria-disabled', 'true'); return b; };
  const build = (_tools: HTMLElement, body: HTMLElement): void => {
    const coin = host.coin(), [one, by] = partsOf(coin), there = (c: MacroCoin): boolean => { const n = needs(c); return (!n.market || has.market) && (!n.cap || has.cap); };
    const show = (c: MacroCoin): string => t('Show {pair}', { pair: nameOf(c) }), grid = (...keys: HTMLElement[]): HTMLElement => el('div', { class: 'mc-picks' }, ...keys), spaced = (c: MacroCoin): string => nameOf(c).replace('/', ' / ');
    // The first of the two: what it was divided by stays where it can.
    const first = (x: Shown): HTMLElement => { const next = dividedBy(x, by, as); return key(x, x === one, isMarket(x) ? meansOf(x) : show(next), () => go(next)); };
    const under = (x: Shown): HTMLElement => { const next = dividedBy(one, x, as); return !canDivide(one, x) ? key(x, false, x === one ? t('It is the first of the two') : t('A share is already divided by the whole market'), null) : key(x, x === by, show(next), () => go(next)); };
    const swap = by !== null && canDivide(by, one) && dividedBy(by, one, as), turn = swap && there(swap) ? key(t('Swap'), false, show(swap), () => go(swap)) : null, begins = host.begins?.() ?? null;
    const made = [...READY, ...mine].filter(there).map(p => key(spaced(p), p === coin, show(p), () => { left.push(coin); as = measureOf(p); go(p); }));
    // A coin over a sum of market values counts by its market cap whatever is set, so the switch stands there and stays.
    const held = isCoin(one) && by !== null && isSum(by), cap = held || as === 'cap', count = (to: typeof as, name: string, tip: string): HTMLElement => key(name, cap === (to === 'cap'), tip, held ? null : () => { as = to; go(dividedBy(one, by, as)); });
    const why = t('A share of the market is worked out from market caps'), measure = has.cap ? el('div', { class: 'seg mc-counts', role: 'group' }, count('price', t('Price'), held ? why : t('What one coin costs')), count('cap', t('Market cap'), held ? why : t('Price times the coins in circulation'))) : null;
    const usual: readonly Shown[] = [...OFTEN, ...(phone ? ['STABLES.D' as const] : [])].filter(x => isCoin(x) || has.market), rare = by !== null && !usual.includes(by), all = key(`${rare ? by : t('All')} ${open ? '▴' : '▾'}`, rare, t('Every coin, and the whole market'), () => { open = !open; again(); }); all.setAttribute('aria-expanded', String(open));
    body.append(el('div', { class: 'mc-pair' }, el('b', { textContent: one }), ...(by !== null || !isShare(one) ? [el('span', { textContent: '/' }), el('b', { textContent: by ?? 'USD' })] : []), ...(turn ? [turn] : [])), note(meansOf(coin)),
      ...(begins ? [el('p', { class: 'mc-begins', textContent: t('From {month}, where {coin} begins', { month: monthWords(begins.on), coin: begins.who }) })] : []),
      heading(t('Ready-made')), el('div', { class: 'mc-picks mc-made' }, ...made),
      measure ? el('div', { class: 'mc-headed' }, heading(t('Coin')), measure) : heading(t('Coin')), grid(...MACRO_COINS.map(first)),
      ...(has.market ? [heading(t('Whole market')), grid(...MARKET_SUMS.map(first), ...(has.cap ? [key('BTC.D', coin === BTC_SHARE, meansOf(BTC_SHARE), () => go(BTC_SHARE))] : []), ...MARKETS.filter(isShare).map(first))] : []),
      heading(t('Divided by')), grid(key(isShare(one) ? t('None') : 'USD', by === null, show(dividedBy(one, null, as)), () => go(dividedBy(one, null, as))), ...usual.map(under), all),
      ...(open ? [grid(...MACRO_COINS.map(under)), ...(has.market ? [el('div', { class: 'mc-ruled' }), grid(...MARKETS.map(under))] : [])] : []));
  };
  const panel = openPanel(at, { title: t('Coins and pairs'), width: 372, align: 'left', stays: !phone, onClose: () => { const was = host.pairs?.() ?? [], now = pairsKept(was, [...left, host.coin()]); if (now.join() !== was.join()) host.keep?.(now); } }, build);
  void host.has?.().then(files => { if (files.market !== has.market || files.cap !== has.cap) { has = files; again(); } });
}

/** A share by what it is a share of, for the middle of a sentence. */
const whose = (x: Shown): string => x === 'STABLES.D' ? t('USDT, USDC and DAI') : x.replace(/\.D$/, '');
/** What the whole market's own charts show, for someone who has never met their names. */
const MEANS: Readonly<Record<Market, () => string>> = {
  'TOTAL': () => t('What the 125 largest coins are worth together.'),
  'TOTALES': () => t('What the 125 largest coins are worth together, without the stablecoins.'),
  'OTHERS': () => t('What the 125 largest coins are worth together, without the ten largest.'),
  'OTHERS.D': () => t('How much of the whole market’s value is outside the ten largest coins, in per cent.'),
  'USDT.D': () => t('How much of the whole market’s value is {coin}, in per cent.', { coin: whose('USDT.D') }),
  'STABLES.D': () => t('How much of the whole market’s value is {coin}, in per cent.', { coin: whose('STABLES.D') }),
};
/** What a chart shows and what it means when its line rises, in a sentence or two. */
export function meansOf(chart: MacroCoin): string {
  const [one, by] = partsOf(chart), cap = measureOf(chart) === 'cap';
  if (by === null) return isMarket(one) ? MEANS[one]() : cap ? t('What all {coin} in circulation is worth, in dollars.', { coin: one }) : t('What one {coin} costs in dollars. Choose a coin under “Divided by” to see which of the two is doing better.', { coin: one });
  if (isCoin(one) && by === 'TOTAL') return t('How much of the whole market’s value is {coin}, in per cent.', { coin: one });
  if (isCoin(one) && isShare(by)) return cap ? t('{coin}’s market cap divided by the market share of {by}. A higher market cap lifts the line, a larger share of {by} pulls it down.', { coin: one, by: whose(by) }) : t('{coin}’s price divided by the market share of {by}. A higher price lifts the line, a larger share of {by} pulls it down.', { coin: one, by: whose(by) });
  if (isCoin(one) && isCoin(by)) return cap ? t('What all {coin} is worth against all {by}. When the line rises, {coin} is gaining on {by}.', { coin: one, by }) : t('How many {by} one {coin} costs. When the line rises, {coin} is doing better than {by}.', { coin: one, by });
  if (isSum(one) && isCoin(by) && !cap) return t('What {coin} is worth, counted in {by}. When the line rises, {coin} is doing better than {by}.', { coin: one, by });
  return t('{coin} divided by {by}. When the line rises, {coin} is growing faster than {by}.', { coin: one, by });
}
