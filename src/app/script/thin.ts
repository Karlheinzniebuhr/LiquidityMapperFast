import { styleNum } from './paint.ts';
import type { PlotOut } from './protocol.ts';

/**
 * A script's plots over thousands of candles on a chart a few hundred pixels wide. A painter draws a shape a candle, so six thousand of them cost as
 * many paths however few pixels they share. Here neighbouring candles become one, so that there is no more than one a pixel. Groups are counted from
 * the first candle, never from the edge of what is in view, so that nothing shimmers as the chart is moved.
 */

/** How many candles go into one at `barW` pixels a candle. */
export const groupOf = (barW: number): number => barW >= 1 ? 1 : Math.ceil(1 / barW);

const HELD = new WeakMap<PlotOut, { k: number; out: PlotOut }>();

/**
 * `plot` with `k` candles in one: a line's newest value, the histogram bar furthest from its base, a candle from the first open to the last close,
 * a band as far as it reached. Marks and levels are few and stand at their own candles: they come back as they are.
 */
export function thinned(plot: PlotOut, k: number): PlotOut {
  if (k <= 1 || plot.kind === 'mark' || plot.kind === 'level') return plot;
  const held = HELD.get(plot); if (held?.k === k) return held.out;
  const names = Object.keys(plot.fields), n = plot.fields[names[0]!]?.length ?? 0, m = Math.ceil(n / k), fields: Record<string, Float64Array> = {}, colors = plot.colors ? new Array<string>(m).fill('') : null;
  for (const f of names) fields[f] = new Float64Array(m).fill(NaN);
  const known = (i: number): boolean => names.every(f => Number.isFinite(plot.fields[f]![i]!)), base = styleNum(plot.style.base, 0), candle = plot.kind === 'candlestick' || plot.kind === 'bar';
  for (let g = 0; g < m; g++) {
    // The candle the group is drawn as: its newest that has a value, or of a histogram the one that reaches furthest.
    let at = -1; for (let i = Math.min(n, (g + 1) * k) - 1; i >= g * k; i--) { if (!known(i)) continue; if (at < 0) { at = i; if (plot.kind !== 'histogram') break; } else if (Math.abs(plot.fields.value![i]! - base) > Math.abs(plot.fields.value![at]! - base)) at = i; }
    if (at < 0) continue; for (const f of names) fields[f]![g] = plot.fields[f]![at]!; if (colors) colors[g] = plot.colors![at] ?? '';
    if (candle || plot.kind === 'brokenarea') {
      const up = candle ? 'high' : 'higherValue', down = candle ? 'low' : 'lowerValue'; let first = true;
      for (let i = g * k; i <= at; i++) { if (!known(i)) continue; if (first && candle) fields.open![g] = plot.fields.open![i]!; first = false; fields[up]![g] = Math.max(fields[up]![g]!, plot.fields[up]![i]!); fields[down]![g] = Math.min(fields[down]![g]!, plot.fields[down]![i]!); }
    }
  }
  const out: PlotOut = { ...plot, fields, colors }; HELD.set(plot, { k, out }); return out;
}

/** `plot` with every value times what `by` says of its candle: a chart that shows its prices as multiples of something else. */
export function timesEach(plot: PlotOut, by: (i: number) => number): PlotOut {
  return { ...plot, fields: Object.fromEntries(Object.entries(plot.fields).map(([f, v]) => [f, v.map((x, i) => x * by(i))])) };
}
