import type { Figures } from './bells.ts';
import { DAY, type Days } from './candles.ts';
import type { Input } from './catalog.ts';
import { onDays, type ChainSeries } from './data.ts';
import { loadChain, loadPrices, newerChain, newerDays } from './load.ts';
import { lastOf, standing } from './math.ts';
import { VOTERS, spokenTo, together } from './together.ts';

/** What the bells are judged by (bells.ts) apart from any view, for the ringing (bell-watch.ts), from the histories the view draws. On the chart they are judged by what it holds. */

/** How many of these days are over: only a finished one can ring. */
export const finished = (days: Pick<Days, 'n' | 'from'>, now: number): number => Math.max(0, Math.min(days.n, Math.floor((now - days.from) / DAY)));
/**
 * How many days the chain's figures are complete for. A file's days are all over; what its source has added since ends with a day still under way, whose
 * figures change with every block, so that one is not counted. A series that stopped coming holds nobody up, as in the reading itself.
 */
export function completeTo(files: readonly ChainSeries[], newest: readonly ChainSeries[], from: number): number {
  if (!files.length) return Infinity; const last = (s: ChainSeries): number => Math.round((s.from - from) / DAY) + (lastOf(s.data)?.i ?? -1);
  return spokenTo(files.map((s, k) => Math.max(last(s), last(newest[k]!) - 1))) + 1;
}

const pause = (): Promise<void> => new Promise(done => setTimeout(done, 0));
/**
 * The reading of all signals up to the last finished day, whatever the view shows or whether it is there at all; null where a history could not be had. The
 * page's own files are fetched once, their newest days asked of their sources as the view does, and the signals worked out one at a time, with a pause after
 * each for the page to draw.
 */
export async function figuresOf(now: () => number = Date.now): Promise<Figures | null> {
  const file = await loadPrices('BTC'); if (!file) return null;
  const [days, files] = await Promise.all([newerDays('BTC', file.days), Promise.all([...new Set(VOTERS.flatMap(i => i.chain))].map(loadChain))]), held = files.flatMap(s => s ? [s] : []); if (held.length < files.length) return null;
  const newest = await newerChain(held), laid = new Map(newest.map(s => [s.id, onDays(s, days)])), input: Input = { days, chain: id => laid.get(id)! }, places = new Map<string, Float64Array>();
  for (const i of VOTERS) { places.set(i.id, standing(i.make(input).read)); await pause(); }
  return { from: days.from, n: Math.min(finished(days, now()), completeTo(held, newest, days.from)), read: together(days.n, id => places.get(id))?.read ?? null };
}
