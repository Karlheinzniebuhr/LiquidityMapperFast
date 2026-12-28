// The earlier tops and lows on the line of all signals, and the same days counted once more (macro/cycle-marks.ts): where they stand, what one tells of when it is pointed at or pressed, and the word for those beyond the plot. Every price here is made up.
import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeElement, FakePage } from './fake-dom.mts';
import { startDevice } from '../src/app/device.ts';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import type { Pointer, StripRoom } from '../src/app/macro/chart.ts';
import { dayWords, macroPrice } from '../src/app/macro/dates.ts';
import { MacroView } from '../src/app/macro/scale.ts';
import { PALETTES } from '../src/app/theme.ts';

(globalThis as { window?: unknown }).window ??= globalThis;
const { CycleMarks, placeYears } = await import('../src/app/macro/cycle-marks.ts');

const FROM = Date.UTC(2010, 0, 1), W = 1700, N = 3271, TOP = 500, FOOT = 600, close = (a: number, b: number): boolean => Math.abs(a - b) < 1e-6, date = (d: number): string => dayWords(FROM + d * DAY).replace(/\s/g, ' ');
/** Tops on the days 100, 1400 and 2850, lows on 500, 1900 and 3250: the tops came 900 and 950 days after the low, the lows 400 and 500 after the top. */
const CORNERS = [[0, 10], [100, 100], [500, 20], [1400, 300], [1900, 60], [2850, 900], [3250, 200], [N - 1, 230]] as const, READ: Record<number, number> = { 500: 0.05, 1400: 0.9, 1900: 0.1, 2850: 0.7, 3250: 0.12, 3270: 0.14 };
function days(): Days {
  const h = new Float64Array(N); for (let k = 1; k < CORNERS.length; k++) { const [a, p] = CORNERS[k - 1]!, [b, q] = CORNERS[k]!; for (let d = a; d <= b; d++) h[d] = p + (q - p) * (d - a) / (b - a); } return { from: FROM, n: N, o: h, h, l: h.map(v => v * 0.99), c: h, v: h };
}
function stand(last = 4400, wide = W, narrow = false, more: Record<number, number> = {}) {
  const went: number[][] = [], view = new MacroView({ t0: FROM, t1: FROM + last * DAY, p0: 1, p1: 2 }), read = Float64Array.from({ length: N }, (_, d) => more[d] ?? READ[d] ?? 0.5), all = days(), y = (v: number): number => FOOT - v * (FOOT - TOP);
  const chart = { view, plotW: wide, over: { getBoundingClientRect: () => ({ left: 0, top: 0 }) }, invalidateOver() { /* painted by hand */ }, go: (t0: number, t1: number) => { went.push([t0, t1]); view.t0 = t0; view.t1 = t1; } }, page = { days: all, maps: true, settings: { state: { times: true } }, chart }, marks = new CycleMarks(page as never);
  const ctx = (document.createElement('canvas') as unknown as { getContext(k: string): CanvasRenderingContext2D }).getContext('2d'), room = (): StripRoom => ({ p: PALETTES.nightfall, view, days: page.days, plotW: wide, top: TOP - 20, h: 200, narrow } as unknown as StripRoom);
  /** One frame with the pointer somewhere. */
  const frame = (x?: number, at?: number, touch = false, empty: Parameters<typeof marks.over>[1] = null): ReturnType<typeof marks.point> => { const q: Pointer | null = x === undefined ? null : { x, y: at!, region: 'strip', touch, alt: false }, l = marks.lay(ctx, room(), y, read); marks.paintBand(ctx, l); marks.paintRings(ctx, l); const lit = marks.point(l, q); marks.over(ctx, empty); return lit; };
  return { marks, page, view, went, y, frame, x: (d: number): number => view.xOf(FROM + (d + 0.5) * DAY, wide), lay: (floor?: number) => marks.lay(ctx, room(), y, read, floor) };
}
const card = (): FakeElement | null => { const all = document.querySelectorAll('.hovercard') as unknown as FakeElement[]; return all[all.length - 1] ?? null; }, says = (): string => card()?.classList.contains('on') ? card()!.textContent.replace(/\s/g, ' ') : '';
/** A page without a browser, whose texts are written down as they are painted. */
async function withPage(run: (texts: string[]) => void | Promise<void>): Promise<void> {
  const pg = new FakePage(), done = pg.install(), proto = FakeElement.prototype as unknown as Record<string, unknown>, g = globalThis as Record<string, unknown>, window = g.window as Record<string, unknown>, had = new Map<string, unknown>(), put = (name: string, v: unknown): void => { had.set(name, g[name]); g[name] = v; }, texts: string[] = [];
  proto.getContext = () => new Proxy({}, { get: (_, k) => k === 'measureText' ? (s: string) => ({ width: s.length * 6 }) : k === 'fillText' ? (s: string) => { texts.push(s); } : k === 'createLinearGradient' ? () => ({ addColorStop() {} }) : () => ({}), set: () => true });
  put('matchMedia', window.matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} })); put('innerWidth', 1900); put('innerHeight', 900); put('screen', {}); put('getComputedStyle', () => ({ getPropertyValue: () => '' })); window.addEventListener = window.removeEventListener = () => {}; startDevice();
  try { await run(texts); } finally { for (const [k, v] of had) g[k] = v; delete proto.getContext; done(); }
}

test('each stands on the line on its own day, and once more as long after the last low or the highest price so far, at the height it had', () => withPage(texts => {
  const s = stand(), { dots, tags, bands } = s.lay(), at = dots.map(d => `${d.m.kind} ${d.again ? `${d.m.on} again` : d.m.was} ${d.v}`); assert.deepEqual(at, ['top 1400 0.9', 'top 4150 again 0.9', 'top 2850 0.7', 'top 4200 again 0.7', 'low 500 0.05', 'low 1900 0.1', 'low 3350 again 0.1'], 'none for the low whose day is over, and none for the low so far beside today’s reading');
  for (const d of dots) { assert.ok(close(d.x, s.x(d.again ? d.m.on : d.m.was))); assert.ok(close(d.y, s.y(d.v))); } assert.deepEqual(tags, []); assert.deepEqual(bands.map(b => [b.kind, b.x0 < s.x(b.kind === 'top' ? 4150 : 3250), b.x1 > s.x(b.kind === 'top' ? 4200 : 3350), close(b.from, s.x(b.kind === 'top' ? 3250 : 2850))]), [['top', true, true, true], ['low', true, true, true]]);
  s.frame(); assert.deepEqual([...new Set(texts)].sort(), ['2011', '2013', '2015', '2017', 'low so far']); assert.equal(s.marks.far, 4200 - (N - 1));
  // Switched off, or on a chart without this strip, there is nothing; on an earlier day there is what was known then.
  s.page.settings.state.times = false; assert.equal(s.marks.far, 0); assert.deepEqual(s.lay().dots, []); s.page.settings.state.times = true; s.page.maps = false; assert.equal(s.marks.far, 0); s.page.maps = true; s.page.days = { ...s.page.days, n: 1600 }; assert.deepEqual(s.marks.marks.map(m => `${m.kind} ${m.was} ${m.on}`), ['low 500 1800']);
}));
test('a day counted once more that is over by now is shown only with the low it belongs to', () => withPage(() => {
  const s = stand(4400, 1200); s.view.t0 = FROM + 2800 * DAY; assert.deepEqual(s.lay().dots.filter(d => d.m.was === 500), [], 'not by itself'); s.view.t0 = FROM; assert.equal(s.frame(s.x(500), s.y(0.05))!.m.on, 3250); assert.equal(says(), `Price low: ${date(500)}400 days after the top of ${date(100)}Price${macroPrice(20 * 0.99)}All signals5Counted from ${date(2850)}${date(3250)}`);
}));
test('the low so far is named under today’s reading, and has a ring and says its time once it lies clear of it', () => withPage(texts => {
  const s = stand(); s.frame(); assert.equal(s.lay().open?.text, 'low so far'); assert.ok(!s.lay().dots.some(d => d.open)); s.view.t0 = FROM + 3100 * DAY; s.view.t1 = FROM + 3400 * DAY; const on = s.lay().dots.find(d => d.open)!; assert.ok(close(on.x, s.x(3250)) && on.m.kind === 'low'); assert.ok(close(s.lay().open!.x, on.x - 4.2), 'its word begins at its ring: the days that are over lie left of it'); texts.length = 0;
  assert.equal(s.frame(on.x + 4, on.y)!.open, true); assert.equal(says(), `Price low so far: ${date(3250)}400 days after the top of ${date(2850)}Price${macroPrice(200 * 0.99)}All signals12Earlier price tops came 900 to 950 days after their lowAs in 2013${date(4150)}As in 2017${date(4200)}`); assert.ok(!texts.some(q => /NaN|Invalid/.test(q))); assert.ok(texts.some(q => q.replace(/\s/g, ' ') === date(2850)), 'its time begins out of sight: on what day'); assert.equal(s.marks.press(on.x, on.y, true), true); s.frame(); assert.match(says(), /^Price low so far/, 'tapped'); s.marks.untap(); s.frame(); assert.equal(says(), ''); assert.equal(s.marks.kept, 'low3250', 'its time stays');
  // Where the rows leave no room under the ring its word stands beside it.
  const rows = stand(), under = rows.lay().open!, by = rows.lay(under.y + 6).open!; assert.ok(close(under.x + under.w / 2, rows.x(N - 1)) && under.y > rows.y(0.14) + 4, 'a day to come is near: in the middle under its ring'); assert.ok(by.x > rows.x(N - 1) + 4 && by.y + by.h < under.y + 6); assert.deepEqual(rows.lay(under.y + 12).open, under);
  // Once the record is broken that low is one of the lows, and the lows to come are counted from the new record.
  const { h, l } = s.page.days, high = h.slice(), low = l.slice(); high[N - 1] = 1000; s.marks.quiet(); s.page.days = { ...s.page.days, h: high, l: low }; const all = s.lay().words.map(w => w.text); assert.ok(!all.includes('low so far') && s.marks.marks.some(m => m.was === 3250)); s.view.t0 = FROM; s.view.t1 = FROM + 4400 * DAY; assert.equal(s.lay().open?.text, 'top so far');
}));
test('with nothing pointed at a line runs from the low to the band, and where the strip is empty under it stands how long it took', () => withPage(texts => {
  const s = stand(4400), { bands } = s.lay(), top = bands.find(b => b.kind === 'top')!, words = (): string => texts.filter(q => !/^20\d\d$|so far/.test(q)).join(' '), under = { x: top.x0 - 60, y: FOOT + 12, w: W - 4 - (top.x0 - 60), h: 90 }; s.frame(undefined, undefined, false, under); assert.equal(words(), 'Earlier price tops came 900 to 950 days after their low'); assert.ok(texts.every(q => q.length * 6 <= 141));
  // No room under it, on a ring, or a strip without rows: nothing is written there.
  for (const no of [{ ...under, x: top.x1 - 20, w: 60 }, { ...under, h: 14 }, null]) { texts.length = 0; s.frame(undefined, undefined, false, no); assert.equal(words(), ''); } texts.length = 0; s.frame(s.x(4150), s.y(0.9), false, under); assert.ok(!words().includes('Earlier')); assert.equal(s.marks.edge(0), Math.min(...bands.map(b => b.x0))); assert.equal(s.marks.edge(W), W);
}));
test('where the rings to come lie too close for their years, the band says when they are', () => withPage(() => {
  const s = stand(4260, 880, true, { 2850: 0.9 }), { words, dots } = s.lay(); assert.ok(dots.filter(d => d.again && d.m.kind === 'top').length === 2); assert.ok(words.some(w => w.text === '2021'), words.map(w => w.text).join()); const roomy = stand().lay().words.map(w => w.text); assert.ok(!roomy.includes('2021') && roomy.includes('2013') && roomy.includes('2017'));
  // The years on the line find their place first: one ahead that is left out later does not push them about.
  const small = stand(4260, 200, true, { 2850: 0.86 }), all = small.lay(); assert.ok(all.words.some(w => w.text === '2021')); assert.ok(all.words.find(w => w.text === '2017')!.x > small.x(2850));
}));
test('a ring tells its time, twice; pressed it stays, pressed again or elsewhere it goes', () => withPage(texts => {
  const s = stand(), x = s.x(4150), y = s.y(0.9), first = `If it took as long as in 2013: ${date(4150)}900 days after the low of ${date(3250)}The price top of ${date(1400)} came 900 days after its low, with All signals at 90.`; assert.equal(s.frame(x - 60, y), null); assert.equal(says(), ''); assert.equal(s.frame(x + 5, y - 5)!.m.on, 4150); assert.equal(says(), first); assert.equal(texts.filter(q => q === '900 days').length, 2, 'the same time there and here');
  s.frame(); assert.equal(says(), ''); s.frame(s.x(1400), y); assert.equal(says(), `Price top: ${date(1400)}900 days after the low of ${date(500)}Price${macroPrice(300)}All signals90Counted from ${date(3250)}${date(4150)}`);
  // Kept its time stays drawn, and its card is there while a mouse is on it; after a tap it stays until something else is touched.
  assert.equal(s.marks.press(x, y + 4, false), true); texts.length = 0; s.frame(); assert.equal(texts.filter(q => q === '900 days').length, 2, 'kept'); assert.equal(says(), ''); s.frame(x, y); assert.equal(says(), first); assert.equal(s.marks.kept, 'top1400'); s.frame(s.x(1900), s.y(0.1)); assert.ok(says().startsWith(`Price low: ${date(1900)}`), 'what is pointed at comes first'); assert.equal(s.marks.press(x, y, false), true); s.frame(); assert.equal(says(), '');
  s.marks.press(x, y, false); s.frame(); assert.equal(s.marks.press(x - 200, y, false), false, 'a press elsewhere is for whom it is meant'); s.frame(); assert.equal(says(), ''); assert.equal(s.marks.letGo(), false); s.marks.press(x, y, false); assert.equal(s.marks.letGo(), true); s.frame(); assert.equal(says(), '');
}));
test('anywhere in a band beyond the reach of the extension the ring nearest in time is meant; nearer than that the days are the extension’s', () => withPage(() => {
  // Four years lie in reach: with today that much earlier than the rings, they lie beyond it.
  const near = stand(), far = stand(6000), y = near.y(0.1); near.frame(); assert.equal(near.marks.at(near.x(4150) - 5, y, false), null, 'in the band, but off its ring'); far.page.days = { ...far.page.days, n: 3271 }; const late = far.marks.marks.map(m => ({ ...m, on: m.on > 3270 ? m.on + 1000 : m.on })); Object.defineProperty(far.marks, 'marks', { get: () => late }); far.frame();
  assert.equal(far.marks.at(far.x(5150) - 5, y, false)!.m.on, 5150); assert.equal(far.marks.at(far.x(5200) + 6, y, true)!.m.on, 5200); assert.equal(far.marks.at(far.x(5150) - 15, y, false), null, 'before it begins'); const s = near;
  assert.equal(s.marks.at(s.x(3300), s.y(0.5), false), null, 'between the lows a price can be supposed'); assert.equal(s.marks.at(s.x(3350), y, false)!.m.on, 3350);
}));
test('rings that lie on each other are told apart by their years; a year is a place to point at like its ring', () => withPage(() => {
  const s = stand(6000, W, false, { 1400: 0.7, 2850: 0.69 }); s.view.t1 += 12000 * DAY; const { names, dots } = s.lay(), a = names.find(q => q.dot.again && q.dot.year === 2013)!, b = names.find(q => q.dot.again && q.dot.year === 2017)!; assert.ok(Math.hypot(a.dot.x - b.dot.x, a.dot.y - b.dot.y) < 8, 'as good as one ring'); assert.ok(b.x >= a.x + a.w, 'two words');
  s.frame(); for (const q of [a, b]) for (const touch of [false, true]) assert.equal(s.marks.at(q.x + q.w / 2, q.y + 5, touch)!.m, q.dot.m, `${q.dot.year}`); assert.equal(s.marks.at(b.x + b.w / 2, b.y - 9, false)?.m === b.dot.m && Math.hypot(b.dot.x - b.x - b.w / 2, b.dot.y - b.y + 9) > 9, false, 'beside its word nothing is meant'); assert.ok(dots.length > names.length - 1);
}));
test('a ring no price leads to at a steady pace says so', () => withPage(() => {
  const s = stand(), x = s.x(4150), y = s.y(0.9); Object.assign(s.page, { ahead: { fallsShort: (m: { was: number }, v: number) => m.was === 1400 && v === 0.9 ? 0.834 : null } }); s.frame(x, y); assert.match(says(), /with All signals at 90\.At a steady pace, All signals would not read much above 83 by then, however high the price\.$/); s.frame(s.x(4200), s.y(0.7)); assert.ok(!says().includes('steady'));
}));
test('a mark whose day lies out of sight is gone to, with the time it is counted over; one in sight is not', () => withPage(() => {
  const s = stand(), m = s.marks.marks.find(q => q.on === 4150)!; s.frame(); s.marks.show(m); assert.equal(s.went.length, 0); s.view.t1 = FROM + 3300 * DAY; s.marks.show(m); assert.equal(s.went.length, 1); assert.ok(s.view.t1 >= FROM + 4151 * DAY);
  const at = (): number => s.view.xOf(FROM + (m.was + 0.5) * DAY, W), over = (m.was + 0.5) * DAY + FROM; s.view.t0 = over - 300 * DAY; s.view.t1 = over + 700 * DAY; const x = at(); s.marks.show(m); assert.ok(Math.abs(at() - x) < 1e-6, 'the ring that was pressed stays under the hand'); assert.ok(s.view.t1 >= FROM + 4151 * DAY);
  s.view.t0 = over - 900 * DAY; s.view.t1 = over + 100 * DAY; s.marks.show(m); assert.ok(at() > 0 && at() < 0.46 * W, 'one far to the right makes room'); assert.ok(s.view.t1 >= FROM + 4151 * DAY && s.view.t1 - s.view.t0 >= 1000 * DAY);
}));
test('a finger reaches further than a mouse, and shows nothing before it has pressed', () => withPage(() => {
  const s = stand(), x = s.x(3350), y = s.y(0.1); s.frame(x, y, true); assert.equal(says(), ''); assert.equal(s.marks.at(x, y - 16, false), null); assert.equal(s.marks.at(x, y - 16, true)!.m.on, 3350); assert.equal(s.marks.at(s.x(1400) - 20, s.y(0.9), true), null, 'on the line the day beside it is meant'); assert.equal(s.marks.at(s.x(1400) + 12, s.y(0.9), true)!.m.was, 1400);
  assert.equal(s.marks.press(x + 15, y, true), true); s.frame(); assert.ok(says().startsWith(`If it took as long as in 2015: ${date(3350)}500 days after the top of ${date(2850)}`)); s.marks.quiet(); assert.equal(says(), '');
}));
test('rings beyond the plot’s end have a word there, and a press on it goes to them', () => withPage(texts => {
  const s = stand(3300), { tags } = s.lay(); assert.deepEqual(tags.map(q => q.text), ['2021', '2019']); s.frame(); assert.ok(texts.includes('2021')); const [tag] = tags, x = tag!.x + tag!.w / 2, y = tag!.y + tag!.h / 2; s.frame(x, y); assert.equal(says(), `Earlier price tops came 900 to 950 days after their lowCounted from ${date(3250)}${date(4150)} – ${date(4200)}Press to go there`);
  assert.equal(s.marks.press(x, y, false), true); assert.equal(s.went.length, 1); s.frame(); assert.deepEqual(s.lay().tags, []); assert.ok(s.x(4200) < W - 13 && s.x(4200) > W - 60, `${s.x(4200)}`);
  // It stands at the top, and where a ring still in the plot is in its way in the middle: at the foot is today’s.
  const free = stand(3400, 900), near = stand(3400, 900, false, { 1900: 0.95 }); assert.deepEqual(free.lay().tags.map(q => q.y), [TOP + 1]); assert.ok(near.lay().dots.some(d => d.again && d.m.on === 3350)); assert.deepEqual(near.lay().tags.map(q => q.y), [(TOP + FOOT) / 2 - 7.5]);
  // With a short stretch in view it takes in the whole time they are counted over; far in the past there is no word.
  const q = stand(); q.view.t0 = FROM + 3150 * DAY; q.view.t1 = FROM + 3340 * DAY; const [t] = q.lay().tags; q.frame(); q.marks.press(t!.x + 5, t!.y + 5, true); assert.ok(q.x(3250) > 0 && q.x(4200) < W); q.view.t0 = FROM; q.view.t1 = FROM + 2000 * DAY; assert.deepEqual(q.lay().tags, []);
}));
test('what would lie under the bells at the right end counts as out of sight: its word stands left of them, and a press on it brings the ring there too', () => withPage(() => {
  const s = stand(4300), chart = s.page.chart as { bells?: { room: number } }, clear = s.lay(); assert.ok(clear.dots.some(d => d.m.on === 4200 && d.again)); assert.deepEqual(clear.tags, []);
  const room = Math.ceil(W - s.x(4200)) + 6; chart.bells = { room }; const held = s.lay(); assert.ok(!held.dots.some(d => d.m.on === 4200 && d.again)); const [tag] = held.tags; assert.ok(tag && tag.x + tag.w <= W - room); for (const q of held.words) assert.ok(q.x + q.w <= W - room, q.text);
  s.frame(); assert.equal(s.marks.press(tag.x + 5, tag.y + 5, false), true); assert.ok(s.x(4200) < W - room - 13, `${s.x(4200)}`); assert.deepEqual(s.lay().tags, []);
}));
test('years: rings on each other share a word, and one without a free side has none', () => {
  const wide = (q: string): number => q.length * 6, room = { x: 0, y: 0, w: 400, h: 60 }, at = (x: number, y: number, year: number) => ({ x, y, year, sides: ['left', 'right', 'over', 'under'] as const }), texts = (q: ReturnType<typeof placeYears>): string[] => q.map(w => w.text), ring = (x: number, y: number) => ({ x: x - 5, y: y - 5, w: 10, h: 10 });
  const two = placeYears([at(200, 30, 2017), at(204, 31, 2021), at(300, 30, 2013)], [], wide, room); assert.deepEqual(texts(two), ['2017 · 2021', '2013']); assert.ok(two[0]!.x + wide('2017 · 2021') < 200 - 4 && two[1]!.x + 24 < 300 - 4);
  // On the left another ring is in the way, so it goes to the right; with both sides taken over it; nowhere at all: none.
  assert.ok(placeYears([at(200, 30, 2017)], [ring(185, 30)], wide, room)[0]!.x > 200); const over = placeYears([at(200, 30, 2017)], [ring(185, 30), ring(215, 30)], wide, room)[0]!; assert.ok(over.y < 30 && Math.abs(over.x + 12 - 200) < 1); assert.deepEqual(placeYears([at(12, 6, 2017)], [ring(28, 6)], wide, { x: 0, y: 0, w: 34, h: 12 }), []);
});
