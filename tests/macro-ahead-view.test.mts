// The room right of today, by hand: what a point there means in the plot, in the line of all signals and on a row, what a press keeps, and how it goes again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { SignalsAhead, moveOf, type Grounds } from '../src/app/macro/ahead.ts';
import { Fan } from '../src/app/macro/ahead-fan.ts';
import { passSays, passesOf } from '../src/app/macro/ahead-marks.ts';
import { restAt } from '../src/app/macro/ahead-paint.ts';
import { DAY } from '../src/app/macro/candles.ts';
import type { Input } from '../src/app/macro/catalog.ts';
import { onDays, readChain, readPrices } from '../src/app/macro/data.ts';
import { standing } from '../src/app/macro/math.ts';
import { MacroView } from '../src/app/macro/scale.ts';
import { TOGETHER, VOTERS, together } from '../src/app/macro/together.ts';
import { PALETTES } from '../src/app/theme.ts';
import { FakePage } from './fake-dom.mts';

(globalThis as { window?: unknown }).window ??= globalThis;
const { AheadView } = await import('../src/app/macro/ahead-view.ts'), { traceOf } = await import('../src/app/macro/chart.ts');
const json = (path: string): unknown => JSON.parse(readFileSync(`src/app/public/macro/${path}`, 'utf8'));
const days = readPrices(json('prices/BTC.json'))!.days, held = new Map<string, Float64Array>(), W = 1000, H = 400, end = days.from + days.n * DAY, last = days.c[days.n - 1]!;
const x: Input = { days, chain(id) { let a = held.get(id); if (!a) held.set(id, a = onDays(readChain(json(`chain/${id}.json`))!, days)); return a; } };
const reads = new Map(VOTERS.map(i => [i.id, i.make(x).read])), grounds: Grounds = { days, chain: id => x.chain(id), read: id => reads.get(id) ?? null, cost: null };

/** A chart whose right half is the 500 days to come, over a strip of all signals 200 px tall: its line in the upper hundred, one row (`asks`) in the lower. */
function stand(row = 'mvrv', followed: unknown = null) {
  const view = new MacroView({ t0: end - 500 * DAY, t1: end + 500 * DAY, p0: last / 20, p1: last * 20 }); let drawn = 0;
  const chart = { view, plotW: W, plotH: H, leadRoom: 0, flat: 0, pointer: null, stripAt: (y: number) => y >= H ? { id: TOGETHER } : null, roomOf: () => ({}), regionAt: (_: number, y: number) => y < H ? 'plot' : 'strip', invalidateOver: () => { drawn++; } };
  const page = { coin: 'BTC', days, asOf: null as number | null, day: days.n - 1, maps: true, mapped: true, chart, grounds: () => ({ ...grounds, of: 'one' }), spanNow: () => 'all', span() { /* where it stood */ }, course: { running: false } };
  const compass = { on: false, edge: 0, reaches: null, rowed: false, ahead: () => null, reads: () => NaN, high: () => null, press: () => false }, times = { far: 0, lit: null, kept: '', marks: [] as unknown[], has: () => false, at: () => null, press: () => false, keep() { /* nothing is drawn here */ }, untap() { /* nor told */ }, keeps() { const was = this.kept; return () => { this.kept = was; }; }, show: (_: unknown): void => { /* it is in sight */ }, letGo: () => false }, map = { row, times, high: (_: unknown, v: number) => H + 100 * (1 - v), rowAt: () => H + 150, asks: (y: number) => y < H + 100 ? { id: TOGETHER, level: 1 - (y - H) / 100 } : { id: map.row, level: null } };
  const view_ = new AheadView(page as never, compass as never, map as never, null, followed as never); return { page, chart, map, compass, ahead: view_, drawn: () => drawn };
}
/** A ring in time on the day 300 from today, of a top in 2013 at a reading of 0.7: the marks that stand there, and what was asked of them. */
function ringed(s: ReturnType<typeof stand>, more: { on?: number; again?: boolean; open?: boolean } = {}) {
  const on = days.n - 1 + (more.on ?? 300), m = { kind: 'top', was: 1200, since: 500, from: on - 700, on, days: 700 }, asked: string[] = [], X = s.chart.view.xOf(days.from + (on + 0.5) * DAY, W), Y = H + 30, d = { m, v: 0.7, x: X, y: Y, again: more.again ?? true, open: more.open ?? false }, near = (x: number, y: number, touch: boolean): boolean => Math.hypot(x - X, y - Y) <= (touch ? 22 : 9);
  Object.assign(s.map.times, { marks: [m], at: (x: number, y: number, touch: boolean) => near(x, y, touch) ? d : null, has: near, press: (x: number, y: number, touch: boolean) => { if (!near(x, y, touch)) return false; asked.push('press'); return true; }, keep: (q: unknown, touch = false) => { asked.push(q ? touch ? 'keep by touch' : 'keep' : 'let go'); s.map.times.kept = q ? 'top1200' : ''; }, letGo: () => { const had = s.map.times.kept !== ''; s.map.times.kept = ''; if (had) asked.push('gone'); return had; } });
  Object.assign(s.page, { votes: { read: Float64Array.from({ length: days.n }, (_, i) => i === 1200 ? 0.7 : 0.4) } }); return { m, asked, X, Y };
}
/** What all signals read on each of the days there are. */
const juryReads = (): Float64Array => together(days.n, id => standing(reads.get(id)!))!.read;
const three = (p: number): boolean => Number(p.toPrecision(3)) === p;

test('a press right of today keeps the price of that height on that day; Escape lets it go', () => {
  const { ahead, chart, page } = stand(); let told = 0; ahead.tell(() => { told++; }); ahead.refresh(); assert.equal(ahead.ahead, 500); assert.equal(ahead.to, null); assert.equal(ahead.click(400, 100, false), false, 'the days there are belong to the chart');
  assert.ok(ahead.click(800, 100, false)); const k = ahead.kept!; assert.equal(k.at, end + 300 * DAY); assert.ok(three(k.price) && Math.abs(k.price / chart.view.pOf(100, H) - 1) < 0.006); assert.equal(told, 1);
  const all = ahead.all!, rows = ahead.rows!; assert.equal(rows.way.days, 301); assert.equal(rows.way.price, k.price); assert.ok(all.read > 0.5 && all.read <= 1 && all.votes.length === 4, `${all.read}`);
  page.day = 3000; assert.equal(ahead.supposed, null, 'a day of the past is pointed at'); assert.equal(ahead.to, k); page.day = days.n - 1; assert.equal(ahead.supposed, k);
  assert.ok(ahead.letGo()); assert.ok(!ahead.letGo()); assert.equal(ahead.kept, null); assert.equal(told, 2); assert.equal(ahead.rows!.to, null); assert.equal(ahead.rows!.way.days, 500, 'at rest: as if the price stood still');
});
test('in the line of all signals a height is a reading, and the price is the one that gives it', () => {
  const { ahead } = stand(); assert.ok(ahead.click(700, H + 30, false)); const got = ahead.all!.read; assert.ok(Math.abs(got - 0.7) < 0.01, `${got}`); assert.equal(ahead.kept!.by, TOGETHER); ahead.letGo();
  assert.ok(ahead.click(700, H + 0.5, false)); assert.ok(ahead.kept!.price > last * 10, 'a reading no price gives is the farthest price it leads to'); assert.ok(ahead.kept!.price <= last * 25);
  // Where far more price adds hardly anything it stops: a little short of the most there is, and of the least, whatever higher or lower reading is asked for.
  const s = stand(), fan = s.ahead.fan!, [least, most] = fan.ends(201); assert.ok(most > 0.93 && least < 0.05, `${least} to ${most}`); for (const [y, end] of [[0.5, most], [99.5, least]] as const) { assert.ok(s.ahead.click(700, H + y, false)); assert.ok(Math.abs(s.ahead.all!.read - end) < 0.006, `${s.ahead.all!.read} and ${end}`); s.ahead.letGo(); }
  const at = (level: number): number => { s.ahead.click(700, H + 100 * (1 - level), false); const p = s.ahead.kept!.price; s.ahead.letGo(); return p; }; let was = 0; for (const v of [0.02, 0.1, 0.3, 0.5, 0.7, 0.9, 0.94, 0.98]) { const p = at(v); assert.ok(p >= was, `${v}`); was = p; }
});
test('a reading a steady climb cannot give is met by a later one: the ring stands where the hand is, near and far, up to the highest there has been', () => {
  const { ahead, chart } = stand(); chart.view.t1 = end + 1400 * DAY; const most = [...juryReads()].filter(Number.isFinite).reduce((a, b) => Math.max(a, b)); let was = 0;
  for (const n of [40, 300, 749, 1045, 1390]) for (const v of [0.6, 0.8, 0.9, most]) {
    assert.ok(ahead.click(chart.view.xOf(end + (n - 0.5) * DAY, W), H + 100 * (1 - v), false)); const { way } = ahead.rows!, k = ahead.kept!; assert.equal(way.days, n); assert.ok(Math.abs(way.read(n) - v) < 0.012, `${v} in ${n} days: ${way.read(n)}`); assert.ok(k.price <= last * 24.1);
    if (n > 60) assert.equal(way.hold > 0, k.over !== undefined); if (n === 1045) { assert.ok((k.over ?? n) <= (was || n), 'the higher, the later'); was = k.over ?? n; } ahead.letGo();
  }
  assert.ok(was >= 60 && was < 200, `${was} days`);
});
test('on a row it is the nearest price at which the signal is among its lowest or its highest; one that ends today asks for nothing', () => {
  const { ahead } = stand('mvrv'), s = new SignalsAhead(grounds), n = 201, over = moveOf('mvrv'), low = s.priceAt('mvrv', n, 0.05, over)!, high = s.priceAt('mvrv', n, 0.95, over)!, near = Math.abs(Math.log(low / last)) < Math.abs(Math.log(high / last)) ? low : high;
  assert.ok(ahead.click(700, H + 150, false)); assert.ok(Math.abs(ahead.kept!.price / near - 1) < 0.006, `${ahead.kept!.price} and ${near}`); assert.equal(ahead.kept!.by, 'mvrv', 'kept with the row it was asked by'); assert.equal(ahead.rows!.way.hold, n - over, 'the price stands still until its last month');
  assert.equal(ahead.even(ahead.kept), null, 'nothing the Compass could read'); assert.ok(ahead.letGo()); assert.ok(ahead.click(600 + 20, H + 150, false)); assert.ok(ahead.click(510, H + 150, false)); assert.equal(ahead.even(ahead.kept), ahead.kept, 'so near there is no time to stand still');
  const none = stand('sopr'); assert.equal(none.ahead.click(700, H + 150, false), false); assert.equal(none.ahead.kept, null);
});
test('a price asked for by a reading may lie beyond the scale, which is told of it; a height in the plot never does, and the scale stands still under a pulled ring', () => {
  const { ahead, chart } = stand(); chart.view.p0 = last * 0.9; chart.view.p1 = last * 1.1; assert.equal(ahead.holds(), null);
  assert.ok(ahead.click(700, H + 10, false)); const far = ahead.kept!; assert.ok(far.price > last * 1.1, `${far.price}`); assert.equal(ahead.holds(), far.price); assert.ok(ahead.all!.read > 0.85, 'the reading pointed at, not that of the highest price in sight'); ahead.letGo(); assert.equal(ahead.holds(), null);
  assert.ok(ahead.click(800, 1, false)); assert.ok(ahead.kept!.price <= last * 1.1 * 1.006); assert.equal(ahead.holds(), null);
});
test('a ring in time is a place: the way runs to its day, at the price that gives the reading it had; pressed it stays, and pressed again it goes', async () => {
  const s = stand(), { ahead } = s, { m, asked, X, Y } = ringed(s), kept = () => ahead.kept, to = () => ahead.to, q = { x: X + 3, y: Y - 2, region: 'strip' as const, touch: false, alt: false }, rest = (): Promise<unknown> => new Promise(done => setTimeout(done, 190)); ahead.refresh();
  ahead.heed(q); await rest(); ahead.heed(q); const place = to()!; assert.equal(place.at, days.from + m.on * DAY, 'its day, not the pointer’s'); assert.equal(place.ring, 'top1200'); const { way } = ahead.rows!; assert.equal(way.days, 300); assert.ok(Math.abs(way.read(300) - 0.7) < 0.01, `${way.read(300)}`); assert.equal(kept(), null); assert.deepEqual(asked, []);
  assert.ok(ahead.click(X + 3, Y - 2, false)); assert.deepEqual(asked, ['keep']); const k = kept()!; assert.deepEqual(k, place); assert.equal(ahead.cursor(X, Y), 'pointer'); ahead.heed(q); assert.equal(to(), k); assert.deepEqual(ahead.offers(TOGETHER), { id: TOGETHER, x: X, y: Y }, 'a press lets go of it');
  // Pressed again: gone, and it stays gone until the mouse has moved on.
  assert.ok(ahead.click(X + 3, Y - 2, false)); assert.equal(kept(), null); assert.deepEqual(asked, ['keep', 'let go']); assert.equal(ahead.offers(TOGETHER), null); for (let i = 0; i < 2; i++) { ahead.heed(q); await rest(); } ahead.heed({ ...q, x: X + 5 }); assert.equal(to(), null); ahead.heed({ ...q, x: X - 80 }); await rest(); ahead.heed({ ...q, x: X - 80 }); assert.ok(to()); assert.equal(to()!.ring, undefined);
  // With another place kept it is shown while it is pointed at, and a press leads the place there.
  assert.ok(ahead.click(600, H + 60, false)); const other = kept()!, { view } = s.chart, day = view.xOf(other.at + DAY / 2, W); ahead.heed({ ...q, x: 600, y: H + 60 }); assert.ok(Math.abs(ahead.offers(TOGETHER)!.x - day) < 0.01); view.t0 += 50 * DAY; view.t1 += 50 * DAY; assert.equal(ahead.offers(TOGETHER), null, 'the chart moved on under the mouse'); view.t0 -= 50 * DAY; view.t1 -= 50 * DAY; ahead.heed(q); await rest(); ahead.heed(q); assert.equal(to()!.ring, 'top1200'); assert.equal(kept(), other); ahead.heed({ ...q, x: X - 80 }); assert.equal(to(), other); assert.ok(ahead.click(X, Y, false)); assert.equal(kept()!.ring, 'top1200'); assert.ok(ahead.letGo()); assert.equal(kept(), null); assert.ok(!ahead.letGo(), 'the ring’s time went with it'); ahead.quiet();
});
test('over the price a hand close to the day such a ring points to stands on it, and the words say as long as when', () => {
  const s = stand(), { ahead, chart } = s, { m, X } = ringed(s), day = days.from + m.on * DAY, at = (x: number): number => { ahead.click(x, 120, false); const k = ahead.kept!.at; ahead.letGo(); return k; }; ahead.refresh(); assert.equal(at(X + 4.5), day); assert.equal(at(X - 4.5), day); assert.notEqual(at(X + 12), day); assert.notEqual(at(X - 12), day);
  // What is painted in a label, line by line.
  const said: string[] = [], ctx = new Proxy({}, { get: (_, k) => k === 'measureText' ? (q: string) => ({ width: q.length * 5 }) : k === 'fillText' ? (q: string) => { said.push(q); } : () => undefined, set: () => true }), g = globalThis as Record<string, unknown>, had = g.Path2D; g.Path2D = class { moveTo() { /* no picture */ } lineTo() { /* here */ } }; Object.assign(s.page, { palette: PALETTES.nightfall, allOn: () => null, compass: null }); Object.assign(s.compass, { over() { /* nor here */ } });
  const label = (narrow: boolean): string[] => { said.length = 0; ahead.over(ctx as never, { p: PALETTES.nightfall, view: chart.view, w: W, h: H, narrow } as never); return said.filter(q => q !== '×'); };
  try { ahead.click(X, 60, false); const [, , third] = label(false); assert.match(third!, /^700 days after the low, as in \d{4} \(All signals at 70 then\)$/); assert.match(label(true)[2]!, /^700 days after the low, as in \d{4}$/); ahead.letGo(); ahead.click(X, H + 30, false); assert.equal(ahead.kept!.ring, 'top1200'); assert.match(label(false)[2]!, /^700 days after the low, as in \d{4}$/, 'it reads the same as then'); ahead.letGo(); ahead.click(X - 100, 60, false); assert.equal(label(false).length, 2); } finally { g.Path2D = had; }
  // Its ring pulled along rests there too, and goes on.
  ahead.letGo(); ahead.click(X - 60, 100, false); g.Path2D = class { moveTo() { /* no picture */ } lineTo() { /* here */ } }; try { label(false); } finally { g.Path2D = had; } const from = chart.view.xOf(ahead.kept!.at + DAY / 2, W), y = chart.view.yOf(ahead.kept!.price, H); assert.ok(ahead.grab(from, y, false)); ahead.pull(X - 3, y); assert.equal(ahead.kept!.at, day); ahead.pull(X + 20, y); assert.notEqual(ahead.kept!.at, day); ahead.drop();
});
test('a ring of the past leads to its day to come; one whose day is over, the low so far and one beyond the reach only tell their time', () => {
  const past = stand(), a = ringed(past, { again: false }), its = () => past.ahead.kept; assert.ok(past.ahead.click(a.X, a.Y, false)); assert.equal(its()!.at, days.from + a.m.on * DAY); assert.ok(past.ahead.click(a.X, a.Y, false)); assert.equal(its(), null); let shown = 0; past.map.times.show = () => { shown++; }; past.ahead.click(a.X, a.Y, false); assert.equal(shown, 1, 'and its day is brought into sight');
  for (const more of [{ on: -40, again: false }, { open: true, again: false }, { on: 1700 }]) { const s = stand(), b = ringed(s, more); assert.ok(s.ahead.click(b.X, b.Y, false)); assert.equal(s.ahead.kept, null); assert.deepEqual(b.asked, ['press'], JSON.stringify(more)); }
});
test('while what followed earlier times is up, a ring in time is a target all the same, and no other place is kept', () => {
  const others = { on: false, least: 0, spare: 0, start: null, note: '', click: () => false, escape: () => true, quiet() { /* nothing is lit */ }, untap() { /* nor told */ } }, s = stand('mvrv', others), { ahead } = s, { X, Y, asked } = ringed(s), kept = (): string | undefined => ahead.kept?.ring; ahead.refresh();
  assert.ok(ahead.click(800, 100, false)); assert.ok(ahead.kept); others.on = true; ahead.refresh(); assert.equal(ahead.kept, null, 'they begin with the room free'); assert.equal(ahead.click(800, 100, false), false); assert.equal(ahead.kept, null);
  assert.ok(ahead.click(X, Y, false)); assert.equal(kept(), 'top1200'); ahead.refresh(); assert.equal(kept(), 'top1200', 'it stays when the page draws again'); assert.ok(ahead.click(X, Y, false)); assert.equal(ahead.kept, null); assert.equal(asked.at(-1), 'let go');
  assert.ok(ahead.click(X, Y, false)); assert.ok(ahead.letGo()); assert.equal(ahead.kept, null, 'Escape lets go of the place first'); others.on = false; ahead.refresh(); assert.ok(ahead.click(800, 100, false)); assert.ok(ahead.kept);
});
test('a place kept at a ring goes along when the ring moves on with a lower low', () => {
  const s = stand(), { ahead } = s, { m, X, Y } = ringed(s), kept = () => ahead.kept; assert.ok(ahead.click(X, Y, false)); const k = kept()!; ahead.refresh(); assert.equal(kept(), k); s.map.times.marks = [{ ...m, on: m.on + 9 }]; ahead.refresh(); assert.equal(kept()!.at, k.at + 9 * DAY); assert.equal(kept()!.ring, 'top1200'); s.map.times.marks = []; ahead.refresh(); assert.equal(kept()!.at, k.at + 9 * DAY, 'switched off, the place stays');
});
test('one more press on a place lets go of it: on its reading, on its row, and one beside it moves it', () => {
  const { ahead } = stand('mvrv'), kept = () => ahead.kept; ahead.refresh(); assert.ok(ahead.click(700, H + 30, false)); assert.ok(ahead.click(703, H + 28, false)); assert.equal(kept(), null); assert.ok(ahead.click(700, H + 30, false)); const a = kept()!; assert.ok(ahead.click(700, H + 60, false)); assert.notEqual(kept(), a); assert.ok(kept(), 'another reading of that day is another place');
  assert.ok(ahead.click(700, H + 150, false)); assert.equal(kept()!.by, 'mvrv'); assert.ok(ahead.click(702, H + 150, false)); assert.equal(kept(), null); assert.ok(ahead.click(700, H + 30, true)); assert.ok(ahead.click(712, H + 34, true), 'a finger is wider'); assert.equal(kept(), null);
});
test('four years ahead can be asked for, and the Compass goes as far as it knows on the same way', () => {
  const s = stand(), { ahead, chart, compass } = s; chart.view.t0 = end; chart.view.t1 = end + 2000 * DAY; assert.ok(ahead.click(600, H + 30, false)); assert.equal(ahead.kept!.at, end + 1200 * DAY); assert.equal(ahead.rows!.way.days, 1201); assert.ok(Math.abs(ahead.all!.read - 0.7) < 0.02, `${ahead.all!.read}`); assert.ok(ahead.click(900, H + 30, false)); assert.equal(ahead.kept!.at, end + 1460 * DAY, 'no further');
  Object.assign(compass, { reaches: end + 729 * DAY }); const k = ahead.kept!, c = ahead.even(k)!; assert.equal(c.at, end + 729 * DAY); assert.ok(Math.abs(Math.log(c.price / last) / Math.log(k.price / last) - 730 / 1461) < 1e-9, 'half of the way in half of the time'); ahead.letGo(); assert.ok(ahead.click(600, 100, false)); assert.equal(ahead.kept!.by, TOGETHER, 'over the price the Compass is not asked further than it knows'); assert.ok(ahead.click(200, 60, false)); assert.equal(ahead.kept!.by, 'compass'); assert.equal(ahead.even(ahead.kept), ahead.kept);
});
test('a finger that rests on a ring in time goes to it; led on from there, or put down beside it, it sets a price', () => {
  const s = stand(), { ahead } = s, { m, asked, X, Y } = ringed(s), kept = () => ahead.kept; ahead.refresh();
  assert.ok(ahead.grab(X + 12, Y, true)); ahead.pull(X + 12, Y); ahead.pull(X + 14, Y + 2); assert.deepEqual(asked, ['keep by touch']); assert.equal(kept()?.at, days.from + m.on * DAY); ahead.pull(X - 40, Y + 20); assert.equal(s.map.times.kept, ''); const led = kept()!; assert.equal(led.ring, undefined); ahead.pull(X + 3, Y); assert.equal(kept()!.ring, 'top1200', 'led over it, it rests there'); ahead.drop(); ahead.letGo();
  assert.ok(ahead.grab(700, Y, true)); ahead.pull(700, Y); assert.equal(kept()?.at, end + 200 * DAY); ahead.drop();
});
test('what a finger showed by resting goes again where it turns out to have tapped: its tap then keeps, or lets go, as any other', () => {
  const s = stand(), { ahead } = s, { X, Y } = ringed(s); ahead.refresh();
  const tap = (x: number, y: number, rested: boolean): void => { assert.ok(ahead.grab(x, y, true)); if (rested) { const back = ahead.keeps(), was = ahead.kept; ahead.pull(x, y); assert.ok(ahead.kept, 'shown'); back(); assert.equal(ahead.kept, was); } ahead.drop(); ahead.click(x, y, true); };
  for (const [x, y, ring] of [[X, Y, 'top1200'], [700, Y, undefined]] as const) for (const rested of [false, true]) { tap(x, y, rested); assert.equal(ahead.kept?.ring, ring); assert.ok(ahead.kept); tap(x, y, rested); assert.equal(ahead.kept, null, `the second tap lets go of it${rested ? ', the finger taken to rest' : ''}`); assert.equal(s.map.times.kept, ''); }
});
test('it is there only while something drawn can speak of a day to come', () => {
  const { ahead, page, chart } = stand(); ahead.refresh(); assert.ok(ahead.click(800, 100, false)); const room = ahead.ahead; page.mapped = false; ahead.refresh(); assert.equal(ahead.ahead, room, 'its room stands before its readings are here'); assert.equal(ahead.kept, null); page.maps = false; ahead.refresh(); assert.equal(ahead.ahead, 0); assert.equal(ahead.kept, null); assert.equal(ahead.click(800, 100, false), false);
  page.maps = page.mapped = true; page.asOf = end; ahead.refresh(); assert.equal(ahead.ahead, 0); assert.equal(ahead.fan, null); page.asOf = null; chart.flat = 1; assert.equal(ahead.click(800, 100, false), false);
});
test('a hand is on the place while it is pointed at, pulled or led about; a place that is only kept has none', async () => {
  const { ahead } = stand(), q = { x: 800, y: H + 30, region: 'strip' as const, touch: false, alt: false }; assert.equal(ahead.handed, false); ahead.heed(q); await new Promise(done => setTimeout(done, 190)); ahead.heed(q); assert.equal(ahead.handed, true); ahead.heed(null); assert.equal(ahead.handed, false);
  assert.ok(ahead.click(700, H + 30, false)); assert.ok(ahead.to); assert.equal(ahead.handed, false, 'kept: nobody holds it'); ahead.letGo();
  assert.ok(ahead.grab(700, H + 30, true)); assert.equal(ahead.handed, true, 'a finger down in the strip'); ahead.pull(720, H + 60); assert.ok(ahead.to); ahead.drop(); assert.equal(ahead.handed, false); ahead.letGo();
});
test('a mouse shows it after a moment’s rest, a finger never by pointing', async () => {
  const { ahead, drawn } = stand(), q = { x: 800, y: 100, region: 'plot' as const, touch: false, alt: false }; ahead.heed(q); assert.equal(ahead.to, null); await new Promise(done => setTimeout(done, 190)); assert.equal(drawn(), 1, 'drawn again once it has rested'); ahead.heed(q); assert.equal(ahead.to!.at, end + 300 * DAY);
  ahead.heed({ ...q, touch: true }); assert.equal(ahead.to, null); ahead.heed(null); ahead.quiet();
});
test('with a place kept a signal’s row still shows its own while it is pointed at, but for the one just pressed', async () => {
  const { ahead, map } = stand('mvrv'), at = (row: string): { x: number; y: number; region: 'strip'; touch: boolean; alt: boolean } => { map.row = row; return { x: 700, y: H + 150, region: 'strip', touch: false, alt: false }; }, rest = (): Promise<unknown> => new Promise(done => setTimeout(done, 190));
  assert.ok(ahead.click(800, 100, false)); const k = ahead.kept!; ahead.heed(at('mvrv')); await rest(); ahead.heed(at('mvrv')); assert.equal(ahead.to!.by, 'mvrv'); assert.equal(ahead.kept, k, 'the kept one waits'); ahead.heed(at('golden')); assert.equal(ahead.to!.by, 'golden', 'from row to row at once');
  ahead.heed({ x: 700, y: H + 30, region: 'strip', touch: false, alt: false }); assert.equal(ahead.to, k, 'over the line of all signals the kept one stands'); ahead.heed({ x: 700, y: 60, region: 'plot', touch: false, alt: false }); assert.equal(ahead.to, k);
  ahead.heed(at('golden')); assert.ok(ahead.click(700, H + 150, false)); const g = ahead.kept!; assert.equal(g.by, 'golden'); await rest(); ahead.heed(at('golden')); assert.equal(ahead.to, g, 'pressed: what was kept is shown, not what is under the pointer'); ahead.heed(at('mvrv')); await rest(); ahead.heed(at('mvrv')); assert.equal(ahead.to!.by, 'mvrv'); ahead.heed(null); assert.equal(ahead.to, g); ahead.quiet();
});
test('a finger right of today in a strip leads the place about, and what it lifts from stays; in the plot, and for a mouse, a press is a press', () => {
  const { ahead, chart } = stand('mvrv'); assert.equal(ahead.grab(800, 100, true), false, 'on the prices the chart is the finger\'s'); assert.equal(ahead.grab(700, H + 30, false), false); assert.equal(ahead.grab(300, H + 30, true), false, 'a day that is over');
  assert.ok(ahead.grab(700, H + 30, true)); assert.equal(ahead.kept, null, 'nothing before it rests or moves'); ahead.pull(700, H + 30); const one = ahead.kept!; assert.equal(one.by, TOGETHER); assert.ok(Math.abs(ahead.all!.read - 0.7) < 0.01);
  ahead.pull(760, H + 60); const two = ahead.kept!; assert.equal(two.at, end + 260 * DAY); assert.ok(two.price < one.price, 'a lower reading, a lower price'); ahead.pull(760, H + 150); assert.equal(ahead.kept!.by, 'mvrv', 'over a row, that signal\'s own'); assert.equal(ahead.kept!.over, moveOf('mvrv'));
  const last_ = ahead.kept; ahead.pull(300, H + 150); assert.equal(ahead.kept, last_, 'where there is nothing to ask it stays'); ahead.drop(); assert.equal(ahead.kept, last_);
  // Let go, a press on the ring takes hold of that again, by a price.
  chart.view.p0 = last / 20; assert.equal(ahead.click(0, 0, true), false); assert.ok(ahead.letGo());
});
test('the fan is made anew only when the price has moved on', () => {
  const { ahead, page } = stand(), f = ahead.fan!; assert.ok(f instanceof Fan); assert.equal(ahead.fan, f); const c = Float64Array.from(days.c); c[days.n - 1] = last * 1.004; page.days = { ...days, c }; page.grounds = () => ({ ...grounds, days: page.days, of: 'one' }); assert.equal(ahead.fan, f); c[days.n - 1] = last * 1.03; assert.notEqual(ahead.fan, f);
});
test('the line across a strip rests on the day’s reading, and has the reading’s own places', () => {
  assert.equal(restAt(100, 104), 104); assert.equal(restAt(100, 106), 100); assert.equal(restAt(100, NaN), 100);
  const view = new MacroView({ t0: days.from + 100 * DAY, t1: days.from + 200 * DAY, p0: 1, p1: 2 }), r = { view, days, plotW: 500 } as never, t = traceOf(r, d => d === 150 ? NaN : d, v => v); assert.equal(t.ys[0], 99); assert.equal(t.ys.at(-1), 200); assert.ok(!t.ys.includes(150)); assert.ok(Math.abs(t.xs[1]! - 2.5) < 1e-9, 'in the middle of its day');
  view.t1 = days.from + 2100 * DAY; const far = traceOf(r, d => d, v => v); assert.ok(far.xs.length > 400 && far.xs.length < 800, `${far.xs.length}`);
});

test('a mark stands on the first day in another part, however far apart the steps are; a day like the one before has none', () => {
  const part = (day: number): number => day < 13 ? 1 : day < 40 ? 2 : day < 41 ? 0 : 1; assert.deepEqual(passesOf([1, 10, 20, 30, 39, 40, 60], part), [{ day: 13, from: 1, to: 2 }, { day: 40, from: 2, to: 0 }, { day: 41, from: 0, to: 1 }]);
  assert.deepEqual(passesOf([1, 1, 2, 2, 3], () => 1), []); assert.deepEqual(passesOf([], part), []); assert.deepEqual(passesOf([12, 13], part), [{ day: 13, from: 1, to: 2 }]);
});
test('the marks of a way that is kept: pointed at or tapped, one says which range begins there, when and at what price; the place stays where it is', () => {
  const g = globalThis as Record<string, unknown>, had = g.Path2D; g.Path2D = class { moveTo(): void { /* nothing is drawn */ } lineTo(): void { /* nor here */ } closePath(): void { /* nor here */ } }; const off = new FakePage().install();
  try {
    const { ahead, chart, page, compass } = stand(), ends = { low: 0.2, high: 0.6 }, at = (x: number, y: number) => ({ x, y, region: 'plot' as const, touch: false, alt: false }), ink = '#808080', p = { bg: ink, text: ink, muted: ink, panel: ink, line: ink, bid: ink, ask: ink, dark: true };
    Object.assign(page, { allOn: () => ({ ends }), palette: p }); Object.assign(compass, { over: () => { /* nothing of it is drawn */ } }); Object.assign(chart, { legendFoot: 0, legendBottom: 0, legendRight: 0, over: { getBoundingClientRect: () => ({ left: 0, top: 0 }) } });
    const wide = { width: 60 }, ctx = new Proxy({}, { get: () => () => wide, set: () => true }) as never, paint = (): void => { ahead.over(ctx, { p, view: chart.view, w: W, h: H, days, narrow: false } as never); };
    assert.ok(ahead.click(900, 60, false)); const k = ahead.kept!; paint(); const { way } = ahead.rows!, first = Array.from({ length: way.days }, (_, i) => i + 1).find(d => way.read(d) >= ends.high)!; assert.ok(first > 20 && first < way.days - 20, `${first} of ${way.days}`);
    const x = chart.view.xOf(days.from + (days.n - 0.5 + first) * DAY, W), y = chart.view.yOf(way.closeOn(first), H); assert.equal(ahead.marked, null, 'nothing points at it'); ahead.heed(at(x + 2, y + 2)); const q = ahead.marked!; assert.ok(q, 'found on the way to the day');
    assert.equal(q.name, 'All signals'); assert.equal(q.read, String(Math.round(way.read(first) * 100))); assert.equal(q.what, 'in its highest 5 % of days'); assert.match(q.when, /^\$[\d,.]+ on \w+ \d+, \d{4}, at a steady pace$/); assert.ok(Math.abs(q.price / way.closeOn(first) - 1) < 1e-9);
    const said = passSays(q); assert.deepEqual(said.map(l => l.text).slice(0, 3), [q.read, 'From here: in its highest 5 % of days', q.when]); assert.equal(said[0]!.label, 'All signals');
    ahead.heed(at(x + 30, y + 30)); assert.equal(ahead.marked, null); assert.ok(ahead.click(x + 3, y, false)); assert.equal(ahead.kept, k, 'a press on a mark moves nothing'); ahead.heed(null); assert.equal(ahead.marked, null);
    assert.ok(ahead.click(x + 15, y, true)); assert.ok(ahead.marked, 'a finger is wider'); ahead.heed(null); assert.ok(ahead.marked, 'and what it tapped stays'); paint(); assert.ok(ahead.click(x + 15, y, true)); assert.equal(ahead.marked, null, 'tapped again it goes'); assert.equal(ahead.kept, k);
    ahead.heed({ ...at(x + 15, y), touch: true }); assert.ok(ahead.marked, 'a finger that rests on it sees it too'); ahead.heed({ ...at(x + 15, y), touch: true }, true); assert.equal(ahead.marked, null, 'one that moves the chart along with it does not'); ahead.heed(null); assert.equal(ahead.marked, null);
    ahead.click(x, y, true); assert.ok(ahead.marked); ahead.heed({ ...at(x + 60, y + 60), touch: true }); assert.equal(ahead.marked, null, 'a finger that asks elsewhere is done with it'); ahead.heed(null); assert.equal(ahead.marked, null);
    ahead.click(x, y, true); assert.ok(ahead.marked); assert.ok(ahead.letGo()); assert.equal(ahead.marked, null); paint(); assert.equal(ahead.click(400, 100, true), false);
  } finally { off(); if (had === undefined) delete g.Path2D; else g.Path2D = had; }
});
test('led to the plot’s right end the ring stays in sight, the last day it can be led to is told of while a hand has it, and it goes no further than that', () => {
  const { ahead, chart } = stand(); ahead.refresh(); assert.equal(ahead.last, null, 'nobody leads it');
  assert.ok(ahead.click(700, 100, false)); assert.equal(ahead.last, null, 'kept, but in no hand'); const y = H + 30; assert.ok(ahead.grab(700, y, true)); ahead.pull(720, y); const most = ahead.last; assert.ok(most !== null && most > end + 1450 * DAY && most < end + 1462 * DAY);
  chart.leadRoom = 60; ahead.pull(W + 80, y); const { at } = ahead.kept!; assert.ok(at <= chart.view.tOf(W - 60, W) && at > chart.view.tOf(W - 64, W), 'its ring clear of what stands at the end');
  chart.view.t1 += 1200 * DAY; chart.view.t0 += 1200 * DAY; ahead.pull(W + 80, y); assert.equal(ahead.kept!.at, most, 'and no further than that day'); ahead.drop(); assert.equal(ahead.last, null);
});
