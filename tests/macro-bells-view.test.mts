// The bells on the chart, by hand: which places are theirs, that a day one can see can be reached and pressed, and what lets go of it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { BELLS_OFF, withBell, type Bells } from '../src/app/macro/bells.ts';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import type { Key } from '../src/app/macro/followed-view.ts';
import { MacroView } from '../src/app/macro/scale.ts';
import { TOGETHER } from '../src/app/macro/together.ts';
import { PALETTES } from '../src/app/theme.ts';
import { FakePage } from './fake-dom.mts';

const root = globalThis as { window?: object; document?: object; Path2D?: unknown }; root.window ??= globalThis; root.Path2D ??= class { /* a shape */ };
// The page's watch looks a while after the page has opened and then every minute: here no time passes, and nothing comes from outside.
new FakePage().install(); Object.assign(root.window!, { setInterval: () => 0, setTimeout: () => 0, clearTimeout() { /* none runs */ }, addEventListener() { /* nothing comes */ } }); if (!('addEventListener' in root.document!)) Object.assign(root.document!, { addEventListener() { /* nor here */ } }); const { BellsView } = await import('../src/app/macro/bells-view.ts');

/** 400 days: at 50, over 80 for a while from day 100, and again from day 250. The plot is 500 px for 500 days, 400 px tall; the strip under it 100, its scale a px for each hundredth. */
const FROM = Date.UTC(2025, 0, 1), N = 400, W = 500, H = 400, READ = Float64Array.from({ length: N }, (_, i) => (i >= 100 && i < 110) || (i >= 250 && i < 260) ? 0.9 : 0.5), LINE = H + 20;
const days = { from: FROM, n: N, o: new Float64Array(N).fill(100), h: new Float64Array(N).fill(100), l: new Float64Array(N).fill(100), c: new Float64Array(N).fill(100) } as unknown as Days;
const pen = new Proxy({}, { get: (_, k) => k === 'measureText' ? () => ({ width: 10 }) : () => {}, set: () => true }) as unknown as CanvasRenderingContext2D;
const xOf = (day: number): number => day + 0.5;
function stand(bells: Bells = withBell(BELLS_OFF, 'high', true, FROM + 200 * DAY)) {
  const pressed: Key[] = [], view = new MacroView({ t0: FROM, t1: FROM + 500 * DAY, p0: 10, p1: 1000 }), p = PALETTES.nightfall ?? Object.values(PALETTES)[0]!; let drawn = 0;
  const chart = { led: false, pictured: false, narrow: false, keysFoot: 20, named: [], view, plotW: W, plotH: H, over: { getBoundingClientRect: () => ({ left: 0, top: 0 }) }, barUnder: () => null, closeOn: () => 100, invalidateOver: () => { drawn++; }, roomOf: (id: string) => id === TOGETHER && page.mapped ? { top: H, h: 130, plotW: W, axisX: W, w: W + 60, view, days, p, narrow: false } : null };
  const state = { bells }, page = { coin: 'BTC', mapped: true, asOf: null, days, votes: { read: READ }, palette: p, chart, shown: false, settings: { state, set: (q: { bells: Bells }) => { state.bells = q.bells; }, reread() { /* one tab */ } }, stripKeys() { /* not drawn */ }, followed: { shown: null as object | null, press: (q: Key) => { pressed.push(q); page.followed.shown = page.followed.shown ? null : q; return true; }, aim: (q: Key) => q, does: () => page.followed.shown ? 'hide' : null } };
  const view_ = new BellsView(page as never, { lineY: () => (v: number) => H + 100 * (1 - v) } as never, { bells: () => state.bells, chime() { /* no sound */ }, show() { /* nowhere to go */ } });
  const paint = (): void => view_.threads(pen, { w: W, h: H, axisX: W, axisW: 60, view, days, p, narrow: false } as never), at = (x: number, y: number, touch = false) => ({ x, y, region: y < H ? 'plot' : 'strip', touch, alt: false }) as never;
  return { page, bells: view_, state, pressed, paint, heed: (x: number, y: number) => { const on = view_.heed(at(x, y)); paint(); return on; }, away: () => { view_.heed(null); paint(); } };
}
/** How far over the price of its day a bell stands. */
const UP = 200 - 15.5;

test('a line belongs to its bell up to today; right of it the strip is for a price supposed there', () => {
  const s = stand(); assert.ok(s.heed(200, LINE + 2)); assert.equal(s.bells.lit, 'high'); assert.equal(s.bells.cursor(200, LINE), 'ns-resize'); assert.equal(s.bells.cursor(200, LINE + 9), ''); assert.equal(s.bells.cursor(420, LINE), '', 'right of today'); assert.ok(!s.bells.grab(420, LINE, false));
  assert.equal(s.bells.cursor(200, H + 80), '', 'a bell that is off has no line until it is shown'); assert.ok(!s.bells.grab(200, LINE, true), 'along the line a finger moves the chart');
});
test('the days a bell shows are there to be reached: they stay for a hand on its way, and each answers by its bell, its thread and its dot', () => {
  const s = stand(); assert.equal(s.bells.cursor(xOf(100), UP), '', 'nothing is shown yet'); s.heed(300, LINE); assert.ok(!s.heed(300, 300), 'between them the chart is itself'); assert.equal(s.bells.lit, 'high', 'they are still there');
  for (const [x, y] of [[xOf(100), UP], [xOf(250) + 4, UP - 4], [xOf(100) + 2, 300], [xOf(250), LINE]] as const) { assert.ok(s.heed(x, y), `${x}, ${y}`); assert.equal(s.bells.cursor(x, y), 'pointer'); }
  assert.ok(!s.bells.grab(xOf(100), UP, false), 'the chart can be moved from there'); assert.ok(s.bells.click(xOf(100), UP, false)); assert.ok(s.bells.click(xOf(250), 300, false));
  assert.deepEqual(s.pressed.map(q => [q.id, q.at, q.day, q.way, q.least]), [100, 250].map(day => [TOGETHER, 0.8, day, { kind: 'cross', side: 'above', days: 0 }, 30]), 'what followed the earlier ones, by the bell’s own rule');
});
test('after a pull the days stay until something else on the chart is pressed, or Escape', () => {
  const s = stand(); s.heed(200, LINE); assert.ok(s.bells.grab(200, LINE, false)); s.bells.pull(200, LINE - 5); assert.equal(s.state.bells.high, 85); s.bells.drop(); s.away(); assert.equal(s.bells.lit, 'high'); assert.ok(!s.bells.click(300, 100, false), 'a press elsewhere is the chart’s'); s.away(); assert.equal(s.bells.lit, null);
  s.heed(200, LINE - 5); s.bells.grab(200, LINE - 5, false); s.bells.pull(200, LINE); s.bells.drop(); s.away(); assert.ok(s.bells.letGo()); assert.ok(!s.bells.letGo()); assert.equal(s.bells.lit, null);
});
test('while what followed one of the days is shown they all stay, and go with it: by the same press again, by Escape, or by its own key', () => {
  const s = stand(), open = (): void => { s.heed(200, LINE); s.heed(xOf(100), UP); s.bells.click(xOf(100), UP, false); s.away(); s.paint(); assert.equal(s.bells.lit, 'high'); };
  open(); s.heed(xOf(100), UP); assert.ok(s.bells.click(xOf(100), UP, false)); assert.equal(s.page.followed.shown, null, 'the same press lets go'); s.away(); assert.ok(!s.bells.letGo());
  open(); s.page.followed.shown = null; assert.ok(s.bells.letGo(true), 'one Escape for both'); s.away(); open(); s.page.followed.shown = null; s.paint(); assert.ok(!s.bells.letGo(), 'taken away by its own key');
  s.bells.grab(200, LINE, false); s.heed(200, LINE); s.bells.grab(200, LINE, false); s.bells.pull(200, LINE - 5); s.bells.drop(); assert.ok(!s.bells.letGo(true), 'days kept after a pull have an Escape of their own'); assert.ok(s.bells.letGo());
});
test('a press on the line that pulls nothing asks what followed at its height, as anywhere in the strip', () => {
  const s = stand(); s.heed(180, LINE); s.bells.grab(180, LINE, false); s.bells.drop(); assert.ok(s.bells.click(180, LINE, false)); assert.deepEqual(s.pressed.map(q => [q.id, q.at, q.day, q.way]), [[TOGETHER, 0.8, 180, undefined]]); assert.equal(s.state.bells.high, 80);
});
test('they are Bitcoin’s, and hang only on the strip of all signals', () => {
  const s = stand(); assert.ok(s.bells.here && s.bells.shown && s.bells.room > 20); assert.equal(s.bells.column, s.bells.room, 'the whole history leaves them their room'); s.page.coin = 'ETH'; assert.ok(!s.bells.here && !s.bells.shown); assert.deepEqual([s.bells.room, s.bells.column], [0, 0]); assert.ok(!s.heed(200, LINE)); s.page.coin = 'BTC'; s.page.mapped = false; assert.ok(!s.heed(200, LINE)); assert.equal(s.bells.room, 0);
});
test('the heading says when it rings, with the days before, and how often that was, as much as there is room for', () => {
  const s = stand(); s.heed(200, LINE); assert.deepEqual(s.bells.said, ['rings when a day ends above 80 after 30 days in a row below · 2 times so far · last on Sep 8, 2025', 'above 80 after 30 days below · 2 times so far · last on Sep 8, 2025', 'above 80 after 30 days below · 2 times so far', 'above 80 after 30 days below']);
  assert.deepEqual([s.bells.rang('high', 100), s.bells.rang('high', 250), s.bells.rang('low', 250)], [false, true, false], 'on since day 200');
});
