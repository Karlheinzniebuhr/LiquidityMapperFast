// What followed the earlier times, on the chart (macro/followed-view.ts, macro/followed-paint.ts): what a press shows, what its row says, where the chart goes and when it goes again. Every price here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import { FakeElement, FakePage } from './fake-dom.mts';
import { startDevice } from '../src/app/device.ts';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import type { GuestRoom, Pointer } from '../src/app/macro/chart.ts';
import type { MacroPage } from '../src/app/macro/page.ts';
import { MacroView } from '../src/app/macro/scale.ts';
import { MacroStore } from '../src/app/macro/state.ts';
import type { Asked } from '../src/app/macro/streak-card.ts';
import { streakOn, type Side } from '../src/app/macro/streaks.ts';
import { PALETTES } from '../src/app/theme.ts';

const { FollowedView, keyOf } = await import('../src/app/macro/followed-view.ts'), { grewText, spread } = await import('../src/app/macro/followed-paint.ts');

const FROM = Date.UTC(2015, 0, 1), W = 1000, H = 400;
/** Days over (+) and under (−) a line at $100, and how far from it, one run after another. */
const about = (...runs: [number, number][]): Float64Array => Float64Array.from(runs.flatMap(([off, n]) => Array.from({ length: n }, () => 100 + off)));
/** Three times under the line and twice back over it: day 200 (for 60 days), 460 (for 10), 870 (for 40, then up to $300), and the last one 1,310, 31 days ago. */
const PRICE = about([20, 200], [-20, 60], [20, 200], [-30, 10], [50, 400], [-10, 40], [200, 400], [-40, 31]), LAST = PRICE.length - 1;

interface Went { readonly t0: number; readonly t1: number }
function stand(c = PRICE, more: { line?: Float64Array | null; strip?: Float64Array } = {}) {
  const went: Went[] = [], spans: unknown[] = [], guide: string[] = [], settings = new MacroStore(), all: Days = { from: FROM, n: c.length, o: c, h: c, l: c, c, v: c }, end = FROM + c.length * DAY, row = document.createElement('div') as unknown as FakeElement; row.hidden = true;
  const chart = { view: new MacroView({ t0: end - 300 * DAY, t1: end + 100 * DAY, p0: 20, p1: 2000 }), plotW: W, plotH: H, flat: 0, striped: false, endRoom: 12, narrow: false, legendRight: 0, legendBottom: 0, auto: true, held: null as unknown, prices: { p0: 1, p1: 2 }, over: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    lines: more.line === null ? [] : [{ id: 'avg', name: 'Average', by: 1, color: '#aa7700', data: more.line ?? new Float64Array(c.length).fill(100) }], strips: more.strip ? [{ id: 'ratio', name: 'Ratio', color: '#335577', data: more.strip, log: false, say: (v: number) => v.toFixed(1) }] : [],
    nameOf: (l: { name: string }) => l.name, lineUnder: () => null as unknown, bodyInk: (up: boolean) => up ? '#0a0' : '#a00', go: (t0: number, t1: number) => { went.push({ t0, t1 }); chart.view.t0 = t0; chart.view.t1 = t1; chart.auto = true; }, invalidate() { /* painted anew */ }, invalidateOver() { /* painted anew */ } };
  const page = { chart, days: all, settings, followedLine: row, folded: false, replaying: false, pulling: false, course: { running: false }, tour: { running: false }, compass: { signs: (_: string): { day: number; to: Side }[] => [] }, spanNow: () => null as string | null, span: (s: unknown) => { spans.push(s); }, refresh: () => { view.refresh(); view.say(); }, toGuide: (s: string) => { guide.push(s); } };
  const view = new FollowedView(page as unknown as MacroPage), press = (day = LAST, id = 'avg', at: number | null = null, to: Side = 'below') => view.press({ id, at, day, to, color: '#aa7700' }); settings.subscribe(() => page.refresh());
  const point = (day: number, price = 1): void => { const q: Pointer = { x: chart.view.xOf(FROM + (day + 0.5) * DAY, W), y: chart.view.yOf(price, H), region: 'plot', touch: false, alt: false }; view.heed(q); };
  return { view, page, chart, row, went, spans, guide, press, point, words: () => (row.querySelector('.mc-hz-words')!.children as FakeElement[]).map(q => q.textContent) };
}
/** A page without a browser; what is painted is written down as the texts and the lines there were. */
async function withPage(run: (drawn: { texts: string[]; strokes: number }) => void | Promise<void>, slim = false): Promise<void> {
  const pg = new FakePage(), done = pg.install(), proto = FakeElement.prototype as unknown as Record<string, unknown>, g = globalThis as Record<string, unknown>, window = g.window as Record<string, unknown>, had = new Map<string, unknown>(), put = (name: string, v: unknown): void => { had.set(name, g[name]); g[name] = v; }, drawn = { texts: [] as string[], strokes: 0 };
  proto.getContext = () => new Proxy({}, { get: (_, k) => k === 'measureText' ? (s: string) => ({ width: s.length * 6 }) : k === 'fillText' ? (s: string) => { drawn.texts.push(s); } : k === 'stroke' ? () => { drawn.strokes++; } : () => ({}), set: () => true });
  put('matchMedia', window.matchMedia = (q: string) => ({ matches: q.includes('reduce') || (slim && q.includes('coarse')), addEventListener() {}, removeEventListener() {} })); put('innerWidth', slim ? 390 : 1600); put('innerHeight', slim ? 844 : 900); put('screen', {}); window.addEventListener = window.removeEventListener = () => {}; startDevice();
  put('Path2D', class { moveTo() {} lineTo() {} closePath() {} }); try { await run(drawn); } finally { for (const [k, v] of had) g[k] = v; delete proto.getContext; done(); }
}
const room = (s: ReturnType<typeof stand>): GuestRoom => ({ w: W, h: H, axisX: W, axisW: 60, view: s.chart.view, days: s.page.days, p: PALETTES.daylight, narrow: false } as unknown as GuestRoom);
const paint = (s: ReturnType<typeof stand>): void => { const ctx = (document.createElement('canvas') as unknown as { getContext(k: string): CanvasRenderingContext2D }).getContext('2d'); s.view.behind(ctx, room(s)); s.view.over(ctx, room(s)); };

test('a press shows what followed the earlier times, and the row says of what: pressed again it goes, and the chart back to where it stood', () => withPage(() => {
  const s = stand(), { view, chart, row, went } = s, was = { t0: chart.view.t0, t1: chart.view.t1 }, start = FROM + 1310 * DAY; assert.equal(view.on, false); assert.equal(view.least, 0); assert.equal(view.does({ id: 'avg', at: null, day: LAST, to: 'below', color: '' }), 'see'); assert.equal(row.hidden, true);
  assert.equal(s.press(), true); assert.equal(view.on, true); assert.equal(row.hidden, false); assert.deepEqual(s.words(), ['Average: price went below it on Aug 3, 2018', '3 earlier times', 'price ended higher in 3 of 3']);
  assert.equal(view.does({ id: 'avg', at: null, day: 1320, to: 'below', color: '' }), 'hide', 'the same time: another press puts it away'); assert.equal(view.does({ id: 'avg', at: null, day: 880, to: 'below', color: '' }), 'see');
  // Thirty days have gone by since: the lines run a year past today.
  assert.equal(view.least, 365); assert.ok(view.spare > 60); assert.equal(went.length, 1); assert.ok(went[0]!.t0 < start && went[0]!.t1 > start + 395 * DAY);
  const held = view.reach(chart.view.t0, chart.view.t1)!; assert.ok(Math.abs(held.lo / (60 * 80 / 80) - 1) < 0.2 && held.free >= held.hi, JSON.stringify(held));
  assert.equal(s.press(), true); assert.equal(view.on, false); assert.equal(row.hidden, true); assert.equal(view.least, 0); assert.deepEqual(went.at(-1), was);
}));
test('a chart that a hand has moved since stays where it is; one that had a span by name goes back to that', () => withPage(() => {
  const s = stand(), { view, chart, went } = s; s.press(); chart.view.t0 -= 200 * DAY; assert.equal(view.letGo(), true); assert.equal(went.length, 1); assert.equal(view.letGo(), false);
  const n = stand(); n.page.spanNow = () => 'all'; n.press(); n.view.letGo(); assert.deepEqual(n.spans, ['all']); assert.equal(n.went.length, 1);
}));
test('pressed at another time it goes there, with nothing in it that was not known on that day', () => withPage(() => {
  const s = stand(), { view } = s; s.press(); assert.equal(s.press(880), true); assert.deepEqual(s.words(), ['Average: price went below it on May 20, 2017', '2 earlier times', 'price ended higher in 2 of 2']);
  s.press(900); assert.equal(view.on, false, 'the same time once more: it goes'); assert.equal(s.press(300, 'avg', null, 'above'), false); assert.equal(view.on, false, 'the first time back over it has none before it'); assert.equal(s.press(210), false); assert.equal(view.does({ id: 'avg', at: null, day: 210, to: 'below', color: '' }), null);
  // Ten days under it had been no month: the way back after them is none to start from, the one after forty is.
  s.press(480); assert.equal(s.words()[0], 'Average: price went below it on Apr 5, 2016'); s.press(940, 'avg', null, 'above'); assert.deepEqual(s.words(), ['Average: price went above it on Jun 29, 2017', '1 earlier time', 'price ended higher in 1 of 1']);
}));
test('with the chart cut at a day of the past it starts from the last time by then, and says so where there was none', () => withPage(() => {
  const s = stand(), { view, page } = s, all = page.days; s.press(); page.replaying = true; page.days = { ...all, n: 875 }; page.refresh(); assert.equal(s.words()[0], 'Average: price went below it on May 20, 2017'); assert.equal(s.words()[1], '2 earlier times'); assert.equal(view.least, 365);
  page.days = { ...all, n: 210 }; page.refresh(); assert.deepEqual(s.words(), ['Average: price went below it on Jul 20, 2015', 'no earlier time']); page.days = { ...all, n: 150 }; page.refresh(); assert.deepEqual(s.words(), ['Average: not crossed by then']); assert.equal(view.on, true); assert.equal(view.least, 0); assert.equal(view.reach(0, 1), null); assert.doesNotThrow(() => { paint(s); s.point(100); });
  page.days = all; page.refresh(); assert.equal(s.words()[0], 'Average: price went below it on Aug 3, 2018');
}));
test('a line pulled while they are up: they stay until the hand lets go, then start from the last time at its new place, and the chart goes there', () => withPage(async () => {
  // From 160 down to 120 on day 460, and to 80 on day 760.
  const c = about([60, 200], [-20, 60], [60, 200], [20, 300], [-20, 50]), s = stand(c), { view, chart, page, went } = s; s.press(c.length - 1); const said = s.words(), reach = view.reach(0, 9e15); assert.equal(said[0], 'Average: price went below it on Jan 30, 2017'); assert.equal(went.length, 1);
  const put = (at: number): void => { chart.lines = [{ ...chart.lines[0]!, data: new Float64Array(c.length).fill(at) }]; page.refresh(); }; page.pulling = true; put(150); assert.deepEqual(s.words(), said); assert.deepEqual(view.reach(0, 9e15), reach, 'the prices do not move under the hand'); await Promise.resolve(); assert.equal(went.length, 1);
  page.pulling = false; page.refresh(); assert.equal(s.words()[0], 'Average: price went below it on Apr 5, 2016'); await Promise.resolve(); assert.equal(went.length, 2); assert.ok(went[1]!.t0 < FROM + 460 * DAY && went[1]!.t1 > FROM + 900 * DAY);
  // Back in its place it starts from there again; let go, the chart is where it stood before the first press.
  put(100); assert.deepEqual(s.words(), said); await Promise.resolve(); view.letGo(); assert.equal(Math.round((went.at(-1)!.t1 - FROM) / DAY), c.length + 100);
}));
test('how far ahead the lines run is chosen, and so is their size: as they were, or at today’s swings', () => withPage(() => {
  const s = stand(), { view, page } = s; s.press(); page.settings.set({ followed: { months: 6, calm: false } }); assert.equal(view.least, 183); page.settings.set({ followed: { months: 24, calm: false } }); assert.equal(view.least, 731);
  const lively = Float64Array.from(PRICE, (p, i) => p * (1 + (i < 800 ? 0.05 : 0.005) * (i % 2 ? 1 : -1))), q = stand(lively); q.press(); const far = q.view.reach(0, 9e15)!; q.page.settings.set({ followed: { months: 12, calm: true } }); const near = q.view.reach(0, 9e15)!; assert.ok(near.lo > far.lo && near.free < far.free, 'less far either way'); assert.equal(q.words()[2], 'at today’s swings', 'and the row says so'); q.page.settings.set({ followed: { months: 12, calm: false } }); assert.ok(!q.words().includes('at today’s swings'));
}));
test('it goes with the line it stands on, with the tour and the course, and while the chart measures from a line', () => withPage(async () => {
  for (const off of [(s: ReturnType<typeof stand>) => { s.chart.lines = []; }, (s: ReturnType<typeof stand>) => { s.page.course.running = true; }, (s: ReturnType<typeof stand>) => { s.page.tour.running = true; }, (s: ReturnType<typeof stand>) => { s.page.folded = true; }, (s: ReturnType<typeof stand>) => { s.page.settings.set({ measure: 'avg' }); }, (s: ReturnType<typeof stand>) => { s.page.days = { ...s.page.days, n: 0 }; }]) {
    const s = stand(), was = s.chart.view.t0; s.press(); off(s); s.page.refresh(); assert.equal(s.view.on, false); assert.equal(s.row.hidden, true); await Promise.resolve(); if (s.page.folded) assert.equal(s.went.at(-1)!.t0, was, 'under the folded history the chart goes back');
  }
}));
test('a level in a strip is crossed as a line is, by the strip’s own reading', () => withPage(() => {
  const s = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, p => p / 100) }); assert.equal(s.press(LAST, 'ratio', 1), true); assert.deepEqual(s.words().slice(0, 2), ['Ratio: went below 1.0 on Aug 3, 2018', '3 earlier times']);
  assert.equal(s.press(LAST, 'ratio', 1.1), true, 'another level is another question'); assert.equal(s.words()[0], 'Ratio: went below 1.1 on Aug 3, 2018'); assert.equal(s.press(LAST, 'ratio', 2.5), false, 'nor is one it was over but once'); assert.equal(s.press(LAST, 'none', 1), false); assert.equal(s.view.on, true); assert.deepEqual(s.chart.held, { id: 'ratio', at: 1.1, day: 1310, color: s.chart.strips[0]!.color }, 'the level stays drawn in its strip'); s.view.letGo(); assert.equal(s.chart.held, null);
}));
test('a signal of the Compass is followed by its own days, not by each crossing of its level', () => withPage(() => {
  const ratio = Float64Array.from(PRICE, p => p / 100), s = stand(PRICE, { strip: ratio }); s.page.compass = { signs: kind => kind === 'deep' ? [205, 875, 1312].map(day => ({ day, to: 'below' as const })) : [] };
  const key = (day: number) => ({ id: 'ratio', at: 0.9, day, to: 'below' as const, color: '#113377', mark: 'deep' as const }); assert.equal(s.view.does(key(205)), null, 'the first of its kind'); assert.equal(s.view.press(key(1312)), true);
  assert.deepEqual(s.words(), ['Ratio: Deep value on Aug 5, 2018', '2 earlier times', 'price ended higher in 2 of 2']); assert.deepEqual(s.chart.held, { id: 'ratio', at: 0.9, day: -1, color: '#335577' }); assert.equal(s.view.does(key(1312)), 'hide'); assert.equal(s.view.does({ ...key(1312), mark: undefined }), 'see', 'the level itself is another question');
  assert.equal(s.view.press(key(875)), true); assert.equal(s.words()[1], '1 earlier time'); assert.equal(s.view.press(key(875)), true); assert.equal(s.view.on, false);
}));
test('the side is the one the card of that place speaks of: a stretch under way, a short way back in it too, and once it is over the way back', () => {
  const to = (day: number): Side => { const read = (i: number): number => PRICE[i]!, line = (): number => 100; return keyOf({ id: 'avg', at: null, day, color: '', streak: streakOn(read, line, 'below', day, PRICE.length) } as Asked).to; };
  assert.deepEqual([215, 259, 275, 288, 289, 465, 480, 499, 500, LAST].map(to), ['below', 'below', 'below', 'below', 'above', 'below', 'below', 'above', 'above', 'below']);
});
test('pointed at, the row counts on that day, and near a line its own time is told', () => withPage(drawn => {
  const s = stand(), { view } = s; s.press(); s.point(1310 + 5, 3000); assert.equal(s.words()[2], 'price was higher in 0 of 3 after 5 days'); s.point(1310 + 1, 3000); assert.equal(s.words()[2], 'price was higher in 0 of 3 after 1 day'); s.point(1310 + 100, 3000); assert.equal(s.words()[2], 'price was higher in 3 of 3 after 100 days'); assert.equal(view.pointed, true); s.point(1200, 3000); assert.equal(s.words()[2], 'price ended higher in 3 of 3'); assert.equal(view.pointed, false);
  s.point(1310 + 100, 60 * 300 / 90); const card = document.querySelector('.hovercard')! as unknown as FakeElement; assert.ok(card.classList.contains('on')); assert.match(card.textContent!, /May 20, 2017/); assert.match(card.textContent!, /after 100 days\+233\s%/); assert.match(card.textContent!, /Back above the line, after 40 days/); view.heed(null); assert.ok(!card.classList.contains('on'));
  // At rest each has its year and what it had come to at its end, this time what it has come to so far, and all of them count from the price it began at.
  const said = (): string[] => { drawn.texts.length = 0; paint(s); return drawn.texts.map(q => q.replace(/\s%/, '%')); }, count = (all: string[], q: string): number => all.filter(o => o === q).length;
  assert.deepEqual(said(), ['2015', '+88%', '2016', '+114%', '2017', '+233%', '', 'from $60.00', 'this time so far', '0%']);
  // On a day pointed at its own figures stand beside the pointer, and those at the ends stay what they are; this time is among them on the days it has seen.
  s.point(1310 + 20, 3000); const on = said(); assert.equal(count(on, 'this time'), 1); assert.equal(count(on, 'this time so far'), 1); assert.equal(count(on, '2015'), 2); assert.equal(count(on, '+88%'), 1); assert.equal(count(on, '0%'), 4, on.join('|')); s.point(1310 + 100, 3000); assert.equal(count(said(), 'this time'), 0);
}));
test('a time that is not that old yet is called so, by its month where the year has two', () => withPage(drawn => {
  // Under the line on day 200, 300 and 400 of 2015 and 2016, the last but one only a hundred days before this time.
  const s = stand(about([20, 200], [-20, 40], [20, 60], [-30, 40], [20, 60], [-10, 21])); s.press(s.page.days.n - 1); assert.deepEqual(s.words(), ['Average: price went below it on Feb 5, 2016', '2 earlier times', 'price ended higher in 0 of 0'].slice(0, 2)); drawn.texts.length = 0; paint(s);
  assert.ok(drawn.texts.includes('Jul 2015 so far') && drawn.texts.includes('Oct 2015 so far') && drawn.texts.includes('this time so far'), drawn.texts.join('|'));
  // The count is of those that have come as far as the day pointed at, and the row says how many have not.
  s.point(400 + 150, 100); assert.deepEqual(s.words().slice(1), ['2 earlier times', 'price was higher in 1 of 1 after 150 days', '1 too recent']); s.point(400 + 100, 100); assert.deepEqual(s.words().slice(1), ['2 earlier times', 'price was higher in 1 of 2 after 100 days']);
}));
test('the figures of a day stand left of the pointer and the card right of it; without room for them there both go right', () => withPage(() => {
  const s = stand(), { view, chart } = s, at: { x: number; text: string }[] = []; s.press(); const ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? (q: string) => ({ width: q.length * 6 }) : k === 'fillText' ? (text: string, x: number) => { at.push({ x, text }); } : () => ({}), set: () => true }) as unknown as CanvasRenderingContext2D;
  const day = (n: number): { x: number; text: string }[] => { s.point(1310 + n, 3000); at.length = 0; view.over(ctx, room(s)); return at.filter(q => q.text === '2016'); }, xOn = (n: number): number => chart.view.xOf(FROM + (1310 + n + 0.5) * DAY, W);
  const mid = day(200); assert.equal(mid.length, 2); assert.ok(mid.some(q => q.x < xOn(200) - 20)); chart.go(FROM + 1308 * DAY, FROM + 1900 * DAY); const early = day(20); assert.ok(early.some(q => q.x > xOn(20) && q.x < xOn(20) + 20), JSON.stringify(early));
}));
test('a press on the arrow of another time goes there, and the ? opens the Guide', () => withPage(() => {
  const s = stand(), { view, chart } = s; s.press(); chart.go(FROM, FROM + 2000 * DAY); paint(s); const x = chart.view.xOf(FROM + 870.5 * DAY, W), y = chart.view.yOf(100, H) - 11; assert.equal(view.cursor(x, y), 'pointer'); assert.equal(view.cursor(x, y + 60), ''); assert.equal(view.click(x, y + 60, false), false); assert.equal(view.click(x, y, false), true); assert.equal(s.words()[0], 'Average: price went below it on May 20, 2017');
  (s.row.querySelector('.script-row-about') as unknown as HTMLElement).onclick!({} as never); assert.deepEqual(s.guide, ['macro-followed']); (s.row.querySelector('.script-row-off') as unknown as HTMLElement).onclick!({} as never); assert.equal(view.on, false); assert.equal(view.click(x, y, false), false);
}));
test('on a phone the row says it in two lines: what was crossed and when, and how many times stood higher', () => withPage(() => { const s = stand(); s.press(); assert.ok(s.row.classList.contains('slim')); assert.deepEqual(s.words(), ['Average: price went below it on Aug 3, 2018', '3 earlier times · price ended higher in 3 of 3']); }, true));

test('words at the lines’ ends stand apart in the order of the lines, inside the plot, and near their own', () => {
  const at = spread([100, 102, 300, 101, 390, 395], 14, 10, 391); const order = [0, 3, 1, 2, 4, 5]; for (let i = 1; i < order.length; i++) assert.ok(at[order[i]!]! - at[order[i - 1]!]! >= 14 - 1e-9, at.join(' ')); assert.ok(Math.min(...at) >= 10 && Math.max(...at) <= 391); assert.equal(at[2], 300);
  assert.deepEqual(spread([], 14, 0, 100), []); assert.deepEqual(spread([-50], 14, 10, 100), [10]); assert.deepEqual(spread([500], 14, 10, 100), [100]); const many = spread([50, 50, 50], 14, 0, 400); assert.deepEqual(many, [36, 50, 64]);
});
test('a growth is always said in per cent', () => { assert.match(grewText(1.78), /^\+78\s%$/); assert.match(grewText(0.7), /^−30\s%$/); assert.match(grewText(12), /^\+1,100\s%$/); });
