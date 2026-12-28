import { el } from '../dom.ts';
import { isHandset } from '../device.ts';
import { t } from '../i18n.ts';
import { heading, note, openPanel } from '../ui.ts';
import { MACRO_COINS, dividedBy, partsOf, type Coin, type MacroCoin } from './state.ts';

/**
 * The window a coin is chosen in: every coin with a history, and under them what it is divided by. A press shows it at once and the window stays, so that
 * one pair after another can be looked at. What the pair on the chart means stands over them in a sentence.
 */
export function openCoins(at: HTMLElement, host: { coin(): MacroCoin; setCoin(coin: MacroCoin): void }): void {
  const build = (_tools: HTMLElement, body: HTMLElement): void => {
    const [one, by] = partsOf(host.coin()), go = (next: MacroCoin): void => { if (next !== host.coin()) host.setCoin(next); panel.render(build); };
    const key = (name: string, on: boolean, tip: string, next: MacroCoin): HTMLButtonElement => { const b = el('button', { type: 'button', class: on ? 'on' : '', textContent: name, tip, ariaPressed: String(on) }); b.onclick = () => go(next); return b; };
    const swap = by && key(t('Swap'), false, t('Show {pair}', { pair: `${by}/${one}` }), dividedBy(by, one));
    const over = MACRO_COINS.map(c => key(c, c === one, t('Show {pair}', { pair: dividedBy(c, by) }), c === by ? c : dividedBy(c, by)));
    const under = [key('USD', by === null, t('The price in dollars'), one), ...MACRO_COINS.filter((c): c is Coin => c !== one).map(c => key(c, c === by, t('Show {pair}', { pair: `${one}/${c}` }), dividedBy(one, c)))];
    body.append(el('div', { class: 'mc-pair' }, el('b', { textContent: one }), el('span', { textContent: '/' }), el('b', { textContent: by ?? 'USD' }), ...(swap ? [swap] : [])),
      note(by ? t('How many {by} one {coin} costs. When the line rises, {coin} is doing better than {by}.', { coin: one, by }) : t('What one {coin} costs in dollars. Choose a coin under “Divided by” to see which of the two is doing better.', { coin: one })),
      heading(t('Coin')), el('div', { class: 'mc-picks' }, ...over), heading(t('Divided by')), el('div', { class: 'mc-picks' }, ...under));
  };
  const panel = openPanel(at, { title: t('Coins and pairs'), width: 372, align: 'left', stays: !isHandset() }, build);
}
