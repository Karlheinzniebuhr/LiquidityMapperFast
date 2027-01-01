// Several blocks of New positions picked together (Karl, 2026-12-31): the keys that add one on each system, the blocks added up in the table and by size,
// and the circles of all of them, and of no block between them, lit on the map and answering the pointer.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeFixtures } from '../scripts/positions-fixture.mts';
import { BLOCK_MS, parseDay, parseDots, type PositionsDots } from '../src/app/positions/format.ts';
import { addBlocks, blockBars, dotShown, entryHistogram, inSpans, placeDots, spansKey, spansOf, type BlockBar } from '../src/app/positions/model.ts';
import { addSizes, sizeRows } from '../src/app/positions/detail.ts';
import { blockWords } from '../src/app/positions/detail-table.ts';
import { blockTable, cutoffNote } from '../src/app/positions/inspector.ts';
import { dotAt } from '../src/app/positions/hover.ts';
import { addsPick } from '../src/app/range/selection.ts';
import { PALETTES } from '../src/app/theme.ts';

const END = Date.parse('2026-12-02T14:05:00Z'), files = makeFixtures({ end: END, days: 4, seed: 7 });
const DAYS = [...files.days.values()].map(d => ({ day: parseDay(JSON.parse(JSON.stringify(d.day)))!, dots: parseDots(JSON.parse(JSON.stringify(d.dots)))! }));
const bars = (n: number): BlockBar[] => blockBars(DAYS[n]!.day, 'profitable', false);
const key = (o: Partial<{ ctrlKey: boolean; metaKey: boolean; shiftKey: boolean }>): { ctrlKey: boolean; metaKey: boolean; shiftKey: boolean } => ({ ctrlKey: false, metaKey: false, shiftKey: false, ...o });

test('one more is picked with Ctrl on Windows and Linux, Cmd on a Mac, or Shift; Ctrl and a click on a Mac is its right click', () => {
  assert.equal(addsPick(key({}), false), false); assert.equal(addsPick(key({}), true), false, 'a plain click replaces');
  assert.equal(addsPick(key({ ctrlKey: true }), false), true); assert.equal(addsPick(key({ ctrlKey: true }), true), false);
  assert.equal(addsPick(key({ metaKey: true }), true), true);
  for (const mac of [true, false]) assert.equal(addsPick(key({ shiftKey: true }), mac), true);
});

test('blocks added up: both sides\' counts and value, in whatever order they were clicked, and the one clicked last kept', () => {
  const [a, b, c] = bars(0) as [BlockBar, BlockBar, BlockBar], sum = addBlocks([c, a], a);
  for (const side of ['long', 'short'] as const) for (const k of ['seen', 'open', 'usd'] as const) assert.equal(sum[side][k], a[side][k] + c[side][k]);
  assert.deepEqual(sum.several, { of: [a, c], last: a }); assert.deepEqual([sum.start, sum.end], [a.start, c.end]);
  assert.equal(addBlocks([b], b), b, 'one alone is itself');
  assert.equal(blockWords(sum, true, 'full'), '2 blocks'); assert.equal(blockWords(b, true, 'hours'), '06–12');
  assert.equal(blockTable(sum, PALETTES.dark!).rows[0]![2]!.text, (a.long.open + c.long.open).toLocaleString('en-US'));
});

test('when still open was counted: the one snapshot for blocks of one day, each its own day\'s over several', () => {
  const [a, b] = bars(0) as [BlockBar, BlockBar], other = bars(1)[0]!;
  assert.equal(cutoffNote(addBlocks([a, b], b)), cutoffNote(a));
  assert.equal(cutoffNote(addBlocks([a, other], other)), 'Still open: each block at its own day\'s snapshot.');
});

test('the share on no record is worked out again over all of them, not taken from one', () => {
  const block = (untold: number, seen: number): BlockBar => ({ ...bars(0)[0]!, start: seen, record: { untold, seen }, ...(untold / seen >= 0.03 ? { untold: { split: 'pnl' as const, share: untold / seen } } : {}) });
  assert.equal(addBlocks([block(10, 100), block(0, 300)], block(0, 300)).untold?.share, undefined, '2.5 % of them: not worth saying');
  assert.equal(addBlocks([block(10, 100), block(10, 300)], block(10, 300)).untold?.share, 0.05);
});

test('the stretches: blocks side by side are one, a block between two picked is in neither', () => {
  const [a, b, c, d] = bars(0) as [BlockBar, BlockBar, BlockBar, BlockBar];
  assert.deepEqual(spansOf(b), [{ from: b.start, to: b.end }]);
  assert.deepEqual(spansOf(addBlocks([b, a], a)), [{ from: a.start, to: b.end }]);
  assert.deepEqual(spansOf(addBlocks([a, c, d], d)), [{ from: a.start, to: a.end }, { from: c.start, to: d.end }]);
  assert.notEqual(spansKey(spansOf(addBlocks([a, d], d))), spansKey(spansOf(addBlocks([a, c, d], d))), 'another choice with the same ends is told apart');
});

test('the circles lit and those that answer the pointer are the picked blocks\', none of the block between', () => {
  const [a, , c] = blockBars(DAYS[1]!.day, 'all', false) as [BlockBar, BlockBar, BlockBar], spans = spansOf(addBlocks([a, c], c)), { dots } = DAYS[1]!, sets: PositionsDots[] = [dots];
  const m = { t0: a.start, t1: a.start + 4 * BLOCK_MS, p0: Math.min(...dots.price) - 1, p1: Math.max(...dots.price) + 1, pw: 2000, ph: 800 };
  const count = (from: number, to: number, only?: (d: PositionsDots, i: number) => boolean): number => placeDots(sets, m, { margin: 0, group: 'all', from, to, mergeAbove: Infinity, ...(only ? { only } : {}) }).n;
  const both = count(a.start, c.end, (d, i) => inSpans(d, i, spans, true));
  assert.ok(both > 0 && both < count(a.start, c.end)); assert.equal(both, count(a.start, a.end) + count(c.start, c.end));
  let inside = 0, between = 0;
  for (let i = 0; i < dots.n; i++) {
    if (!dotShown(dots, i, 'all')) continue;
    const t = dots.t[i]!, x = (t - m.t0) / (m.t1 - m.t0) * m.pw, y = (1 - (dots.price[i]! - m.p0) / (m.p1 - m.p0)) * m.ph, hit = dotAt(sets, m, 'all', x, y, 1, { from: a.start, to: c.end, spans, counted: true });
    if (hit) assert.ok(inSpans(hit.dots, hit.i, spans, true), 'only one of a block picked');
    if (t < a.end) { inside++; assert.ok(hit); } else if (t > a.end + BLOCK_MS / 4 && t < c.start - BLOCK_MS / 4) { between++; assert.equal(hit, null); }
  }
  assert.ok(inside > 10 && between > 10, `${inside} in the first block, ${between} well inside the one between`);
  assert.equal(entryHistogram(sets, 'all', spans)!.n, entryHistogram(sets, 'all', [spans[0]!])!.n + entryHistogram(sets, 'all', [spans[1]!])!.n);
});

test('by size: the rows of all of them added up, and none while one is not held', () => {
  const [a, , c] = bars(0) as [BlockBar, BlockBar, BlockBar], edges = [10_000, 1_000_000], of = (b: BlockBar) => sizeRows(DAYS[0]!.dots, 'profitable', b.start, b.end, edges), one = of(a), two = of(c), sum = addSizes([one, two])!;
  assert.equal(sum.n, one.n + two.n); assert.equal(sum.usd, one.usd + two.usd);
  sum.rows.forEach((r, i) => { assert.equal(r.long, one.rows[i]!.long + two.rows[i]!.long); assert.equal(r.shortUsd, one.rows[i]!.shortUsd + two.rows[i]!.shortUsd); });
  assert.equal(addSizes([one, null]), null); assert.equal(addSizes([]), null);
});
