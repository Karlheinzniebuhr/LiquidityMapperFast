/**
 * The steps of a curve that one trader makes, for the liquidation column (panes/heat-pane.ts) and the phone's Liq tab (panes/liq-pane.ts): a circle stands
 * on each, and pointing at it, or a tap, says who makes it (take-circle.ts). Take profits are counted by the server, a band of prices at a time
 * (take-breadth.ts). Liquidations and stops come with the largest position or order of each price, so a step of theirs is one trader's where that one
 * holds at least half of it.
 */
import { lowerBound, standingBelow, type LiqLevels, type LiqProfile, type LiqStanding } from './liq-levels.ts';
import { ONE_TRADER_SHARE, ONE_TRADER_STEP, oneTraderIn, oneTraderSteps, type TakeBreadth } from './take-breadth.ts';

/** A step one trader makes: where its circle stands (a price, the dollars halfway up the step), how many it is `tall`, the prices it covers, what waits there, the trader's part and its price. `own`: the
 * trader's dollars as their file gives them, whatever of them price has taken since (step-wallets.ts finds the wallet by them). */
export interface TraderStep { side: 'long' | 'short'; p: number; usd: number; tall: number; lo: number; hi: number; all: number; top: number; at: number; own: number }

/** Row `r` of a side as one trader's step, or null where nobody holds half of it. A bin the price has been through since the snapshot no longer counts, nor its largest one. */
export function traderRow(levels: LiqLevels, s: LiqStanding, prof: LiqProfile, side: 'long' | 'short', r: number): TraderStep | null {
  const all = prof[side][r] ?? 0, cum = (side === 'long' ? prof.cumLong : prof.cumShort)[r] ?? 0, unit = levels.step, lo = (prof.row0 + r) * prof.step, hi = lo + prof.step;
  if (!(all > 0) || !(cum > 0)) return null;
  const tops = side === 'long' ? levels.longTop : levels.shortTop;
  let top = 0, bin = 0;
  for (let i = lowerBound(levels.k, Math.floor(lo / unit)); i < levels.k.length && levels.k[i]! * unit < hi; i++) {
    const k = levels.k[i]!, v = tops[i]!;
    if (!(standingBelow(s, side, (k + 1) * unit) - standingBelow(s, side, k * unit) > 0)) continue;
    if (Number.isNaN(v)) return null;   // whose it is cannot be told (two groups taken apart)
    if (v > top) { top = v; bin = k; }
  }
  return top >= all * ONE_TRADER_SHARE ? { side, p: lo + prof.step / 2, usd: Math.max(0, cum - all / 2), tall: all, lo, hi, all, top: Math.min(top, all), at: (bin + 0.5) * unit, own: top } : null;
}

/** Every step of a curve (`prof`) that one trader makes and that is large enough to ask about. `breadth`: the server's count, where the curve is the take profits'. */
export function traderSteps(levels: LiqLevels, s: LiqStanding, prof: LiqProfile, breadth: TakeBreadth | null = null): TraderStep[] {
  if (breadth) return oneTraderSteps(breadth, s, prof).flatMap(m => { const f = oneTraderIn(breadth, s, m.side, m.band); return f ? [{ side: m.side, p: m.p, usd: m.usd, tall: m.tall, ...f }] : []; });
  const out: TraderStep[] = [], least = prof.maxCum * ONE_TRADER_STEP;
  if (!(least > 0)) return out;
  for (const side of ['long', 'short'] as const) for (let r = 0; r < prof[side].length; r++) { if (!(prof[side][r]! >= least)) continue; const step = traderRow(levels, s, prof, side, r); if (step) out.push(step); }
  return out;
}
