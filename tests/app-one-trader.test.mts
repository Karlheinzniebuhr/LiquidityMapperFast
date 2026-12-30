import test from 'node:test';
import assert from 'node:assert/strict';
import { liqProfile, liqStanding, parseTriggers, type LiqLevels } from '../src/app/liq-levels.ts';
import { traderRow, traderSteps } from '../src/app/one-trader.ts';
import { oneTraderLines, CIRCLE_MARK, type OneTraderCard } from '../src/app/take-circle.ts';
import { asideOf } from '../src/app/panes/liq-pane.ts';

/** The steps of a curve that one trader makes, on liquidations and stops too. Mark 1,000, bins of $10. */
const AS_OF = Date.UTC(2026, 11, 28, 19, 30);
const part = (bins: number[][]): Record<string, unknown> => ({ orders: 9, wallets: 9, bins, beyond: { longUsd: 0, shortUsd: 0 }, cut: { longUsd: 0, shortUsd: 0 } });
// Longs below the price: $400K at 940 of which one has $390K, $300K at 920 of nine who have $30K at most. Shorts above: $20K at 1,040, all of it one's.
const BINS = [[92, 0, 300_000, 0, 0, 9, 0, 30_000, 0], [94, 0, 400_000, 0, 0, 3, 0, 390_000, 0], [104, 0, 0, 0, 20_000, 0, 1, 0, 20_000]];
const levels = (bins = BINS): LiqLevels => parseTriggers({ v: 1, coin: 'BTC', venue: 'hyperliquid', attribution: 'x', snapshot: { asOf: AS_OF, createdAt: AS_OF, fetchedAt: AS_OF + 1000, ordersAt: AS_OF }, mark: 1000, markFrom: 'positions', step: 10, stops: part(bins), takes: part([]) }, 'BTC')!.stops;

test('a step is one trader\'s where they hold half of it or more, and it has a circle where it is a tenth of the curve or more', () => {
  const l = levels(), s = liqStanding(l, null), prof = liqProfile(s, 10, 900, 1100, 1000);
  assert.deepEqual(traderSteps(l, s, prof), [{ side: 'long', p: 945, usd: 200_000, tall: 400_000, lo: 940, hi: 950, all: 400_000, top: 390_000, own: 390_000, at: 945 }], 'halfway up its step; nine at 920 are not one trader, and $20K is no step beside $700K');
  assert.equal(traderRow(l, s, prof, 'short', 1040 / 10 - prof.row0)!.top, 20_000, 'small, and still one trader\'s');
  // In rows of $40 the two stand in one row: $390K of $700K is still more than half.
  const wide = liqProfile(s, 40, 900, 1100, 1000);
  assert.deepEqual(traderSteps(l, s, wide).map(q => [q.lo, q.hi, q.all, q.top, q.at]), [[920, 960, 700_000, 390_000, 945]], 'where the largest stands, not the row\'s middle');
  assert.deepEqual(traderSteps(l, s, liqProfile(s, 10, 960, 1030, 1000)), [], 'nothing in view, nothing marked');
});

test('a price already passed no longer counts, nor who stood there', () => {
  const l = levels(), n = l.k.length, none = { first: new Float64Array(n).fill(NaN), gone: new Float64Array(n).fill(NaN), frac: new Float64Array(n) }, k = [...l.k].indexOf(94);
  const gone = { first: new Float64Array(n).fill(NaN), gone: new Float64Array(n).fill(NaN), frac: new Float64Array(n) }; gone.first[k] = 1; gone.gone[k] = 1; gone.frac[k] = 1;
  const s = liqStanding(l, { long: gone, short: none });
  assert.deepEqual(traderSteps(l, s, liqProfile(s, 10, 900, 1100, 1000)), []);
  assert.deepEqual(traderSteps(l, s, liqProfile(s, 40, 900, 1100, 1000)), [], 'the $390K position is gone, so the row\'s largest is one of the nine\'s');
  const half = { ...gone, gone: none.gone, frac: Float64Array.from(gone.frac, v => v / 2) }, left = liqStanding(l, { long: half, short: none });
  const q = traderSteps(l, left, liqProfile(left, 10, 900, 1100, 1000)).find(q => q.lo === 940)!;
  assert.ok(q.top === q.all && q.all < 400_000, 'never more than what is left');
});

test('where the largest is not known nobody is named', () => {
  const l = levels(), s = liqStanding(l, null); l.longTop[[...l.k].indexOf(94)] = NaN;
  assert.deepEqual(traderSteps(l, s, liqProfile(s, 10, 900, 1100, 1000)), []);
});

test('the card of a liquidation says where the trader is liquidated, that of a stop where it sells, each in the colour of what happens there', () => {
  const card = (o: Partial<OneTraderCard> = {}): OneTraderCard => ({ kind: 'liq', side: 'long', lo: 940, hi: 950, all: 14.8e6, top: 14.8e6, from: 940, to: 950, price: 1000, ...o });
  const said = (o: Partial<OneTraderCard> = {}): unknown[] => oneTraderLines(card(o)).map(x => [x.label ?? '', x.text]);
  assert.deepEqual(said(), [['', 'One trader makes this step'], ['Long liquidations 940–950', '$14.8M'], ['', '100%'], ['This trader', '$14.8M · 100%'], ['Liquidated at', '940–950 (−5.5%)'], ['', 'If this trader closes the position, the step is gone.']]);
  assert.deepEqual(oneTraderLines(card())[0]!.mark, CIRCLE_MARK.short, 'a long closed by force sells');
  assert.deepEqual(oneTraderLines(card({ side: 'short' }))[0]!.mark, CIRCLE_MARK.long, 'a short buys');
  const stop = said({ kind: 'stops', top: 11.8e6 }).slice(-2);
  assert.deepEqual(stop.map(x => (x as string[])[0]), ['Sells at', '']);
  assert.equal((stop[1] as string[])[1], 'If this trader cancels, most of the step is gone.');
});

test('a level\'s name steps aside for a circle at its height, the shorter way, and stays where there is no room beside it', () => {
  const at = (x: number, y = 100): { x: number; y: number } => ({ x, y });
  assert.equal(asideOf([], 100, 100, 60, 0, 300), 100);
  assert.equal(asideOf([at(130, 140)], 100, 100, 60, 0, 300), 100, 'one at another height is in nobody\'s way');
  assert.equal(asideOf([at(150)], 100, 100, 60, 0, 300), 81, 'to the left, 9 px before it');
  assert.equal(asideOf([at(105)], 100, 100, 60, 0, 300), 114, 'to the right');
  assert.equal(asideOf([at(20), at(60), at(100)], 10, 100, 60, 0, 120), 10, 'nowhere to go');
});
