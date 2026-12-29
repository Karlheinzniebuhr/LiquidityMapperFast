/**
 * The walls of the order book: the few rows that hold far more than the rows around them. They are what stands out of a book (2026-12-24: every
 * row was drawn alike and the eye had to find them), so they are few, they are judged against their own neighbourhood and not against the largest
 * order in view, and one that is a wall stays one until it clearly no longer is (orders of this size flicker by the second). Pure.
 */

/**
 * A wall holds this many times what is usual around it (`hold`: to stay one), and this share of the largest in view of its side. Usual is the middle one of
 * the rows within `near` of it, or of the closest ones (`close`) where that is more: by the price every row is large, and a row of that slope is no wall.
 */
export const WALL = Object.freeze({ times: 1.6, hold: 1.35, share: 0.4, holdShare: 0.33, near: 8, close: 3, most: 3, keeps: 1.15 });

/** What is usual around row `i` of `values`: the middle one of the rows within `near` of it, itself left out (`lo` to `hi`: the rows of its side). Empty rows count: a book of single orders has no usual size. */
export function usualAround(values: ArrayLike<number>, i: number, lo: number, hi: number, near: number = WALL.near): number {
  const around: number[] = [];
  for (let k = Math.max(lo, i - near); k <= Math.min(hi, i + near); k++) if (k !== i) around.push(values[k] ?? 0);
  if (!around.length) return 0;
  around.sort((a, b) => a - b);
  return around.length % 2 ? around[around.length >> 1]! : (around[(around.length >> 1) - 1]! + around[around.length >> 1]!) / 2;
}

export interface Wall { /** The row's bin. */ bin: number; /** How many times the usual row around it; Infinity where the rows around it are empty. */ times: number }

const alike = (a: number, b: number | undefined): boolean => b !== undefined && Math.abs(a - b) <= a * 1e-6;

/**
 * The walls of one side among the rows in view (`from` to `to`), the largest first: `values[bin]` for the side's rows `lo` to `hi` (more than are in
 * view, so a row at the edge is judged with its neighbours), `held` says which are walls already. None next to another: a wall two rows thick is said once.
 * Two rows of the very same size are one level of a book that is listed coarsely, spread over both: at which price it rests nobody knows, so it is no wall.
 */
export function pickWalls(values: ArrayLike<number>, o: { from: number; to: number; lo: number; hi: number; held?: (bin: number) => boolean; most?: number }): Wall[] {
  let largest = 0;
  for (let i = o.from; i <= o.to; i++) largest = Math.max(largest, values[i] ?? 0);
  if (!(largest > 0)) return [];
  const found: { bin: number; times: number; rank: number }[] = [];
  for (let i = o.from; i <= o.to; i++) {
    const v = values[i] ?? 0, was = o.held?.(i) ?? false;
    if (!(v >= largest * (was ? WALL.holdShare : WALL.share)) || (i > o.lo && alike(v, values[i - 1])) || (i < o.hi && alike(v, values[i + 1]))) continue;
    const usual = Math.max(usualAround(values, i, o.lo, o.hi), usualAround(values, i, o.lo, o.hi, WALL.close)), times = usual > 0 ? v / usual : Infinity;
    if (times >= (was ? WALL.hold : WALL.times)) found.push({ bin: i, times, rank: v * (was ? WALL.keeps : 1) });
  }
  found.sort((a, b) => b.rank - a.rank || a.bin - b.bin);
  const out: Wall[] = [], most = o.most ?? WALL.most;
  for (const f of found) if (out.length < most && !out.some(w => Math.abs(w.bin - f.bin) < 2)) out.push({ bin: f.bin, times: f.times });
  return out;
}
