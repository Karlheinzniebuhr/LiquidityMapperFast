import type { MacroCoin } from './state.ts';

/** What the page's address says of the Macro view: that it is on (`view=macro`), and the chart in it (`market=BTC/USDT.D`), so that a link and a reload open the same one. */
export const VIEW_PARAM = 'view', MARKET_PARAM = 'market';
/** The address with the view on, and the chart in it where that is told, or with nothing of either. Pure; tests/macro-state.test.mts. */
export function addressed(href: string, macro: boolean, coin?: MacroCoin): string {
  const url = new URL(href), q = url.searchParams; if (macro) q.set(VIEW_PARAM, 'macro'); else { q.delete(VIEW_PARAM); q.delete(MARKET_PARAM); } if (macro && coin) q.set(MARKET_PARAM, coin);
  // A stroke may stand in a query as it is, and the pair is read more easily so.
  return url.href.replace(new RegExp(`([?&]${MARKET_PARAM}=[^&#]*?)%2F`), '$1/');
}
export function address(macro: boolean, coin?: MacroCoin): void { const href = addressed(location.href, macro, coin); if (href !== location.href) window.history.replaceState(window.history.state, '', href); }
