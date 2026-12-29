import type { Kernels } from '../kernels.ts';
import type { LevelsFrame } from '../wire.ts';
import { inCoins } from '../units.ts';
import { coverage, groupInUnit, type Grouped } from './levels-data.ts';
import { STRETCHES, partWithin, type Side, type Stretch } from './book-steps.ts';

/** What the order book's views read of a frame (2026-12-28), in the page's units: every figure any of them says comes from here, so two views never say two figures for one thing. */
export interface BookSource { kernels: Kernels; frame: LevelsFrame; ids: string[]; mark: number }

/** The books' two sides on the grid of `base` steps from bin `lo` to `hi`. The bounds stand inside their bins, so that no rounding moves them to the next. */
export function onGrid(s: BookSource, base: number, lo: number, hi: number): { bid: Side; ask: Side; said: Grouped } {
  const said = groupInUnit(s.kernels, s.frame, s.ids, base, (lo + 0.25) * base, (hi - 0.25) * base, inCoins());
  return { bid: { values: said.totalBid, bin0: said.bin0 }, ask: { values: said.totalAsk, bin0: said.bin0 }, said };
}

/** The distances sizes are summed out to, as shares of the price: the stretches every view compares, and the Summary's last. */
export const EDGES: readonly number[] = [...STRETCHES, 0.05];
/** What a book holds on each side out to each of the edges. */
interface Sums { bid: Float64Array; ask: Float64Array }
type Book = LevelsFrame['books'][number];
const held = new WeakMap<Book, { mark: number; coins: boolean; sums: Sums }>();
/** One side's sums. A level inside an edge counts whole from the first edge that holds it (nearly every one does); only a band that an edge cuts is parted. */
function sumSide(side: Book['bids'], mark: number, coins: boolean, ask: boolean): Float64Array {
  const { lo, hi, usd } = side, n = EDGES.length, at = new Float64Array(n), whole = new Float64Array(n), out = new Float64Array(n);
  for (let k = 0; k < n; k++) at[k] = mark * (ask ? 1 + EDGES[k]! : 1 - EDGES[k]!);
  const last = at[n - 1]!;
  for (let i = 0; i < usd.length; i++) {
    const a = lo[i]!, b = hi[i]!; if (ask ? a > last : b < last) continue;
    const size = !coins ? usd[i]! : a + b > 0 ? 2 * usd[i]! / (a + b) : 0; let k = 0;
    while (k < n && (ask ? b > at[k]! : a < at[k]!)) { if (a < b && (ask ? a <= at[k]! : b >= at[k]!)) out[k]! += size * partWithin(a, b, at[k]!, ask); k++; }
    if (k < n) whole[k]! += size;
  }
  let sum = 0; for (let k = 0; k < n; k++) { sum += whole[k]!; out[k]! += sum; }
  return out;
}
/** One book's sums at this price, from its own levels: no grid, so no edge falls between two rows. Kept until the price or the book is another. */
function sumsOf(book: Book, mark: number, coins: boolean): Sums {
  const was = held.get(book); if (was && was.mark === mark && was.coins === coins) return was.sums;
  const sums = { bid: sumSide(book.bids, mark, coins, false), ask: sumSide(book.asks, mark, coins, true) }; held.set(book, { mark, coins, sums }); return sums;
}
const booksOf = (s: Omit<BookSource, 'kernels'>, id?: string): Book[] => (id === undefined ? s.ids : [id]).map(q => s.frame.books.find(b => b.id === q)).filter((b): b is Book => b !== undefined);
/** Both sides by stretch, out to the edges `to` (some of `EDGES`, rising); `id`: one exchange's. */
export function stretches(s: Omit<BookSource, 'kernels'>, to: readonly number[] = STRETCHES, id?: string): Stretch[] {
  const all = booksOf(s, id).map(b => sumsOf(b, s.mark, inCoins())), sum = (k: number, ask: boolean): number => all.reduce((n, q) => n + (ask ? q.ask : q.bid)[k]!, 0); let from = 0, b0 = 0, a0 = 0;
  return to.map(share => { const k = EDGES.indexOf(share), b = sum(k, false), a = sum(k, true), r = { from, to: share, bid: Math.max(0, b - b0), ask: Math.max(0, a - a0) }; from = share; b0 = b; a0 = a; return r; });
}
/** What each side holds out to `share`, one of `EDGES`; `id`: one exchange's. */
export function within(s: Omit<BookSource, 'kernels'>, share: number, id?: string): { bid: number; ask: number } { const [r] = stretches(s, [share], id); return { bid: r!.bid, ask: r!.ask }; }
/** What each exchange holds out to `share` on the two sides, the largest first. */
export const byExchange = (s: Omit<BookSource, 'kernels'>, share: number): { id: string; bid: number; ask: number }[] =>
  booksOf(s).map(b => ({ id: b.id, ...within(s, share, b.id) })).filter(q => q.bid + q.ask > 0).sort((a, b) => b.bid + b.ask - a.bid - a.ask);
/** How far from the price the books list anything, as a share of it: the deepest of them on its deeper side. */
export function covered(s: Omit<BookSource, 'kernels'>): number {
  let far = 0;
  for (const b of booksOf(s)) { const c = coverage(b, s.mark); if (c) far = Math.max(far, c.hi / s.mark - 1, 1 - c.lo / s.mark); }
  return far;
}
