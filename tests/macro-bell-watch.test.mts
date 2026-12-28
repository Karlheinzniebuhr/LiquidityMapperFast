// The ringing of the Macro view's bells (macro/bell-watch.ts): once a day has ended and its figures are here, heard on an open page, and told of at the next visit where there was none.
import test from 'node:test';
import assert from 'node:assert/strict';
import { backedKey } from '../src/app/backup.ts';
import { completeTo, finished } from '../src/app/macro/bell-figures.ts';
import { bellHeights, holdsOf } from '../src/app/macro/bell-paint.ts';
import { BELLS_KEY, BellWatch, SETTLES_MS, lastOver, owing, readKept, type BellHost, type Kept } from '../src/app/macro/bell-watch.ts';
import { rangOn, rangSays, standSays, whenRings, whenShort } from '../src/app/macro/bell-words.ts';
import { BELLS_OFF, pastOf, readBells, withBell, withLine, type Bells, type Figures } from '../src/app/macro/bells.ts';
import { DAY } from '../src/app/macro/candles.ts';
import type { ChainSeries } from '../src/app/macro/data.ts';
import { isoDay } from '../src/app/macro/dates.ts';
import { MACRO_KEY, MacroStore } from '../src/app/macro/state.ts';
import { bellOn } from '../src/app/macro/switch.ts';
import { bellNotes } from '../src/app/sound/rules.ts';

const FROM = Date.UTC(2026, 0, 1), MIN = 60_000, day = (i: number): string => isoDay(FROM + i * DAY), over = (i: number): number => FROM + (i + 1) * DAY;
/** Half a year at 50, three days over 90 from day 200 on, forty at 50, and three over 90 again from day 243 on. */
const READ = Float64Array.from({ length: 400 }, (_, i) => (i >= 200 && i < 203) || (i >= 243 && i < 246) ? 0.9 : 0.5);
const figures = (n: number): Figures => ({ from: FROM, n, read: READ.map((v, i) => i < n ? v : NaN) });
const memory = (): Pick<Storage, 'getItem' | 'setItem'> & { readonly kept: Map<string, string> } => { const kept = new Map<string, string>(); return { kept, getItem: k => kept.get(k) ?? null, setItem: (k, v) => { kept.set(k, v); } }; };
/** A page opened at a moment, on this browser's storage; `here`: how many days there are figures for. */
function open(storage: ReturnType<typeof memory>, at: number, here: (now: number) => number = now => Math.floor((now - FROM) / DAY)) {
  const page = { now: at, said: [] as string[], chimes: 0, shown: 0, asked: 0 }, swung: string[][] = []; let read = (): void => {}, show = (): void => {};
  const host: BellHost = { bells: () => null, chime: () => { page.chimes++; }, show: () => { page.shown++; } };
  const watch = new BellWatch(host, { storage, now: () => page.now, settle: SETTLES_MS, figures: async () => { page.asked++; return figures(here(page.now)); }, tell: (text, s, r) => { page.said.push(text); show = s; read = r; } }); watch.onRing = ids => { swung.push([...ids]); };
  return { page, watch, swung, read: () => read(), show: () => show(), async at(t: number) { page.now = t; await watch.look(); } };
}
const keep = (storage: ReturnType<typeof memory>, b: Bells): void => storage.setItem(MACRO_KEY, JSON.stringify({ bells: b })), kept = (storage: ReturnType<typeof memory>): Kept => readKept(storage.getItem(BELLS_KEY));

test('a day is judged a while after it has ended, once, and rings on the page that is open', async () => {
  const s = memory(); keep(s, withBell(BELLS_OFF, 'high', true, FROM + 190.5 * DAY)); const p = open(s, FROM + 190.5 * DAY); await p.at(p.page.now);
  assert.deepEqual([p.page.said, kept(s).seen, kept(s).looked], [[], { high: day(189) }, p.page.now], 'looked at when it was turned on'); await p.at(p.page.now + MIN); assert.equal(p.page.asked, 1, 'and not again on the same day');
  for (let d = 190; d < 200; d++) await p.at(over(d) + 20 * MIN); assert.deepEqual(p.page.said, []); await p.at(over(200) + 5 * MIN); assert.deepEqual([p.page.said.length, kept(s).seen.high], [0, day(199)], 'its figures settle first');
  await p.at(over(200) + 13 * MIN); assert.deepEqual([p.page.said, p.page.chimes, p.swung], [['Your Bitcoin bell: All signals ended the day at 90, above 80 for the first time in more than 30 days.'], 1, [['high']]]);
  await p.at(over(201) + 13 * MIN); await p.at(over(202) + 13 * MIN); assert.equal(p.page.chimes, 1, 'the next days past the line are the same stretch'); p.show(); assert.equal(p.page.shown, 1); assert.equal(kept(s).untold.length, 1, 'seen is not read'); p.read(); assert.equal(kept(s).untold.length, 0);
});

test('what rang with no page open is told at the next visit, each day in its order and without a sound', async () => {
  const s = memory(); let b = withBell(BELLS_OFF, 'high', true, FROM + 190.5 * DAY); keep(s, b); const p = open(s, FROM + 190.5 * DAY); await p.at(p.page.now);
  const later = open(s, over(300) + 9 * 3600_000); await later.at(later.page.now); assert.deepEqual([later.page.said, later.page.chimes], [['Your Bitcoin bells rang 2 times while you were away.'], 0]); assert.deepEqual(kept(s).untold.map(r => [r.day, r.read, r.line]), [[day(200), 90, 80], [day(243), 90, 80]]);
  const again = open(s, over(300) + 10 * 3600_000); await again.at(again.page.now); assert.deepEqual([again.page.said, again.page.asked, again.watch.kept.untold.length], [[], 0, 2], 'told once, and kept until it was read'); again.watch.read(); assert.equal(kept(s).untold.length, 0);
  // One alone is told with its day; a line set anew counts from its own day on.
  const q = memory(); b = withLine(withBell(BELLS_OFF, 'high', true, FROM + 190.5 * DAY), 'high', 70, FROM + 210 * DAY); keep(q, b); const one = open(q, over(260) + 3600_000); await one.at(one.page.now); assert.deepEqual(one.page.said, ['Your Bitcoin bell rang while you were away. Sep 1, 2026: All signals ended the day at 90, above 70 for the first time in more than 30 days.']);
});

test('a day whose figures are late is held back, asked for again after a while, and rings then', async () => {
  const s = memory(); keep(s, withBell(BELLS_OFF, 'high', true, FROM + 190.5 * DAY)); let late = true; const p = open(s, FROM + 199.5 * DAY, now => Math.floor((now - FROM) / DAY) - (late ? 1 : 0)); await p.at(over(200) + 20 * MIN); assert.deepEqual([p.page.said, p.watch.late, kept(s).seen.high], [[], day(200), day(199)]);
  late = false; await p.at(p.page.now + 5 * MIN); assert.equal(p.page.asked, 1, 'not every minute'); await p.at(p.page.now + 25 * MIN); assert.deepEqual([p.page.said.length, p.watch.late, p.page.chimes], [1, '', 1]);
  const none = open(memory(), over(200) + 20 * MIN); await none.at(none.page.now); assert.equal(none.page.asked, 0, 'nobody without a bell asks for anything');
});

test('a storage that is empty, broken or full costs nothing but the memory', async () => {
  for (const raw of [null, '', '{', '7', '{"seen":4,"untold":{}}', JSON.stringify({ looked: 'x', seen: { high: 'soon', nobody: '2026-01-01' }, untold: [{ end: 'high' }, null, 3] })]) assert.deepEqual(readKept(raw), { looked: 0, seen: {}, untold: [] }); const r = { end: 'low', day: '2026-02-03', line: 20, read: 12.5 } as const, all: Kept = { looked: 5, seen: { low: '2026-02-03' }, untold: [r] }; assert.deepEqual(readKept(JSON.stringify(all)), all); assert.equal(readKept(JSON.stringify({ untold: Array.from({ length: 500 }, () => r) })).untold.length, 60);
  const s = memory(); keep(s, withBell(BELLS_OFF, 'high', true, FROM + 190 * DAY)); const p = open({ ...s, setItem: () => { throw new Error('full'); } }, over(200) + 20 * MIN); await p.at(p.page.now); await p.at(p.page.now + MIN); assert.deepEqual([p.page.said.length, p.page.asked], [1, 1]);
});

test('which day is over, which bells are owed a look, and how far the figures of the chain are whole', () => {
  const eve = Date.UTC(2026, 11, 25); assert.deepEqual([lastOver(eve + 5 * MIN, SETTLES_MS), lastOver(eve + 12 * MIN, SETTLES_MS), lastOver(eve + 20 * 3600_000, SETTLES_MS)], ['2026-12-23', '2026-12-24', '2026-12-24']);
  const b: Bells = { ...BELLS_OFF, on: { high: '2026-12-01', low: '2026-12-01' } }; assert.deepEqual(owing(b, {}, '2026-12-24'), ['high', 'low']); assert.deepEqual(owing(b, { high: '2026-12-23', low: '2026-12-24' }, '2026-12-24'), ['high']); assert.deepEqual(owing(b, { high: '2026-12-24', low: '2026-12-24' }, '2026-12-24'), []);
  const series = (id: string, to: number): ChainSeries => ({ id, from: FROM, data: new Float64Array(to + 1).fill(1) }); assert.equal(completeTo([series('a', 90), series('b', 90)], [series('a', 100), series('b', 100)], FROM), 100, 'the day under way is not whole'); assert.equal(completeTo([series('a', 90), series('b', 90)], [series('a', 100), series('b', 90)], FROM), 91); assert.equal(completeTo([series('a', 90), series('old', 20)], [series('a', 100), series('old', 20)], FROM), 100, 'one that stopped coming holds nobody up'); assert.equal(completeTo([], [], FROM), Infinity);
  assert.equal(finished({ n: 100, from: FROM }, FROM + 99.5 * DAY), 99); assert.equal(finished({ n: 100, from: FROM }, FROM + 200 * DAY), 100);
});

test('the words: when a bell rings, what a ring was, and how it stands since', () => {
  assert.deepEqual([whenRings('high', 85), whenShort('high', 85)], ['rings when a day ends above 85 after 30 days in a row below', 'above 85 after 30 days below']); assert.deepEqual([whenRings('low', 20), whenShort('low', 20)], ['rings when a day ends below 20 after 30 days in a row above', 'below 20 after 30 days above']); const r = { end: 'high', day: '2024-03-04', line: 85, read: 85.4 } as const;
  assert.equal(rangOn(r), 'Mar 4, 2024: All signals ended the day at 85.4, above 85 for the first time in more than 30 days.'); assert.equal(rangSays({ ...r, end: 'low', line: 20, read: 19.9 }), 'All signals ended the day at 19.9, below 20 for the first time in more than 30 days.');
  const past = (n: number) => pastOf('high', BELLS_OFF, figures(n))!; assert.equal(standSays('high', past(202), FROM), 'Above the line since Jul 20, 2026. It can ring again after 30 days in a row below.'); assert.equal(standSays('high', past(210), FROM), `It can ring again from Aug 22, 2026.`); assert.equal(standSays('high', past(240), FROM), 'Longest silence so far: 6 months.'); assert.equal(standSays('high', past(100), FROM), '', 'one that never rang is said to be so already');
});

test('a bell over a high stands clear of the words and of the one beside it, and inside the plot', () => {
  const at = (marks: { x: number; price: number; end: 'high' | 'low' }[], words: { x0: number; x1: number; y0: number; y1: number }[] = []) => bellHeights(marks, words, 15, 500); assert.ok(at([{ x: 50, price: 200, end: 'high' }])[0]! < 200 - 9); assert.ok(at([{ x: 50, price: 200, end: 'low' }])[0]! > 200 + 9);
  const word = { x0: 20, x1: 90, y0: 170, y1: 195 }; assert.ok(at([{ x: 50, price: 200, end: 'high' }], [word])[0]! + 9 < 170.6); const [a, b] = at([{ x: 50, price: 200, end: 'high' }, { x: 55, price: 201, end: 'high' }]); assert.ok(Math.abs(a! - b!) >= 15); assert.deepEqual(at([{ x: 5, price: 2, end: 'high' }, { x: 300, price: 499, end: 'low' }]).map(y => y > 5 && y < 495), [true, true]);
});

test('the bells of the two lines hang inside the chart, clear of the strip\'s keys and of each other, and on a phone between today and the edge', () => {
  const wide = { plotW: 1582, narrow: false }, far = holdsOf(wide, { high: 621, low: 661 }, 603); assert.deepEqual([far.high.y + 10, far.low.y + 10, far.high.x], [621, 661, far.low.x], 'each on its line, one under the other'); assert.ok(far.high.x + far.high.w < 1582);
  const top = holdsOf(wide, { high: 606, low: 661 }, 603).high; assert.ok(top.y > 603 && top.y < 606 && top.y + top.h > 606 && top.w <= 20, 'under the keys, and still at its line');
  const over = (a: { x: number; y: number; w: number; h: number }, b: typeof a): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  for (const r of [wide, { plotW: 340, narrow: true }]) for (let gap = 2; gap < 60; gap++) { const { high, low } = holdsOf(r, { high: 460, low: 460 + gap }, 440); assert.ok(!over(high, low), `${gap} px between the lines`); assert.ok(low.y < 460 + gap && low.y + low.h > 460 + gap, 'its line ends at it'); assert.equal(low.x === high.x, gap >= high.h - 6, 'beside the other only where it has to be'); }
  // Today stands about an eighth of the width from the edge; its dot is 4.5 px to each side.
  for (let plotW = 310; plotW <= 420; plotW += 10) assert.ok(holdsOf({ plotW, narrow: true }, { high: 453, low: 477 }, 441).low.x >= plotW * 0.876 + 5.5, `the dot of today is left free on a chart of ${plotW} px`);
});

test('the page keeps the names of its keys in step: which bells are on is read without the view, and what was looked at never travels in a backup', () => {
  const s = memory(), store = new MacroStore(s as unknown as Storage), b = withBell(withBell(BELLS_OFF, 'low', true, FROM), 'high', true, FROM); assert.equal(bellOn(s.getItem('hlm-macro-v1')), false); store.set({ bells: b }); assert.equal(MACRO_KEY, 'hlm-macro-v1', 'as switch.ts asks for it'); assert.equal(bellOn(s.getItem('hlm-macro-v1')), true); assert.deepEqual(new MacroStore(s as unknown as Storage).state.bells, b);
  store.set({ bells: BELLS_OFF }); assert.equal(bellOn(s.getItem(MACRO_KEY)), false); for (const raw of [null, '', '{', '[]', '{"bells":7}', '{"on":["x"]}']) assert.equal(bellOn(raw), false); assert.equal(backedKey(MACRO_KEY), true, 'the bells travel'); assert.equal(backedKey(BELLS_KEY), false); assert.deepEqual(readBells(JSON.parse(JSON.stringify(b))), b);
});

test('two tabs have one set of bells: what one turns on the other keeps with its next setting, and each has its own look', () => {
  const s = memory(), storage = s as unknown as Storage, old = new MacroStore(storage), now = new MacroStore(storage), heard: string[][] = []; old.subscribe((_, changed) => heard.push([...changed])); const b = withBell(withBell(BELLS_OFF, 'low', true, FROM), 'high', true, FROM);
  now.set({ bells: b, tint: 0.5 }); old.set({ stay: true }); assert.deepEqual(heard, [['bells'], ['stay']]); assert.deepEqual(old.state.bells, b); const kept = new MacroStore(storage).state; assert.deepEqual(kept.bells, b, 'the older tab did not lose them'); assert.equal(kept.stay, true); assert.notEqual(old.state.tint, 0.5, 'how the other looks is its own affair');
  // Turned off here: off there as well, as soon as it hears of it, and only once.
  old.set({ bells: withBell(b, 'low', false, FROM) }); assert.ok(now.state.bells.on.low); now.reread(); assert.equal(now.state.bells.on.low, undefined); assert.ok(now.state.bells.on.high); const said: string[][] = []; now.subscribe((_, changed) => said.push([...changed])); now.reread(); now.set({ stay: false }); assert.deepEqual(said, [['stay']]);
  // A page from before the bells keeps its settings without them, and storage can hold anything: this tab's stay as they are, and are kept again.
  for (const raw of ['{"tint":0.25}', '{', 'null', '7']) { s.setItem(MACRO_KEY, raw); now.reread(); assert.ok(now.state.bells.on.high, raw); } now.set({ tint: 0.75 }); assert.ok(new MacroStore(storage).state.bells.on.high);
});

test('a bell is struck twice and dies away, its high parts first; silent at volume 0', () => {
  const n = bellNotes(1); assert.equal(new Set(n.map(q => q.delay)).size, 2); assert.ok(n.every(q => q.wave === 'sine' && q.gain > 0 && q.decay <= 2.6)); const first = n.filter(q => q.delay === 0); assert.ok(first.reduce((s, q) => s + q.gain, 0) <= 0.43, 'no louder than the page’s other sounds together'); assert.ok(first[0]!.decay > first.at(-1)!.decay * 5); assert.ok(bellNotes(0).every(q => q.gain === 0));
});
