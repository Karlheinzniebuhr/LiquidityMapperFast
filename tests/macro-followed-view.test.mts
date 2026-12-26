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

const { FollowedView, keyOf } = await import('../src/app/macro/followed-view.ts'), { grewText, namesOver, spread } = await import('../src/app/macro/followed-paint.ts'), { closeMenus } = await import('../src/app/menu.ts');

const FROM = Date.UTC(2015, 0, 1), W = 1000, H = 400;
/** Days over (+) and under (−) a line at $100, and how far from it, one run after another. */
const about = (...runs: [number, number][]): Float64Array => Float64Array.from(runs.flatMap(([off, n]) => Array.from({ length: n }, () => 100 + off)));
/** Three times under the line and twice back over it: day 200 (for 60 days), 460 (for 10), 870 (for 40, then up to $300), and the last one 1,310, 31 days ago. */
const PRICE = about([20, 200], [-20, 60], [20, 200], [-30, 10], [50, 400], [-10, 40], [200, 400], [-40, 31]), LAST = PRICE.length - 1;
/** After how many of 100 days between two the price was higher so many days on, counted one by one. */
const usual = (from: number, to: number, on: number, c = PRICE): number => { const days = Array.from({ length: to - on - from + 1 }, (_, i) => from + i); return Math.round(100 * days.filter(d => c[d + on]! > c[d]!).length / days.length); };
const FOLLOWED = { months: 12, calm: false, today: false } as const;

interface Went { readonly t0: number; readonly t1: number }
function stand(c = PRICE, more: { line?: Float64Array | null; strip?: Float64Array } = {}) {
  const went: Went[] = [], spans: unknown[] = [], guide: string[] = [], taught: unknown[] = [], settings = new MacroStore(), all: Days = { from: FROM, n: c.length, o: c, h: c, l: c, c, v: c }, end = FROM + c.length * DAY, row = document.createElement('div') as unknown as FakeElement; row.hidden = true;
  const chart = { view: new MacroView({ t0: end - 300 * DAY, t1: end + 100 * DAY, p0: 20, p1: 2000 }), plotW: W, plotH: H, flat: 0, striped: false, endRoom: 12, narrow: false, legendRight: 0, legendBottom: 0, auto: true, held: null as { lit: number } | null, heldAt: [] as { x: number; y: number; day: number }[], heldY: NaN, earlier: 'off', hushed: 1, hush: (why: string, on: boolean, left = 0.5) => { assert.equal(why, 'earlier'); chart.hushed = on ? left : 1; }, prices: { p0: 1, p1: 2 }, over: { getBoundingClientRect: () => ({ left: 0, top: 0 }) },
    lines: more.line === null ? [] : [{ id: 'avg', name: 'Average', by: 1, color: '#aa7700', data: more.line ?? new Float64Array(c.length).fill(100) }], strips: more.strip ? [{ id: 'ratio', name: 'Ratio', color: '#335577', data: more.strip, log: false, say: (v: number) => v.toFixed(1) }] : [],
    nameOf: (l: { name: string }) => l.name, lineAt: () => null as unknown, bodyInk: (up: boolean) => up ? '#0a0' : '#a00', go: (t0: number, t1: number) => { went.push({ t0, t1 }); chart.view.t0 = t0; chart.view.t1 = t1; chart.auto = true; }, invalidate() { /* painted anew */ }, invalidateOver() { /* painted anew */ } };
  const page = { chart, days: all, settings, followedLine: row, folded: false, replaying: false, pulling: false, course: { running: false, take: (id: unknown) => { taught.push(id); } }, tour: { running: false }, compass: { signs: (_: string): { day: number; to: Side }[] => [] }, spanNow: () => null as string | null, span: (s: unknown) => { spans.push(s); }, refresh: () => { view.refresh(); view.say(); }, toGuide: (s: string) => { guide.push(s); } };
  const view = new FollowedView(page as unknown as MacroPage), press = (day = LAST, id = 'avg', at: number | null = null, to: Side = 'below') => view.press({ id, at, day, to, color: '#aa7700' }); settings.subscribe(() => page.refresh());
  const point = (day: number, price = 1): void => { const q: Pointer = { x: chart.view.xOf(FROM + (day + 0.5) * DAY, W), y: chart.view.yOf(price, H), region: 'plot', touch: false, alt: false }; view.heed(q); };
  return { view, page, chart, row, went, spans, guide, taught, press, point, far: () => row.querySelector('.mc-by')!.textContent, words: () => (row.querySelector('.mc-hz-words')!.children as FakeElement[]).map(q => q.textContent.replace(/\s/g, ' ')) };
}
/** A page without a browser; what is painted is written down as the texts and the lines there were. */
async function withPage(run: (drawn: { texts: string[]; strokes: number }) => void | Promise<void>, slim = false): Promise<void> {
  const pg = new FakePage(), done = pg.install(), proto = FakeElement.prototype as unknown as Record<string, unknown>, g = globalThis as Record<string, unknown>, window = g.window as Record<string, unknown>, had = new Map<string, unknown>(), put = (name: string, v: unknown): void => { had.set(name, g[name]); g[name] = v; }, drawn = { texts: [] as string[], strokes: 0 };
  proto.getContext = () => new Proxy({}, { get: (_, k) => k === 'measureText' ? (s: string) => ({ width: s.length * 6 }) : k === 'fillText' ? (s: string) => { drawn.texts.push(s); } : k === 'stroke' ? () => { drawn.strokes++; } : () => ({}), set: () => true });
  put('matchMedia', window.matchMedia = (q: string) => ({ matches: q.includes('reduce') || (slim && q.includes('coarse')), addEventListener() {}, removeEventListener() {} })); put('innerWidth', slim ? 390 : 1600); put('innerHeight', slim ? 844 : 900); put('screen', {}); put('getComputedStyle', () => ({ getPropertyValue: () => '', borderLeftWidth: '1', borderRightWidth: '1' })); window.addEventListener = window.removeEventListener = () => {}; startDevice();
  put('Path2D', class { moveTo() {} lineTo() {} closePath() {} }); try { await run(drawn); } finally { for (const [k, v] of had) g[k] = v; delete proto.getContext; done(); }
}
const room = (s: ReturnType<typeof stand>): GuestRoom => ({ w: W, h: H, axisX: W, axisW: 60, view: s.chart.view, days: s.page.days, p: PALETTES.daylight, narrow: false } as unknown as GuestRoom);
const paint = (s: ReturnType<typeof stand>): void => { const ctx = (document.createElement('canvas') as unknown as { getContext(k: string): CanvasRenderingContext2D }).getContext('2d'); s.view.behind(ctx, room(s)); s.view.over(ctx, room(s)); };

test('a press shows what followed the earlier times, and the row says of what: pressed again it goes, and the chart back to where it stood', () => withPage(() => {
  const s = stand(), { view, chart, row, went } = s, was = { t0: chart.view.t0, t1: chart.view.t1 }, start = FROM + 1310 * DAY; assert.equal(view.on, false); assert.equal(view.least, 0); assert.equal(view.does({ id: 'avg', at: null, day: LAST, to: 'below', color: '' }), 'see'); assert.equal(row.hidden, true);
  assert.equal(s.press(), true); assert.equal(view.on, true); assert.equal(row.hidden, false); assert.deepEqual(s.words(), ['Average: price went below it on Aug 3, 2018', 'Day 30: this time 0 %, earlier ones 0 % to +114 %', `Day 395: 3 of 3 higher, usual since 2015: ${usual(200, 1310, 395)} in 100`]); assert.equal(usual(200, 1310, 395), 93); assert.equal(s.far(), '12 more months');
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
  const s = stand(), { view } = s; s.press(); assert.equal(s.press(880), true); assert.deepEqual(s.words(), ['Average: price went below it on May 20, 2017', 'Day 365: this time +233 %, above all earlier ones (+88 % to +114 %)', `2 of 2 higher, usual since 2015: ${usual(200, 870, 365)} in 100`], 'a year of it is over: all of them end on the same day'); assert.equal(s.far(), '12 months');
  s.press(900); assert.equal(view.on, false, 'the same time once more: it goes'); assert.equal(s.press(300, 'avg', null, 'above'), false); assert.equal(view.on, false, 'the first time back over it has none before it'); assert.equal(s.press(210), false); assert.equal(view.does({ id: 'avg', at: null, day: 210, to: 'below', color: '' }), null);
  // Ten days under it had been no month: the way back after them is none to start from, the one after forty is.
  s.press(480); assert.equal(s.words()[0], 'Average: price went below it on Apr 5, 2016'); s.press(940, 'avg', null, 'above'); assert.deepEqual(s.words(), ['Average: price went above it on Jun 29, 2017', 'Day 365: this time 0 %, the earlier one +25 %', `1 of 1 higher, usual since 2015: ${usual(260, 910, 365)} in 100`]);
}));
test('with the chart cut at a day of the past it starts from the last time by then, and says so where there was none', () => withPage(() => {
  const s = stand(), { view, page } = s, all = page.days; s.press(); page.replaying = true; page.days = { ...all, n: 875 }; page.refresh(); assert.equal(s.words()[0], 'Average: price went below it on May 20, 2017'); assert.equal(s.words()[1], 'Day 4: this time 0 %, earlier ones 0 % to 0 %'); assert.equal(s.row.querySelector('.mc-fw-days'), null, 'four days are too few to be looked at alone'); assert.equal(view.least, 365);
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
test('how far ahead the lines run is chosen, and so is their size: as they were, or scaled to today’s swings', () => withPage(() => {
  const s = stand(), { view, page } = s; s.press(); page.settings.set({ followed: { ...FOLLOWED, months: 6 } }); assert.equal(view.least, 183); assert.equal(s.far(), '6 more months'); page.settings.set({ followed: { ...FOLLOWED, months: 24 } }); assert.equal(view.least, 731);
  const lively = Float64Array.from(PRICE, (p, i) => p * (1 + (i < 800 ? 0.05 : 0.005) * (i % 2 ? 1 : -1))), q = stand(lively); q.press(); const far = q.view.reach(0, 9e15)!; q.page.settings.set({ followed: { ...FOLLOWED, calm: true } }); const near = q.view.reach(0, 9e15)!; assert.ok(near.lo > far.lo && near.free < far.free, 'less far either way'); assert.equal(q.words()[3], 'scaled to today’s swings', 'and the row says so'); q.page.settings.set({ followed: FOLLOWED }); assert.ok(!q.words().includes('scaled to today’s swings'));
}));
test('the days there are so far, alone: a press on their sentence shows them across the whole chart, whose own lines step far back, and another brings the months back', () => withPage(() => {
  const s = stand(), { view, chart, went, page } = s, press = (): void => { (s.row.querySelector('.mc-fw-days') as FakeElement).click(); }; s.press(); assert.equal(chart.earlier, 'on'); assert.equal(chart.hushed, 0.5); page.settings.set({ followed: { ...FOLLOWED, months: 24 } });
  press(); assert.equal(page.settings.state.followed.months, 0); assert.equal(s.far(), 'First 30 days'); assert.equal(view.least, 1); assert.equal(chart.earlier, 'days'); assert.ok(chart.hushed < 0.3); assert.equal(went.length, 2); assert.ok(went[1]!.t0 < FROM + 1310 * DAY && went[1]!.t1 > FROM + 1340 * DAY && went[1]!.t1 - went[1]!.t0 < 60 * DAY);
  assert.deepEqual(s.words().slice(1), ['Day 30: this time 0 %, earlier ones 0 % to +114 %', `1 of 3 higher, usual since 2015: ${usual(200, 1310, 30)} in 100`]); assert.equal((s.row.querySelector('.mc-fw-days') as unknown as { ariaPressed: string }).ariaPressed, 'true'); assert.ok((s.row.querySelector('.mc-fw-days') as FakeElement).classList.contains('mc-flat'), 'words underlined, not a raised key');
  press(); assert.equal(page.settings.state.followed.months, 24, 'back to as many months as there were'); assert.equal(s.far(), '24 more months'); assert.equal(chart.earlier, 'on'); view.letGo(); assert.equal(chart.earlier, 'off'); assert.equal(chart.hushed, 1);
  // A time of the past has no such days of its own: all of them are over.
  s.press(880); assert.equal(s.row.querySelector('.mc-fw-days'), null); page.settings.set({ followed: { ...FOLLOWED, months: 0 } }); assert.equal(s.far(), '12 months'); assert.equal(chart.earlier, 'on');
}));
test('from today’s price: each earlier time from its own day of the same number on, so that what it had gained before does not count', () => withPage(() => {
  const s = stand(), { view, page } = s; s.press(); assert.equal(view.start, 60, 'the price they start from has a tag on the axis'); page.settings.set({ followed: { ...FOLLOWED, today: true } }); assert.equal(view.start, null, 'today’s price has one already'); assert.equal(s.far(), '12 months from today'); assert.equal(view.least, 365);
  // The second had gained all it was to gain in its first thirty days.
  assert.deepEqual(s.words().slice(1), ['Day 30: all lines start at today’s $60.00', `Day 395: 2 of 3 higher than on day 30, usual since 2015: ${usual(200, 1310, 365)} in 100`]); assert.equal(s.row.querySelector('.mc-fw-days'), null);
  s.point(LAST + 50, 3000); assert.equal(s.words()[2], `Day 80: 2 of 3 higher than on day 30, usual since 2015: ${usual(200, 1310, 50)} in 100`); assert.equal(view.note, 'day 80', 'all days are counted from the crossing'); view.heed(null); assert.equal(view.note, '');
}));
test('the menu of the row: the time shown, where the lines start, the size of the moves, and the way into the course', () => withPage(() => {
  const s = stand(), { page } = s, open = (): Map<string, FakeElement> => { closeMenus(); (s.row.querySelector('.mc-by') as FakeElement).click(); return new Map((document.querySelectorAll('.menu-item') as unknown as FakeElement[]).map(q => [q.querySelector('.label')!.textContent, q])); }; s.press();
  assert.deepEqual([...open().keys()], ['First 30 days only', '6 more months', '12 more months', '24 more months', 'Below this line', 'Above this line', 'At the crossing', 'At today’s price (day 30)', 'As they were', 'Scaled to today’s swings', 'Test the idea behind it in the course →']); assert.deepEqual([...open()].filter(([, q]) => q.getAttribute('aria-selected') === 'true').map(([k]) => k), ['12 more months', 'Below this line', 'At the crossing', 'As they were']);
  open().get('At today’s price (day 30)')!.click(); assert.equal(page.settings.state.followed.today, true); open().get('Scaled to today’s swings')!.click(); assert.equal(page.settings.state.followed.calm, true); open().get('First 30 days only')!.click(); assert.equal(page.settings.state.followed.months, 0); assert.ok(!open().has('At the crossing'), 'the days so far have one place to start from'); open().get('6 more months')!.click(); assert.deepEqual(page.settings.state.followed, { months: 6, calm: true, today: true });
  open().get('Test the idea behind it in the course →')!.click(); assert.deepEqual(s.taught, ['followed']); s.view.letGo(); page.settings.set({ followed: FOLLOWED }); s.press(880); assert.deepEqual([...open().keys()], ['6 months', '12 months', '24 months', 'Below this line', 'Above this line', 'As they were', 'Scaled to today’s swings', 'Test the idea behind it in the course →'], 'of a time of the past'); closeMenus();
}));
test('what is higher stands in the colour of rises, what is lower in that of falls', () => withPage(() => {
  const s = stand(), inks = (): string[] => (s.row.querySelectorAll('.mc-hz-words b') as unknown as FakeElement[]).map(q => `${q.className} ${q.textContent.replace(/\s/g, ' ')}`); s.press(); assert.deepEqual(inks(), ['up 0 %', 'up 0 %', 'up +114 %', 'up 3 of 3 higher']);
  const down = stand(about([20, 200], [-20, 60], [20, 200], [-60, 40], [20, 200], [-10, 5], [-50, 20])); down.press(); assert.deepEqual([...(down.row.querySelectorAll('.mc-hz-words b') as unknown as FakeElement[])].map(q => q.className).slice(0, 1), ['down']); assert.match(down.words()[1]!, /^Day 24: this time −44 %, below all earlier ones \(0 % to 0 %\)$/);
}));
test('it goes with the line it stands on, with the tour and the course, and while the chart measures from a line', () => withPage(async () => {
  for (const off of [(s: ReturnType<typeof stand>) => { s.chart.lines = []; }, (s: ReturnType<typeof stand>) => { s.page.course.running = true; }, (s: ReturnType<typeof stand>) => { s.page.tour.running = true; }, (s: ReturnType<typeof stand>) => { s.page.folded = true; }, (s: ReturnType<typeof stand>) => { s.page.settings.set({ measure: 'avg' }); }, (s: ReturnType<typeof stand>) => { s.page.days = { ...s.page.days, n: 0 }; }]) {
    const s = stand(), was = s.chart.view.t0; s.press(); off(s); s.page.refresh(); assert.equal(s.view.on, false); assert.equal(s.row.hidden, true); await Promise.resolve(); if (s.page.folded) assert.equal(s.went.at(-1)!.t0, was, 'under the folded history the chart goes back');
  }
}));
test('the tour puts them up itself: they stay while it runs, what they are drawn with is lent, and one a visitor had up goes', () => withPage(() => {
  const s = stand(), { view, page } = s; assert.equal(view.latest('none'), null); assert.equal(view.shown, null); assert.equal(stand(about([20, 200], [-20, 60])).view.latest('avg'), null, 'nothing before the first time'); const key = view.latest('avg')!; assert.deepEqual([key.id, key.at, key.day, key.to], ['avg', null, LAST, 'below']);
  assert.equal(stand(PRICE.slice(0, 1300)).view.latest('avg')!.to, 'above', 'the last time, whichever way it went'); s.press(880); page.tour.running = true; page.refresh(); assert.equal(view.on, false); view.show(key); page.refresh(); assert.equal(view.on, true); assert.equal(s.words()[0], 'Average: price went below it on Aug 3, 2018');
  // Its way goes along the newest line: $60 for forty days, then up as the price did after May 20, 2017.
  const q = view.shown!; assert.deepEqual([q.to, q.live], [1310 + 395, true]); assert.deepEqual([q.at(1310), q.at(1349), q.at(1350), q.at(9999)].map(p => Math.round(p)), [60, 60, 200, 200]);
  view.turn({ today: true }); assert.equal(s.far(), '12 months from today'); assert.deepEqual([view.shown!.to, Math.round(view.shown!.at(LAST))], [LAST + 365, 60]); view.turn({ months: 0 }); assert.equal(s.far(), 'First 30 days'); assert.equal(view.on, true);
  view.drop(); page.settings.lend(null); assert.equal(view.on, false); assert.deepEqual(page.settings.state.followed, FOLLOWED, 'nothing of it is kept'); assert.equal(view.shown, null); page.tour.running = false; page.refresh(); assert.equal(view.on, false);
}));
test('a level in a strip is crossed as a line is, by the strip’s own reading', () => withPage(() => {
  const s = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, p => p / 100) }); assert.equal(s.press(LAST, 'ratio', 1), true); assert.deepEqual(s.words().slice(0, 2), ['Ratio: went below 1.0 on Aug 3, 2018', 'Day 30: this time 0 %, earlier ones 0 % to +114 %']);
  assert.equal(s.press(LAST, 'ratio', 1.1), true, 'another level is another question'); assert.equal(s.words()[0], 'Ratio: went below 1.1 on Aug 3, 2018'); assert.equal(s.press(LAST, 'ratio', 2.5), false, 'nor is one it was over but once'); assert.equal(s.press(LAST, 'none', 1), false); assert.equal(s.view.on, true); assert.deepEqual(s.chart.held, { id: 'ratio', at: 1.1, day: 1310, color: s.chart.strips[0]!.color, others: [200, 460, 870].map(day => ({ day, on: true })), lit: -1 }, 'the level stays drawn in its strip, and the other times on it'); s.view.letGo(); assert.equal(s.chart.held, null);
}));
test('a signal of the Compass is followed by its own days, not by each crossing of its level', () => withPage(() => {
  const ratio = Float64Array.from(PRICE, p => p / 100), s = stand(PRICE, { strip: ratio }); s.page.compass = { signs: kind => kind === 'deep' ? [205, 875, 1312].map(day => ({ day, to: 'below' as const })) : [] };
  const key = (day: number) => ({ id: 'ratio', at: 0.9, day, to: 'below' as const, color: '#113377', mark: 'deep' as const }); assert.equal(s.view.does(key(205)), null, 'the first of its kind'); assert.equal(s.view.press(key(1312)), true);
  assert.deepEqual(s.words(), ['Ratio: Deep value on Aug 5, 2018', 'Day 28: this time 0 %, earlier ones 0 % to 0 %', `Day 393: 2 of 2 higher, usual since 2015: ${usual(205, 1312, 393)} in 100`]); assert.deepEqual(s.chart.held, { id: 'ratio', at: 0.9, day: -1, color: '#335577', others: [], lit: -1 }); assert.equal(s.view.does(key(1312)), 'hide'); assert.equal(s.view.does({ ...key(1312), mark: undefined }), 'see', 'the level itself is another question');
  assert.equal(s.view.press(key(875)), true); assert.match(s.words()[1]!, /the earlier one \+88 %$/); assert.equal(s.view.press(key(875)), true); assert.equal(s.view.on, false);
}));
test('the side is the one the card of that place speaks of: a stretch under way, a short way back in it too, and once it is over the way back', () => {
  const to = (day: number): Side => { const read = (i: number): number => PRICE[i]!, line = (): number => 100; return keyOf({ id: 'avg', at: null, day, color: '', streak: streakOn(read, line, 'below', day, PRICE.length) } as Asked).to; };
  assert.deepEqual([215, 259, 275, 288, 289, 465, 480, 499, 500, LAST].map(to), ['below', 'below', 'below', 'below', 'above', 'below', 'below', 'above', 'above', 'below']);
});
test('pointed at, the row counts on that day, and near a line its own time is told', () => withPage(drawn => {
  const s = stand(), { view } = s, rest = `Day 395: 3 of 3 higher, usual since 2015: ${usual(200, 1310, 395)} in 100`; s.press(); s.point(1310 + 5, 3000); assert.deepEqual(s.words().slice(1), ['Day 5: this time 0 %, earlier ones 0 % to 0 %', `0 of 3 higher, usual since 2015: ${usual(200, 1310, 5)} in 100`], 'on a day this time has seen both speak of that day'); s.point(1310 + 100, 3000); assert.deepEqual(s.words().slice(1), ['Day 30: this time 0 %, earlier ones 0 % to +114 %', `Day 100: 3 of 3 higher, usual since 2015: ${usual(200, 1310, 100)} in 100`]); assert.equal(view.pointed, true); assert.equal(view.note, 'day 100'); s.point(1200, 3000); assert.equal(s.words()[2], rest); assert.equal(view.pointed, false);
  s.point(1310 + 100, 60 * 300 / 90); const card = document.querySelector('.hovercard')! as unknown as FakeElement; assert.ok(card.classList.contains('on')); assert.match(card.textContent!, /^May 20, 2017 · day 100From the crossing\+233\s%From day 30 \(today\)\+233\s%Highest close, day 40\+233\s%Back above this lineday 40$/);
  // What it had gained before today is told apart from what was still to come: this one doubled in its first ten days and stood still from then on.
  s.point(1310 + 100, 60 * 150 / 70); assert.match(card.textContent!, /^Apr 5, 2016 · day 100From the crossing\+114\s%From day 30 \(today\)(\+?0|0)\s%/); view.heed(null); assert.ok(!card.classList.contains('on'));
  // A line of the chart's own there has its own box: one of them at a time.
  s.chart.lineAt = () => ({ id: 'avg' }); s.point(1310 + 100, 60 * 300 / 90); assert.ok(!card.classList.contains('on')); s.chart.lineAt = () => null; s.point(1310 + 100, 60 * 300 / 90); assert.ok(card.classList.contains('on')); view.heed(null);
  // At rest each has its year and what it had come to at its end; this time is in the row, and among them once it has come as far.
  const said = (): string[] => { drawn.texts.length = 0; paint(s); return drawn.texts.map(q => q.replace(/\s%/, '%')); }, count = (all: string[], q: string): number => all.filter(o => o === q).length;
  assert.deepEqual(said(), ['Aug 3, 2018', '2015', '+88%', '2016', '+114%', '2017', '+233%'], 'the day they start on has its date beside the ring'); s.page.settings.set({ followed: { ...FOLLOWED, months: 0 } }); assert.deepEqual(said().slice(-2), ['this time', '0%']); s.page.settings.set({ followed: FOLLOWED });
  // On a day pointed at its own figures stand beside the pointer, and those at the ends stay what they are; this time is among them on the days it has seen.
  s.point(1310 + 20, 3000); const on = said(); assert.equal(count(on, 'this time'), 1); assert.equal(count(on, '2015'), 2); assert.equal(count(on, '+88%'), 1); assert.equal(count(on, '0%'), 3, on.join('|')); s.point(1310 + 100, 3000); assert.equal(count(said(), 'this time'), 0);
}));
test('a time that is not that old yet has its figure where it ends, and is called by its month where the year has two', () => withPage(drawn => {
  // Under the line on day 200, 300 and 400 of 2015 and 2016, the last but one only a hundred days before this time.
  const s = stand(about([20, 200], [-20, 40], [20, 60], [-30, 40], [20, 60], [-10, 21])); s.press(s.page.days.n - 1); const c = s.page.days.c; assert.deepEqual(s.words(), ['Average: price went below it on Feb 5, 2016', 'Day 20: this time 0 %, earlier ones 0 % to 0 %'], 'none of them is old enough for a word about the end'); drawn.texts.length = 0; paint(s); assert.deepEqual(drawn.texts.filter(q => !/%/.test(q)), ['Oct 2015', 'Feb 5, 2016', 'Jul 2015', 'Oct 2015'], 'over the pin in sight, at the ring and at both lines’ ends');
  // The count is of those that have come as far as the day pointed at.
  s.point(400 + 150, 100); assert.equal(s.words()[2], `Day 150: 1 of 1 higher, usual since 2015: ${usual(200, 400, 150, c)} in 100`); s.point(400 + 100, 100); assert.equal(s.words()[2], `Day 100: 1 of 2 higher, usual since 2015: ${usual(200, 400, 100, c)} in 100`);
}));
test('the figures of a day stand left of the pointer and the card right of it; without room for them there both go right', () => withPage(() => {
  const s = stand(), { view, chart } = s, at: { x: number; text: string }[] = []; s.press(); const ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? (q: string) => ({ width: q.length * 6 }) : k === 'fillText' ? (text: string, x: number) => { at.push({ x, text }); } : () => ({}), set: () => true }) as unknown as CanvasRenderingContext2D;
  const day = (n: number): { x: number; text: string }[] => { s.point(1310 + n, 3000); at.length = 0; view.over(ctx, room(s)); return at.filter(q => q.text === '2016'); }, xOn = (n: number): number => chart.view.xOf(FROM + (1310 + n + 0.5) * DAY, W);
  const mid = day(200); assert.equal(mid.length, 2); assert.ok(mid.some(q => q.x < xOn(200) - 20)); chart.go(FROM + 1308 * DAY, FROM + 1900 * DAY); const early = day(20); assert.ok(early.some(q => q.x > xOn(20) && q.x < xOn(20) + 20), JSON.stringify(early));
}));
/** Where a time's pin has its head: over the line it went below, under the one it came back above. */
const headOf = (s: ReturnType<typeof stand>, day: number, below = true): { x: number; y: number } => ({ x: s.chart.view.xOf(FROM + (day + 0.5) * DAY, W), y: s.chart.view.yOf(100, H) + (below ? -22 : 22) });
/** The pointer there, and what is painted then. */
const at = (s: ReturnType<typeof stand>, { x, y }: { x: number; y: number }, more: Partial<Pointer> = {}): void => { s.view.heed({ x, y, region: 'plot', touch: false, alt: false, ...more }); paint(s); };
const cardOf = (): FakeElement => document.querySelector('.hovercard')! as unknown as FakeElement;
test('each of the other times has a pin with its line’s name; pointed at, that one is told of, its line lights, and a press starts from there', () => withPage(drawn => {
  const s = stand(), { view, chart } = s; s.press(); chart.go(FROM, FROM + 2000 * DAY); paint(s); const names = (): string[] => drawn.texts.filter(q => /^(20|this)/.test(q)); assert.deepEqual(names().slice(0, 3), ['2015', '2016', '2017'], 'under the names the lines have');
  const spot = headOf(s, 870); assert.equal(view.owns(), false); assert.equal(view.cursor(spot.x, spot.y), 'pointer'); assert.equal(view.cursor(spot.x, spot.y - 12), 'pointer', 'its name is part of it'); assert.equal(view.cursor(spot.x, spot.y + 10), 'pointer', 'and its stem'); assert.equal(view.cursor(spot.x, spot.y + 60), ''); assert.equal(view.click(spot.x, spot.y + 60, false), false);
  at(s, spot); assert.equal(view.owns(), true, 'nothing else is told of there'); const card = cardOf(); assert.ok(card.classList.contains('on')); assert.match(card.textContent!.replaceAll('\u00a0', ' '), /^Average: price went below it on May 20, 2017After 395 days\+233 %Highest close, day 40\+233 %Back above this lineday 40Press to start the lines here$/);
  // The other way round: near its line, its pin is the one that is lit, and the card is the line's.
  s.point(1310 + 100, 60 * 300 / 90); assert.equal(view.owns(), false); assert.match(card.textContent!, /^May 20, 2017 · day 100/); view.heed(null); assert.ok(!card.classList.contains('on'));
  assert.equal(view.click(spot.x, spot.y, false), true); assert.equal(s.words()[0], 'Average: price went below it on May 20, 2017');
  (s.row.querySelector('.script-row-about') as unknown as HTMLElement).onclick!({} as never); assert.deepEqual(s.guide, ['macro-followed']); (s.row.querySelector('.script-row-off') as unknown as HTMLElement).onclick!({} as never); assert.equal(view.on, false); assert.equal(view.click(spot.x, spot.y, false), false);
}));
test('this time’s own ring says what it is, and a press on it puts all of it away; one that came later has a pin without a figure', () => withPage(() => {
  const s = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, p => p / 100) }), { view, chart } = s; s.press(870, 'ratio', 1); chart.go(FROM, FROM + 2000 * DAY); paint(s); const ring = { x: chart.view.xOf(FROM + 870.5 * DAY, W), y: chart.view.yOf(90, H) }, card = (): string => cardOf().textContent!.replaceAll('\u00a0', ' ');
  const why = 'The lines start here, at the crossing, because each earlier line is counted from its own crossing.';
  at(s, ring); assert.equal(card(), `Ratio: went below 1.0 on May 20, 2017${why}Press to hide what followed`); const later = { x: chart.view.xOf(FROM + 1310.5 * DAY, W), y: chart.view.yOf(60, H) - 22 }; at(s, later); assert.equal(card(), 'Ratio: went below 1.0 on Aug 3, 2018No line: it came laterPress to start the lines here');
  // On a line of the chart's own the ring is left to that line, which is told of there.
  const q = stand(); q.press(870); q.chart.go(FROM, FROM + 2000 * DAY); paint(q); at(q, { x: ring.x, y: q.chart.view.yOf(90, H) }); assert.equal(q.view.owns(), false); assert.equal(view.click(ring.x, ring.y, false), true); assert.equal(view.on, false); assert.equal(view.owns(), false);
}));
test('this time’s ring in the strip tells the same, and leaves the days beside it to be pressed; from today’s price it is a pin that says so', () => withPage(() => {
  const s = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, p => p / 100) }), { view, chart } = s, says = (): string => cardOf().textContent!.replace(/\s/g, ' '); s.press(LAST, 'ratio', 1); chart.go(FROM, FROM + 2000 * DAY); chart.heldAt = [{ x: 100, y: 470, day: 200 }, { x: 655, y: 470, day: 1310 }];
  at(s, { x: 658, y: 471 }, { region: 'strip' }); assert.equal(says(), 'Ratio: went below 1.0 on Aug 3, 2018The lines start here, at the crossing, because each earlier line is counted from its own crossing.Press to hide what followed'); at(s, { x: 662, y: 470 }, { region: 'strip' }); assert.equal(view.owns(), false); assert.equal(view.click(662, 470, false), false); assert.equal(view.click(656, 472, false), true); assert.equal(view.on, false);
  const q = stand(); q.press(); q.page.settings.set({ followed: { ...FOLLOWED, today: true } }); q.chart.go(FROM, FROM + 2000 * DAY); paint(q); at(q, headOf(q, 1310)); const own = (document.querySelectorAll('.hovercard') as unknown as FakeElement[]).at(-1)!.textContent!.replace(/\s/g, ' '); assert.match(own, /^Average: price went below it on Aug 3, 2018Each earlier line starts at its own day 30, set to today’s price: what came after this pointPress to hide what followed$/);
}));
test('the day the lines start on is named beside the ring: which level it was and when, or the day alone over a line or where there is little room', () => withPage(drawn => {
  const s = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, p => p / 100) }), named = (q: ReturnType<typeof stand>): string[] => { drawn.texts.length = 0; paint(q); return drawn.texts.filter(o => /, 20\d\d$/.test(o)); }; s.press(LAST, 'ratio', 1); assert.deepEqual(named(s), ['Below 1.0 · Aug 3, 2018']);
  s.chart.go(FROM + 1210 * DAY, FROM + 2200 * DAY); assert.deepEqual(named(s), ['Aug 3, 2018']); s.chart.go(FROM + 1400 * DAY, FROM + 2200 * DAY); assert.deepEqual(named(s), [], 'out of sight'); s.view.press({ id: 'ratio', at: 1, day: LAST, to: 'above', color: '' }); s.chart.go(FROM, FROM + 1800 * DAY); assert.deepEqual(named(s), ['Above 1.0 · Jun 29, 2017']);
  const q = stand(); q.press(); assert.deepEqual(named(q), ['Aug 3, 2018']); q.page.settings.set({ followed: { ...FOLLOWED, today: true } }); assert.deepEqual(named(q), [], 'today is where they start then, and its own day has a pin');
}));
test('a level in a strip that had never been reached before says so where it was pressed, and how far the reading had gone until then; the chart stays where it is', () => withPage(drawn => {
  const s = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, p => p / 100) }), { view, chart, went } = s, key = (at: number, to: Side = 'below', day = LAST) => ({ id: 'ratio', at, day, to, color: '' }), here = { x: 600, touch: false }, far = (): boolean => (s.row.querySelector('.mc-by') as FakeElement).hidden, says = (): string => cardOf().textContent!.replace(/\s/g, ' ');
  assert.equal(view.press(key(0.64)), false, 'a press that may mean something else leaves it alone'); assert.equal(view.press(key(0.64), here), true); assert.deepEqual(s.words(), ['Ratio: went below 0.6 on Aug 3, 2018', 'First time this low', 'Previous record low: 0.7 on Apr 5, 2016']); assert.equal(far(), true, 'there are no lines to choose the length of');
  assert.equal(went.length, 0); assert.equal(view.least, 0); assert.equal(view.reach(0, 9e15), null); assert.equal(chart.earlier, 'off'); assert.equal(chart.hushed, 1); assert.deepEqual(chart.held, { id: 'ratio', at: 0.64, day: 1310, color: s.chart.strips[0]!.color, others: [], lit: -1 }); assert.equal(view.does(key(0.64)), null); drawn.texts.length = 0; paint(s); assert.deepEqual(drawn.texts, ['Below 0.6 · Aug 3, 2018']);
  // Pointed at anywhere along the level it is told there; a press on it is a press on the height it is at.
  chart.heldY = 470; at(s, { x: 620, y: 474 }, { region: 'strip' }); assert.equal(view.owns(), true); assert.equal(says(), 'Ratio: went below 0.6 on Aug 3, 2018First time this lowPrevious record low: 0.7 on Apr 5, 2016'); assert.equal(view.click(620, 474, false), false); at(s, { x: 620, y: 490 }, { region: 'strip' }); assert.equal(view.owns(), false); at(s, { x: 620, y: 474 }); assert.equal(view.owns(), false, 'over the price there is no level');
  assert.equal(view.press(key(0.62), here), true); assert.equal(view.on, true, 'another height is another question'); assert.equal(view.press(key(0.62, 'below', 1312), here), true); assert.equal(view.on, false, 'the same once more: it goes');
  // Lines that were up go, and the chart stays where it went for them until this goes too.
  s.press(LAST, 'ratio', 1); assert.equal(went.length, 1); assert.equal(view.least, 365); const room = view.spare; view.press(key(0.64), here); assert.equal(s.words()[1], 'First time this low'); assert.equal(went.length, 1); assert.deepEqual([view.least, view.spare], [365, room]); assert.equal(far(), true); s.press(LAST, 'ratio', 1); assert.equal(far(), false); view.press(key(0.64), here); view.letGo(); assert.equal(went.at(-1)!.t0, FROM + (LAST + 1 - 300) * DAY);
  // The other way round, and where it had been as low in the first months, which start nothing.
  view.press(key(2.5, 'above'), here); assert.deepEqual(s.words(), ['Ratio: went above 2.5 on Jun 29, 2017', 'First time this high', 'Previous record high: 1.5 on Apr 15, 2016']); view.letGo();
  const early = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, (p, i) => i < 9 ? 0.5 : p / 100) }); early.view.press(key(0.64), here); assert.deepEqual(early.words().slice(1), ['no earlier time']);
  // A finger leaves nothing there: what it pressed keeps its box until it touches something else.
  view.press(key(0.64), { x: 600, touch: true }); view.heed(null); paint(s); assert.ok(cardOf().classList.contains('on')); assert.match(says(), /First time this low/); view.untap(); assert.ok(!cardOf().classList.contains('on')); assert.equal(view.press(key(0.64, 'below', 100), here), true); assert.deepEqual(s.words(), ['Ratio: not crossed by then']); assert.doesNotThrow(() => { paint(s); at(s, { x: 620, y: 474 }, { region: 'strip' }); });
}));
test('in the strip the same times are dots on the level: pointed at there, the same is told, beside the dot', () => withPage(() => {
  const s = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, p => p / 100) }), { view, chart } = s; s.press(LAST, 'ratio', 1); chart.go(FROM, FROM + 2000 * DAY); chart.heldAt = [{ x: 100, y: 470, day: 200 }, { x: 230, y: 470, day: 460 }]; at(s, { x: 103, y: 468 }, { region: 'strip' }); assert.equal(view.owns(), true); assert.equal(chart.held!.lit, 200); assert.match(cardOf().textContent!.replaceAll('\u00a0', ' '), /^Ratio: went below 1\.0 on Jul 20, 2015After 395 days\+88 %.*Back above 1\.0day 60$/, 'before the first there is nothing to go to');
  at(s, { x: 160, y: 468 }, { region: 'strip' }); assert.equal(view.owns(), false); assert.equal(chart.held!.lit, -1); assert.equal(view.click(230, 471, false), true); assert.equal(s.words()[0], 'Ratio: went below 1.0 on Apr 5, 2016');
}));
test('a finger’s first tap on a pin tells of it, the second starts from there; a touch anywhere else puts it away', () => withPage(() => {
  const s = stand(), { view, chart } = s; s.press(); chart.go(FROM, FROM + 2000 * DAY); paint(s); const spot = headOf(s, 870), on = (): boolean => cardOf().classList.contains('on'), tap = (): boolean => { const mine = view.click(spot.x + 12, spot.y + 6, true); view.heed(null); paint(s); return mine; };
  assert.equal(tap(), true); assert.equal(s.words()[0], 'Average: price went below it on Aug 3, 2018'); assert.ok(on()); assert.match(cardOf().textContent!, /Tap again to start the lines here$/); assert.equal(view.owns(), true);
  // It stays while the chart is moved under it, goes with its pin out of sight, and comes back with it.
  chart.go(FROM + 900 * DAY, FROM + 2000 * DAY); view.heed(null); paint(s); assert.ok(!on()); chart.go(FROM, FROM + 2000 * DAY); view.heed(null); paint(s); assert.ok(on()); assert.equal(view.click(spot.x, spot.y + 90, true), false); view.heed(null); paint(s); assert.ok(!on());
  tap(); view.untap(); assert.ok(!on(), 'a menu that opens next has nothing lying over it'); assert.equal(view.owns(), false); tap(); assert.ok(on()); assert.equal(tap(), true); assert.equal(s.words()[0], 'Average: price went below it on May 20, 2017');
}));
test('a finger held on a pin has been told of it too, and the next tap starts from there; held anywhere else it puts away what was tapped', () => withPage(() => {
  const s = stand(), { view, chart } = s; s.press(); chart.go(FROM, FROM + 2000 * DAY); paint(s); const spot = headOf(s, 870), other = headOf(s, 460), on = (): boolean => cardOf().classList.contains('on'), says = (): string => cardOf().textContent!.replace(/\s/g, ' '), touch = { touch: true };
  at(s, spot, touch); assert.match(says(), /May 20, 2017.*Tap again to start the lines here$/, 'a finger is spoken to as one from the start'); assert.equal(view.click(spot.x, spot.y, true), true); assert.equal(s.words()[0], 'Average: price went below it on Aug 3, 2018', 'its first tap'); view.heed(null); paint(s); assert.ok(on());
  at(s, { x: spot.x, y: spot.y + 90 }, touch); assert.ok(!on()); view.heed(null); paint(s); assert.ok(!on(), 'nor does it come back'); view.click(spot.x, spot.y, true); at(s, other, touch); assert.match(says(), /Apr 5, 2016.*Tap again/); view.heed(null); paint(s); assert.ok(!on());
  assert.equal(view.click(spot.x + 4, spot.y, true, { x: spot.x, y: spot.y + 90 }), true); assert.equal(s.words()[0], 'Average: price went below it on Aug 3, 2018', 'held beside it it was not told of'); view.untap(); at(s, spot, touch); assert.equal(view.click(spot.x + 4, spot.y, true, spot), true); assert.equal(s.words()[0], 'Average: price went below it on May 20, 2017');
}));
test('of more times than there are lines the oldest have a pin without a name, which says why there is no line for it', () => withPage(drawn => {
  const s = stand(about(...Array.from({ length: 14 }, (): [number, number][] => [[20, 60], [-20, 40]]).flat())), { view, chart } = s; s.press(s.page.days.n - 1); chart.go(FROM, FROM + 1700 * DAY); paint(s); assert.match(s.words()[1]!, /this time 0 %, the 8 before: 0 % to 0 %$/);
  assert.equal(drawn.texts.filter(q => /201[5-7]/.test(q)).length > 0, true); at(s, headOf(s, 460)); assert.equal(view.owns(), true); assert.equal(cardOf().textContent!.replaceAll('\u00a0', ' '), 'Average: price went below it on Apr 5, 2016No line: only the last 8 have onePress to start the lines here');
  at(s, headOf(s, 560)); assert.match(cardOf().textContent!.replaceAll('\u00a0', ' '), /^Average: price went below it on Jul 14, 2016After \d+ days/);
}));
test('from today’s price a time that began too shortly before this one has no day to start from, and its pin says so', () => withPage(() => {
  const s = stand(about([20, 200], [-20, 60], [20, 200], [-20, 20], [20, 35], [-20, 70])); s.press(s.page.days.n - 1); s.page.settings.set({ followed: { ...FOLLOWED, today: true } }); s.chart.go(FROM, FROM + 800 * DAY); paint(s); assert.equal(s.words()[0], 'Average: price went below it on May 30, 2016'); at(s, headOf(s, 460)); assert.match(cardOf().textContent!.replaceAll('\u00a0', ' '), /^Average: price went below it on Apr 5, 2016No line: less than 69 days before this time/);
}));
test('the figures at the ends make way for the card of a line near them', () => withPage(drawn => {
  const s = stand(), ends = (day: number, price: number): number => { s.point(1310 + day, price); drawn.texts.length = 0; paint(s); return drawn.texts.filter(q => q === '2016').length; }; s.press(); s.chart.go(FROM + 1000 * DAY, FROM + 1760 * DAY); assert.equal(ends(100, 3000), 2, 'on that day and at the end'); assert.equal(ends(100, 60 * 300 / 90), 2, 'the card ends well before them'); assert.equal(ends(300, 60 * 300 / 90), 1, 'here it would lie on them'); assert.equal(ends(300, 3000), 2, 'and with no card they stay');
}));
test('which crossings are followed is chosen in the menu: below the line or back above it, from the last time on', () => withPage(() => {
  const s = stand(), open = (): Map<string, FakeElement> => { closeMenus(); (s.row.querySelector('.mc-by') as FakeElement).click(); return new Map((document.querySelectorAll('.menu-item') as unknown as FakeElement[]).map(q => [q.querySelector('.label')!.textContent, q])); }, chosen = (): string[] => [...open()].filter(([, q]) => q.getAttribute('aria-selected') === 'true').map(([k]) => k); s.press();
  open().get('Above this line')!.click(); assert.equal(s.words()[0], 'Average: price went above it on Jun 29, 2017'); assert.ok(chosen().includes('Above this line')); open().get('Above this line')!.click(); assert.equal(s.view.on, true, 'the one there is stays'); open().get('Below this line')!.click(); assert.equal(s.words()[0], 'Average: price went below it on Aug 3, 2018');
  // From a time of the past too; not where one way has no earlier time, nor for a signal, which has one way alone.
  s.press(880); assert.ok(open().has('Above this line')); const few = stand(about([20, 200], [-20, 60], [20, 200], [-20, 60])); few.press(few.page.days.n - 1); closeMenus(); (few.row.querySelector('.mc-by') as FakeElement).click(); assert.ok(![...document.querySelectorAll('.menu-item .label')].some(q => /this line/.test(q.textContent!))); closeMenus();
  const level = stand(PRICE, { line: null, strip: Float64Array.from(PRICE, p => p / 100) }); level.press(LAST, 'ratio', 1); (level.row.querySelector('.mc-by') as FakeElement).click(); assert.deepEqual([...document.querySelectorAll('.menu-item .label')].map(q => q.textContent!).filter(q => /1\.0/.test(q)), ['Below 1.0', 'Above 1.0']); closeMenus();
}));
test('names stand over their pins; of two too close for that each on its own side, inside the plot, and none where there is no room', () => {
  assert.deepEqual(namesOver([{ x: 100, wide: 40 }, { x: 300, wide: 40 }], 500), [80, 280]); assert.deepEqual(namesOver([{ x: 100, wide: 40 }, { x: 110, wide: 40 }], 500), [65, 112], 'a little further on, clear of the first'); assert.deepEqual(namesOver([{ x: 100, wide: 40 }, { x: 110, wide: 40 }, { x: 120, wide: 40 }], 500), [65, null, 115]);
  assert.deepEqual(namesOver([{ x: 10, wide: 40 }], 500), [4], 'moved in from the edge'); assert.deepEqual(namesOver([{ x: 495, wide: 40 }], 500), [456]); assert.deepEqual(namesOver([{ x: 20, wide: 40 }, { x: 28, wide: 40 }], 500), [null, 23], 'cut off it would say nothing'); assert.deepEqual(namesOver([{ x: 100, wide: 0 }, { x: 105, wide: 40 }], 500), [null, 85], 'one without a name takes no room'); assert.deepEqual(namesOver([], 500), []);
});
test('on a phone the row says the same, a sentence to a line', () => withPage(() => { const s = stand(), t = stand(); s.press(); assert.ok(s.row.classList.contains('slim')); assert.equal(s.words().length, 3); assert.match(s.words()[2]!, /^Day 395: 3 of 3 higher/); t.press(); assert.deepEqual(t.words(), s.words()); }, true));

test('words at the lines’ ends stand apart in the order of the lines, inside the plot, and near their own', () => {
  const at = spread([100, 102, 300, 101, 390, 395], 14, 10, 391); const order = [0, 3, 1, 2, 4, 5]; for (let i = 1; i < order.length; i++) assert.ok(at[order[i]!]! - at[order[i - 1]!]! >= 14 - 1e-9, at.join(' ')); assert.ok(Math.min(...at) >= 10 && Math.max(...at) <= 391); assert.equal(at[2], 300);
  assert.deepEqual(spread([], 14, 0, 100), []); assert.deepEqual(spread([-50], 14, 10, 100), [10]); assert.deepEqual(spread([500], 14, 10, 100), [100]); const many = spread([50, 50, 50], 14, 0, 400); assert.deepEqual(many, [36, 50, 64]);
});
test('a growth is always said in per cent', () => { assert.match(grewText(1.78), /^\+78\s%$/); assert.match(grewText(0.7), /^−30\s%$/); assert.match(grewText(12), /^\+1,100\s%$/); });
