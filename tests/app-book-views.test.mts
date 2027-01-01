import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { BOOK_VIEWS, DEFAULT_BOOK_VIEWS, VENUES_FROM, VIEW_MARK, offeredViews, readBookViews, viewName, viewSays } from '../src/app/panes/book-view.ts';
import { keysThatFit, partText } from '../src/app/panes/book-strip.ts';
import { byExchange, covered, stretches, within, type BookSource } from '../src/app/panes/book-data.ts';
import { BookSides, type FaceEnv } from '../src/app/panes/book-sides.ts';
import { BookSummary } from '../src/app/panes/book-summary.ts';
import { carriedSettings } from '../src/app/layouts/layouts.ts';
import { readSettings } from '../src/app/store.ts';
import { paletteOf } from '../src/app/theme.ts';
import type { Kernels } from '../src/app/kernels.ts';
import type { LevelsFrame } from '../src/app/wire.ts';

/* ---- which view ---------------------------------------------------------------------------------------------------------------------------------- */

test('a first visit has Both sides on an upright phone and the scale of prices beside the map, each with the others to choose from', () => {
  assert.deepEqual(readBookViews(undefined), DEFAULT_BOOK_VIEWS); assert.deepEqual({ ...DEFAULT_BOOK_VIEWS }, { upright: 'sides', beside: 'price' });
  assert.deepEqual(offeredViews('upright', 390, 'sides'), ['sides', 'price', 'summary']); assert.deepEqual(offeredViews('beside', 350, 'price'), ['price', 'sides', 'summary']);
  assert.deepEqual(offeredViews('beside', VENUES_FROM, 'price'), ['price', 'sides', 'summary', 'venues']); assert.ok(offeredViews('upright', 390, 'venues').includes('venues'), 'the one that is on is always there');
  for (const v of BOOK_VIEWS) assert.ok(viewName(v) && viewSays(v) && VIEW_MARK[v]);
});

test('a save from before the views keeps what was chosen in the book\'s settings; its own choices are kept apart for the two places', () => {
  assert.deepEqual(readBookViews(undefined, { mode: 'aggregated' }), { upright: 'venues', beside: 'venues' }); assert.deepEqual(readBookViews(undefined, { mode: 'single' }), { upright: 'venues', beside: 'venues' });
  for (const old of [{ show: 'levels' }, { show: 'cumulative' }, { curves: 3 }, { pull: 60 }, { length: 'size' }]) assert.deepEqual(readBookViews(undefined, { mode: 'compact', ...old }), { upright: 'price', beside: 'price' }, JSON.stringify(old));
  assert.deepEqual(readBookViews(undefined, { mode: 'compact', show: 'both', curves: 0, pull: 0, length: 'distance' }), DEFAULT_BOOK_VIEWS, 'one that chose nothing');
  assert.deepEqual(readBookViews({ upright: 'summary', beside: 'sides' }, { mode: 'aggregated' }), { upright: 'summary', beside: 'sides' }, 'its own choice comes first');
  assert.deepEqual(readBookViews({ upright: 'land', beside: 7 }), DEFAULT_BOOK_VIEWS);
});

test('settings and saved layouts carry the views, an older one of each by its mode', () => {
  assert.deepEqual(readSettings({ ladderMode: 'aggregated' }).bookViews, { upright: 'venues', beside: 'venues' }); assert.deepEqual(readSettings({}).bookViews, DEFAULT_BOOK_VIEWS);
  assert.deepEqual(readSettings({ bookViews: { upright: 'price', beside: 'summary' }, bookReach: 2 }).bookViews, { upright: 'price', beside: 'summary' }); assert.equal(readSettings({ bookReach: 2 }).bookReach, 2); assert.equal(readSettings({}).bookReach, 5);
  assert.deepEqual((carriedSettings({ ladderMode: 'single' }) as { bookViews?: unknown }).bookViews, { upright: 'venues', beside: 'venues' }); assert.equal('bookViews' in carriedSettings({ timeframe: '5m' }), false, 'a layout that says nothing of the book leaves it as it is');
});

test('the exchanges\' keys: as many as fit, the last place for the rest, and a small part is not none', () => {
  assert.equal(keysThatFit(374, 11, 50, 4), 6); assert.equal(keysThatFit(374, 6, 50, 4), 6, 'all of them, with no key for the rest'); assert.equal(keysThatFit(40, 3, 50, 4), 1);
  for (let w = 60; w < 900; w += 7) for (const n of [1, 2, 5, 11, 16]) for (const named of [0, 76]) { const k = keysThatFit(w, n, 44, 4, named); assert.ok(k >= 1 && k <= n); if (k > 1) assert.ok((k + (k < n ? 1 : 0)) * 48 - 4 + named <= w + 4, `${w} ${n} ${named}: ${k}`); }
  assert.equal(partText(0.004), '<1%'); assert.equal(partText(0.286), '29%'); assert.equal(partText(0), '0%');
});

/* ---- the figures ---------------------------------------------------------------------------------------------------------------------------------- */

interface Glue { default(options: { module_or_path: Uint8Array }): Promise<unknown>; spread_levels: (...a: unknown[]) => Float32Array }
async function loadWasm(): Promise<Kernels> {
  const root = path.resolve(import.meta.dirname, '..', '..', '..'), glue = await import(pathToFileURL(path.join(root, 'src', 'app', 'wasm', 'hlm_kernels.js')).href) as Glue;
  await glue.default({ module_or_path: fs.readFileSync(path.join(root, 'src', 'app', 'wasm', 'hlm_kernels_bg.wasm')) });
  return { spreadLevels: (lo: Float64Array, hi: Float64Array, usd: Float64Array, inst: unknown, nInst: number, step: number, bin0: number, nBins: number) => glue.spread_levels(lo, hi, usd, inst, nInst, step, bin0, nBins) } as unknown as Kernels;
}
const MARK = 10_004;
/** Orders every 5 from the price out to `far` of it, `usd` each, with one of `wall` at `at`. */
function book(id: string, usd: number, far: number, wall?: { at: number; usd: number }): LevelsFrame['books'][number] {
  const side = (ask: boolean): { lo: Float64Array; hi: Float64Array; usd: Float64Array } => {
    const at: number[] = []; for (let p = ask ? 10_005 : 10_000; ask ? p <= MARK * (1 + far) : p >= MARK * (1 - far); p += ask ? 5 : -5) at.push(p);
    at.sort((x, y) => x - y); return { lo: Float64Array.from(at), hi: Float64Array.from(at), usd: Float64Array.from(at, p => wall && p === wall.at ? wall.usd : usd) };
  };
  return { id, venue: id.split(':')[0]!, timestamp: 1, coarse: false, bids: side(false), asks: side(true) } as LevelsFrame['books'][number];
}
const frame: LevelsFrame = { asOf: 1, books: [book('binance:BTCUSDT', 30_000, 0.12, { at: 10_100, usd: 900_000 }), book('okx:BTC-USDT', 10_000, 0.02)] };
const kernels = await loadWasm(), source: BookSource = { kernels, frame, ids: frame.books.map(b => b.id), mark: MARK };

test('every view reads the same figures: the stretches add up to the headline, and the exchanges to all of it', () => {
  const all = within(source, 0.01), list = stretches(source), parts = byExchange(source, 0.01), close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-3 * Math.max(1, b);
  assert.ok(close(list.reduce((s, x) => s + x.bid, 0), all.bid) && close(list.reduce((s, x) => s + x.ask, 0), all.ask));
  assert.ok(close(parts.reduce((s, x) => s + x.bid, 0), all.bid) && close(parts.reduce((s, x) => s + x.ask, 0), all.ask));
  assert.ok(all.ask > all.bid, 'the wall is an ask'); assert.deepEqual(parts.map(x => x.id), ['binance:BTCUSDT', 'okx:BTC-USDT']);
  const own = within(source, 0.01, 'okx:BTC-USDT'); assert.ok(close(own.bid, parts[1]!.bid) && close(own.ask, parts[1]!.ask)); assert.ok(close(stretches(source, undefined, 'okx:BTC-USDT').reduce((s, x) => s + x.ask, 0), own.ask));
  // Counted by hand: orders of 30,000 and 10,000 every 5 from the price to 1 % of it, and the wall in place of one.
  const n = Math.floor((MARK * 1.01 - 10_005) / 5) + 1; assert.ok(close(all.ask, n * 40_000 + 870_000), `${all.ask}`);
  assert.deepEqual(within({ ...source, mark: MARK * 1.001 }, 0.01).ask === all.ask, false, 'another price counts anew');
  assert.ok(covered(source) > 0.115 && covered({ ...source, ids: ['okx:BTC-USDT'] }) < 0.021); assert.equal(covered({ ...source, ids: [] }), 0);
});

test('a band of prices that an edge cuts counts by its part on this side of it', () => {
  const side = (rows: [number, number, number][]): LevelsFrame['books'][number]['bids'] => ({ lo: Float64Array.from(rows.map(r => r[0])), hi: Float64Array.from(rows.map(r => r[1])), usd: Float64Array.from(rows.map(r => r[2])) });
  const one = { id: 'binance:BTCUSDT', venue: 'binance', timestamp: 1, coarse: false, bids: side([[9_990, 9_990, 7], [9_940, 9_960, 100], [9_000, 9_600, 60]]), asks: side([[10_010, 10_010, 5], [10_000, 10_100, 100], [10_400, 10_600, 40], [11_000, 11_000, 9]]) } as LevelsFrame['books'][number];
  const list = stretches({ frame: { asOf: 1, books: [one] }, ids: [one.id], mark: 10_000 }, [0.0025, 0.005, 0.01, 0.05]), sum = (k: number, ask: boolean): number => list.slice(0, k + 1).reduce((s, x) => s + (ask ? x.ask : x.bid), 0);
  assert.deepEqual([0, 1, 2, 3].map(k => Math.round(sum(k, false) * 1e6) / 1e6), [7, 57, 107, 117]); assert.deepEqual([0, 1, 2, 3].map(k => Math.round(sum(k, true) * 1e6) / 1e6), [30, 55, 105, 125]);
});

/* ---- Both sides and the Summary, drawn and pointed at --------------------------------------------------------------------------------------------- */

/** Words on the canvas: from where to where, and at what height. */
interface Placed { text: string; from: number; to: number; y: number }
/** A context that takes everything and measures letters as 0.6 of their font's height. It keeps what was written, and where. */
function context(): { c: CanvasRenderingContext2D; said: string[]; placed: Placed[] } {
  const said: string[] = [], placed: Placed[] = [], state: Record<string, unknown> = {}, wide = (text: string): number => text.length * 0.6 * Number(/([\d.]+)px/.exec(String(state.font))?.[1] ?? 12);
  const c = new Proxy(state, { get: (o, k) => k === 'measureText' ? (text: string) => ({ width: wide(text) }) : k === 'fillText' ? (text: string, x: number, y: number) => { said.push(text); const from = x - wide(text) * (state.textAlign === 'right' ? 1 : state.textAlign === 'center' ? 0.5 : 0); placed.push({ text, from, to: from + wide(text), y }); } : k in o ? o[k as string] : () => ({ addColorStop: () => {} }), set: (o, k, v) => { o[k as string] = v; return true; } });
  return { c: c as unknown as CanvasRenderingContext2D, said, placed };
}
// The exchanges' marks are drawn once each on a canvas of their own.
Object.assign(globalThis, { document: { createElement: () => ({ width: 0, height: 0, getContext: () => context().c }) } });
function env(more: Partial<FaceEnv> = {}): { e: FaceEnv; said: string[]; placed: Placed[] } { const a = context(), b = context(); return { said: a.said, placed: a.placed, e: { ...source, ctx: a.c, mat: b.c, p: paletteOf('nightfall'), w: 390, h: 640, top: 0, phone: true, reach: 0.05, tone: '#fff', walls: true, ...more } }; }

test('Both sides: the wall is named with its own price, and is none where Highlights are off', () => {
  const s = new BookSides(), { e, said } = env(); s.draw(e);
  const l = s.laid!, wall = l.ask.map(r => r.wall).filter(Boolean); assert.equal(wall.length, 1); assert.equal(wall[0]!.price, 10_100); assert.ok(said.some(x => x.includes('10,100')), said.join(' '));
  assert.ok(l.bid.every(r => r.wall === null)); assert.ok(l.usual > 0 && l.full >= l.usual * 2);
  s.draw(env({ walls: false }).e); assert.ok(s.laid!.ask.every(r => r.wall === null));
});

test('Both sides: a finger reads a row while it is down, a press keeps it, the same press again or one on its figures lets it go', () => {
  const s = new BookSides(), { e } = env(); s.draw(e);
  const l = s.laid!, y = (k: number): number => l.y0 + (k + 0.5) * l.rowH, left = 60, right = 320;
  assert.equal(s.shared, null); assert.equal(s.point({ x: left, y: y(3) }), true); assert.equal(s.shared!.side, 'bid'); assert.equal(s.pinned, false);
  assert.equal(s.point({ x: left + 4, y: y(3) }), false, 'the same row: nothing to draw'); assert.equal(s.point({ x: right, y: y(3) }), true); assert.equal(s.shared!.side, 'ask');
  assert.equal(s.point(null), true); assert.equal(s.shared, null);
  assert.equal(s.tap(left, y(3)), true); assert.equal(s.pinned, true); assert.equal(s.point({ x: right, y: y(8) }), false, 'a row that is kept stays'); assert.equal(s.point(null), false);
  s.tap(right, y(8)); assert.equal(s.shared!.side, 'ask', 'a press on another row reads that one'); s.tap(right, y(8)); assert.equal(s.pinned, false); assert.equal(s.shared, null);
  s.tap(left, y(2)); assert.equal(s.reads(left, l.zone.y + 5), true); s.tap(left, l.zone.y + 5); assert.equal(s.pinned, false); assert.equal(s.reads(left, l.zone.y + 5), false, 'at rest the figures on top are no key');
  assert.equal(s.tap(left, 2), false);
  // What was read is put back as it was (a finger's hold lets it go, and may turn out to have been a tap on it).
  s.tap(left, y(3)); const kept = s.shared, back = s.keep(); s.letGo(); s.point({ x: right, y: y(8) }, true); assert.equal(s.pinned, false); back(); assert.equal(s.pinned, true); assert.deepEqual(s.shared, kept); s.tap(left, y(3)); assert.equal(s.pinned, false, 'one more tap on it lets it go'); s.keep()(); assert.equal(s.shared, null);
});

test('Both sides: a row that is read stays on its price while the price of the coin moves, and the keys go from row to row and to the other side', () => {
  const s = new BookSides(), { e } = env(); s.draw(e); s.open(10_100, true); s.draw(e);
  const before = s.shared!; assert.ok(before.lo <= 10_100 && before.lo + before.step > 10_100);
  s.draw(env({ mark: MARK + 21 }).e); const after = s.shared!; assert.ok(after.lo <= 10_100 && after.lo + after.step > 10_100, JSON.stringify(after));
  s.letGo(); s.draw(e); s.move(1); assert.equal(s.shared!.side, 'bid', 'the first key reads the nearest bids'); const first = s.shared!.lo; s.move(1); assert.ok(s.shared!.lo < first); s.move(0, 1); assert.equal(s.shared!.side, 'ask'); s.move(-9); s.move(999); assert.ok(s.shared !== null);
});

test('Both sides: an empty book, one exchange that ends early, a narrow and a low book are all laid out', () => {
  const s = new BookSides(); s.draw(env({ frame: { asOf: 1, books: [] }, ids: [] }).e); assert.equal(s.laid!.usual, 0); assert.equal(s.point({ x: 60, y: 300 }), true);
  for (const more of [{ ids: ['okx:BTC-USDT'] }, { w: 180 }, { w: 220, h: 260, phone: true }, { w: 900, h: 1_400, phone: false }, { h: 90 }]) {
    const x = new BookSides(), { e } = env(more); x.draw(e); const l = x.laid!; assert.ok(l.rows.length >= 3 && l.rowH > 0 && l.x.l1 > l.x.l0, JSON.stringify(more)); assert.ok(l.x.l1 - l.x.l0 === l.x.r1 - l.x.r0, 'both lanes alike');
  }
  const x = new BookSides(); x.draw(env({ ids: ['okx:BTC-USDT'] }).e); assert.ok(x.laid!.steps.step < new BookSides().layOut(env().e).steps.step, 'a book that ends at 2 % is not drawn to 5 %');
});

test('Summary: its figures are the ones of Both sides, and each of its parts opens a price of its side', () => {
  const s = new BookSides(), m = new BookSummary(), { e, said } = env(); m.draw(e, s);
  assert.equal(m.targets.length, 4 + 1, 'four stretches and the one wall'); assert.ok(said.some(x => x.includes('10,100')));
  const wall = m.targets.at(-1)!; assert.equal(wall.price, 10_100); assert.equal(wall.ask, true); assert.equal(m.at(wall.box.x + 3, wall.box.y + 3), wall); assert.equal(m.at(1, 1), null);
  for (const q of m.targets) assert.equal(q.price > MARK, q.ask);
  assert.equal(m.point({ x: wall.box.x + 3, y: wall.box.y + 3 }), true); assert.equal(m.chosen, wall); assert.equal(m.point(null), true); m.move(1); assert.equal(m.chosen, m.targets[0]); m.move(-1); assert.equal(m.chosen, m.targets.at(-1));
  for (const more of [{ h: 200 }, { w: 380, h: 280 }, { w: 200, h: 500 }, { frame: { asOf: 1, books: [] }, ids: [] }]) { const x = new BookSummary(); x.draw(env(more).e, new BookSides()); assert.ok(x.targets.length >= 4); }
});

test('Summary: nothing it writes lies over anything else or past the edge, however narrow the book', () => {
  const both: LevelsFrame = { asOf: 1, books: [book('binance:BTCUSDT', 30_000, 0.12, { at: 10_100, usd: 900_000 })] }, one = both.books[0]!; one.bids.usd[Array.from(one.bids.lo).indexOf(9_900)] = 800_000;
  for (const w of [520, 390, 300, 240, 170]) {
    const { e, placed } = env({ w, h: 700, frame: both, ids: [one.id] }), m = new BookSummary(); m.draw(e, new BookSides()); assert.equal(m.targets.length, 6, `${w}: a wall on each side`);
    const verdicts = placed.filter(q => /×$|^About even$/.test(q.text)); assert.equal(verdicts.length, 4); assert.equal(new Set(verdicts.map(q => /^(Bids|Asks|About)/.test(q.text))).size, 1, `${w}: the four say it in the same words`);
    for (const a of placed) { assert.ok(a.from >= 0 && a.to <= w + 0.5, `${w}: ${a.text} from ${a.from} to ${a.to}`); for (const b of placed) if (a !== b && Math.abs(a.y - b.y) < 4) assert.ok(a.to <= b.from || b.to <= a.from, `${w}: ${a.text} over ${b.text}`); }
  }
});
