import type { Days } from './candles.ts';

/**
 * The time from the great lows to the tops after them, and from the tops to their lows, counted once more from the last one there was. One rule finds them:
 * a top is a record price that stood for at least a year, and its low the lowest price until that record was passed, or the lowest so far. Any length from
 * eight months to twenty finds the same ones. None of it is a forecast: it says when a top or a low would come if it took as long as it once did.
 * Pure; tests/macro-cycle-times.test.mts.
 */
export const STOOD = 365;

/** A record price and the lowest one after it, as days of the chart. */
export interface Cycle { readonly top: number; readonly low: number }
/** The records that stood that long and were passed, each with its low; and the one that stands now, however long it has, with the lowest price so far. */
export function cyclesIn({ n, h, l }: Pick<Days, 'n' | 'h' | 'l'>, stood = STOOD): { readonly passed: readonly Cycle[]; readonly now: Cycle | null } {
  const passed: Cycle[] = []; let top = 0, low = 0;
  for (let i = 1; i < n; i++) {
    if (h[i]! > h[top]!) { if (i - top >= stood) passed.push({ top, low }); top = low = i; }
    else if (l[i]! < l[low]! || low === top) low = i;
  }
  return { passed, now: n ? { top, low } : null };
}

/** An earlier top or low: the day it came (`was`), the low or top it came after (`since`), and the day as long after the last one of those (`from`, `on`). */
export interface CycleTime { readonly kind: 'top' | 'low'; readonly was: number; readonly since: number; readonly from: number; readonly on: number; /** The days between. */ readonly days: number }
/**
 * Tops are counted from the lowest price since the last top, and that low moves on with a lower one; lows from the highest price so far. The record that stands now is a
 * top itself once it has stood long enough. The earliest of each kind first.
 */
export function cycleTimes(days: Pick<Days, 'n' | 'h' | 'l'>, stood = STOOD): CycleTime[] {
  const { passed, now } = cyclesIn(days, stood), out: CycleTime[] = []; if (!now) return out;
  const tops = days.n - 1 - now.top >= stood ? [...passed, now] : passed, put = (kind: CycleTime['kind'], was: number, since: number, from: number): void => { const length = was - since; out.push({ kind, was, since, from, on: from + length, days: length }); };
  if (tops.length > 1) { const { low } = tops[tops.length - 1]!; tops.forEach((q, i) => { if (i) put('top', q.top, tops[i - 1]!.low, low); }); }
  for (const q of passed) put('low', q.low, q.top, now.top);
  return out;
}
