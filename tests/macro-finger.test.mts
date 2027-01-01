/** A finger on the strips under the Macro view's price: what it moves there, what it leaves alone, and how it leads a place right of today (macro/chart.ts). */
import assert from 'node:assert/strict';
import fs from 'node:fs';
import test from 'node:test';
import { FakeElement, FakeEvent, FakePage } from './fake-dom.mts';
import { pageClock } from './page-clock.mts';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import { MacroChart, type ChartGuest, type ChartHost, type ChartStrip } from '../src/app/macro/chart.ts';
import { PALETTES } from '../src/app/theme.ts';

const N = 400, FROM = Date.UTC(2020, 0, 1), W = 360, H = 700, flat = (v: number): Float64Array => new Float64Array(N).fill(v), days: Days = { from: FROM, n: N, o: flat(100), h: flat(104), l: flat(97), c: flat(101), v: flat(1) };
const strip = (id: string): ChartStrip => ({ id, name: id, color: '#888', data: flat(1), log: false, place: flat(0.5), marks: [], since: 0, say: String });
type Hand = (type: 'pointerdown' | 'pointermove' | 'pointerup' | 'pointerleave' | 'lostpointercapture', x: number, y: number, kind?: { id?: number; mouse?: boolean; at?: number; /** The moves the browser made this one of. */ way?: readonly { x: number; at: number }[] }) => void;
/** A phone's chart with two strips and room for a year to come, and a hand on it; the guest writes down what it is told. */
async function chart(run: (c: MacroChart, hand: Hand, told: string[], takes: { all: boolean }, touched: (what: unknown) => void) => void | Promise<void>): Promise<void> {
  const pg = new FakePage(), done = pg.install(), proto = FakeElement.prototype as unknown as Record<string, unknown>, g = globalThis as Record<string, unknown>, had = new Map(['ResizeObserver', 'Path2D', 'cancelAnimationFrame', 'requestAnimationFrame'].map(k => [k, g[k]])); let change = (): void => { /* once it is observed */ };
  const does: Record<string, unknown> = { measureText: (text: string) => ({ width: text.length * 6 }), createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }), createLinearGradient: () => ({ addColorStop() { /* one ink will do */ } }) };
  proto.getContext = () => new Proxy({}, { get: (_, k) => does[k as string] ?? (() => undefined), set: () => true });
  // Frames that tell the time, as a screen's do: what glides comes along by it.
  g.requestAnimationFrame = (run: (t: number) => void) => setTimeout(() => { run(performance.now()); }, 8);
  g.cancelAnimationFrame = (id: number) => { clearTimeout(id); }; g.Path2D = class { moveTo(): void { /* - */ } lineTo(): void { /* - */ } rect(): void { /* - */ } arc(): void { /* - */ } closePath(): void { /* - */ } addPath(): void { /* - */ } }; g.ResizeObserver = class { constructor(f: () => void) { change = f; } observe(): void { /* told by hand */ } };
  const told: string[] = [], takes = { all: false }, at = (x: number, y: number): string => `${Math.round(x)},${Math.round(y)}`;
  try {
    const c = new MacroChart({ palette: () => PALETTES.nightfall, title: () => 'BTC', candles: () => ({ kind: 'filled', ink: () => ({ body: '#fff', edge: '#fff', wick: '#fff' }) }), paintDrawings: () => [], paintEditing: () => { /* none */ } } as unknown as ChartHost), box = { left: 0, top: 0, right: W, bottom: H, width: W, height: H };
    for (const e of [c.root, c.over]) (e as unknown as { getBoundingClientRect(): object }).getBoundingClientRect = () => box;
    Object.assign(c.over, { setPointerCapture() { /* none to hold */ } });
    // A guest that answers a finger right of today, and nothing else.
    c.guest = { ahead: 365, edge: 0, behind() { /* - */ }, over() { /* - */ }, grab: (x, y, touch) => { const mine = takes.all && touch && c.regionAt(x, y) === 'strip'; if (mine) told.push('grab'); return mine; }, pull: (x, y) => { told.push(`pull ${at(x, y)}`); }, drop: () => { told.push('drop'); }, click: (x, y) => { told.push(`click ${at(x, y)}`); return true; }, cursor: () => '', untap: () => { told.push('untap'); } } satisfies ChartGuest;
    c.days = days; c.strips = [strip('compass'), strip('together')]; change(); c.view.t0 = FROM; c.view.t1 = FROM + 600 * DAY; c.view.p0 = 40; c.view.p1 = 250; c.auto = true;
    const hand: Hand = (type, x, y, { id = 1, mouse = false, at = performance.now(), way } = {}) => { const e = new FakeEvent(type); Object.assign(e, { ...(way ? { getCoalescedEvents: () => way.map(o => ({ clientX: o.x, clientY: y, timeStamp: o.at })) } : {}), clientX: x, clientY: y, timeStamp: at, pointerId: id, pointerType: mouse ? 'mouse' : 'touch', button: 0, buttons: type === 'pointerup' ? 0 : 1, altKey: false }); (c.over as unknown as FakeElement).dispatchEvent(e); };
    // A touch anywhere on the page, as what listens to all of it hears it.
    const touched = (target: unknown): void => { for (const fn of [...(pg.listeners.get('pointerdown') ?? [])]) fn(Object.assign(new FakeEvent('pointerdown'), { target }) as never); };
    await run(c, hand, told, takes, touched); c.done();
  } finally { for (const [k, v] of had) if (v === undefined) delete g[k]; else g[k] = v; delete proto.getContext; done(); }
}
test('the ring where a line’s rule was published and the days a strip marks along its edges tell what they are, before anything that lies under them', t => { const { awake } = pageClock(t); return chart((c, hand) => {
  const told: string[] = [], asked: string[] = [], place = flat(0.5); place.fill(0.97, 100, 120); place.fill(0.02, 200, 203); c.onMark = q => { told.push(`${q.kind} ${q.id} ${q.day}${q.early ? ' early' : ''} ${q.said}`.trim()); }; c.onAsk = q => { if (q) asked.push(q.id); else told.push('-'); };
  c.strips = [{ ...strip('mvrv'), place, since: 110, data: Float64Array.from({ length: N }, (_, i) => i / 100) }, strip('other')]; c.lines = [{ id: 'avg', name: 'Average', by: 1, color: '#aa7700', width: 2, data: flat(140), since: 250, home: 1 } as unknown as MacroChart['lines'][number]];
  const move = (x: number, y: number, rests = 30): string => { told.length = 0; hand('pointermove', x, y, { mouse: true }); awake(rests); c.invalidateOver(); awake(30); return told.at(-1) ?? ''; }, top = c.stripTop(0), foot = top + c.stripTall(0);
  assert.equal(move(on(c, 103), top + 3), '', 'not before the pointer has rested there a moment'); assert.equal(move(on(c, 103), top + 3, 220), 'high mvrv 103 early 1.03');
  assert.equal(move(on(c, 115), top + 3), 'high mvrv 115 1.15'); assert.equal(move(on(c, 201), foot - 4), 'low mvrv 201 2.01'); assert.equal(move(on(c, 201), top + 3), '-', 'nothing is marked there'); assert.equal(move(on(c, 300), foot - 4), '');
  // A finger there means the reading beside them, or the strip's own edge.
  const tap = (x: number, y: number): string => { told.length = 0; hand('pointerdown', x, y); hand('pointerup', x, y); c.invalidateOver(); awake(30); return told.at(-1) ?? ''; }; for (const [x, y] of [[on(c, 115), top + 4], [on(c, 201), foot - 3], [on(c, 201), foot - 12]] as const) assert.ok(!/high|low/.test(tap(x, y)));
  asked.length = 0; const ring = c.view.yOf(140, c.plotH); assert.equal(move(on(c, 250), ring, 220), 'born avg 250'); assert.deepEqual(asked, [], 'the line under the ring is not told of as well'); assert.equal(c.asks(on(c, 250), ring, false), null, 'nor what a press on it is about: that opens its card'); assert.equal(c.asks(on(c, 270), ring, false)?.id, 'avg'); assert.equal(move(on(c, 250) + 20, c.view.yOf(200, c.plotH)), '-');
}); });
/** How long a finger lies still until it is taken to be held. */
const HELD = 240;
const stands = (c: MacroChart): string => [c.view.p0, c.view.p1, c.view.t0, c.view.t1, c.auto, ...c.strips.map((_, i) => c.stripTall(i))].join(' ');
/** The middle of a strip, and a day of the past or to come on the chart. */
const mid = (c: MacroChart, i: number): number => c.stripTop(i) + c.stripTall(i) / 2, on = (c: MacroChart, day: number): number => c.view.xOf(FROM + (day + 0.5) * DAY, c.plotW);

test('with the days cut, as in a replay, the last of them stays in view with days before it, and the chart goes no further than it has to', () => chart(c => {
  const all = c.days, cut = (n: number): void => { c.days = { ...all, n }; }, last = (): number => (c.days.from + c.days.n * DAY - c.view.t0) / (c.view.t1 - c.view.t0), look = (from: number, wide: number): void => { c.view.t0 = FROM + from * DAY; c.view.t1 = c.view.t0 + wide * DAY; };
  look(N - 60, 80); cut(N - 5); assert.equal(c.keepEnd(), false, 'it is in view: nothing moves'); assert.equal(c.view.t0, FROM + (N - 60) * DAY);
  cut(N - 100); assert.equal(c.keepEnd(), true, 'a day before the window'); assert.ok(last() > 0.35 && last() < 0.45, String(last())); assert.ok(Math.abs(c.view.t1 - c.view.t0 - 80 * DAY) < 1, 'as close as it was'); assert.equal(c.keepEnd(), false);
  cut(N - 10); assert.equal(c.keepEnd(), true, 'a day after it'); assert.ok(last() > 0.6 && last() <= 1, String(last())); look(0, 80); cut(20); assert.equal(c.keepEnd(), true); assert.ok(c.view.t0 <= FROM && FROM - c.view.t0 < 2 * DAY, 'no further back than the first day');
}));

test('a mouse that goes from the plot onto a key of the legend leaves the day as it was, so that nothing there moves; gone from both, today is told of again', () => chart((c, hand) => {
  const root = new FakeElement('div'), key = new FakeElement('button'), other = new FakeElement('button'); root.append(key); c.legend = root as unknown as HTMLElement;
  const goes = (from: FakeElement, to: FakeElement | null): void => { from.dispatchEvent(Object.assign(new FakeEvent('pointerleave'), { clientX: 0, clientY: 0, pointerId: 1, pointerType: 'mouse', relatedTarget: to })); }, over = c.over as unknown as FakeElement;
  hand('pointermove', on(c, 30), 90, { mouse: true }); assert.equal(c.day, 30); goes(over, key); assert.equal(c.day, 30, 'on the key'); assert.ok(c.pointer?.aside);
  goes(root, over); assert.equal(c.day, 30, 'back on the plot'); hand('pointermove', on(c, 60), 90, { mouse: true }); assert.equal(c.day, 60); assert.ok(!c.pointer?.aside);
  goes(over, key); goes(root, other); assert.equal(c.pointer, null, 'away from the chart'); assert.equal(c.day, N - 1);
  hand('pointermove', on(c, 60), 90, { mouse: true }); goes(over, other); assert.equal(c.pointer, null); goes(root, null); assert.equal(c.day, N - 1);
}));

test('up and down in a strip a finger reads it row by row: neither the prices nor the days move, however far it goes', () => chart((c, hand) => {
  for (const auto of [true, false]) for (const way of [-1, 1]) {
    c.auto = auto; const x = on(c, 200), y = mid(c, 1), was = stands(c); hand('pointerdown', x, y); for (let k = 1; k <= 12; k++) hand('pointermove', x + k % 3, y + way * 9 * k);
    assert.equal(stands(c), was); assert.equal(c.pointer?.touch, true, 'the row under it is told of'); hand('pointerup', x, y + way * 108); assert.equal(stands(c), was);
  }
}));

test('along a strip it moves through the days, and what it strays up or down is not taken for the prices', () => chart((c, hand) => {
  c.auto = false; const x = on(c, 250), y = mid(c, 1), { t0, p0, p1 } = c.view; hand('pointerdown', x, y); for (let k = 1; k <= 10; k++) hand('pointermove', x + 9 * k, y - 7 * k); hand('pointerup', x + 90, y - 70);
  assert.ok(c.view.t0 < t0, 'the days moved'); assert.deepEqual([c.view.p0, c.view.p1], [p0, p1]);
  // A mouse that drags a strip does the same; on the prices themselves both hands move them as ever.
  const was = c.view.t0; hand('pointerdown', x, y, { mouse: true }); for (let k = 1; k <= 10; k++) hand('pointermove', x + 4 * k, y - 9 * k, { mouse: true }); hand('pointerup', x + 40, y - 90, { mouse: true }); assert.ok(c.view.t0 < was); assert.deepEqual([c.view.p0, c.view.p1], [p0, p1]);
  hand('pointerdown', x, 200); for (let k = 1; k <= 10; k++) hand('pointermove', x, 200 + 8 * k); hand('pointerup', x, 280); assert.ok(c.view.p1 > p1);
}));

test('right of today a finger leads the guest’s place about, kept inside the strip and right of today however far it strays', () => chart((c, hand, told, takes) => {
  takes.all = true; const x = on(c, N + 80), y = mid(c, 0), was = stands(c), top = c.stripTop(0), foot = top + c.stripTall(0); hand('pointerdown', x, y); assert.deepEqual(told.splice(0), ['grab'], 'nothing is put yet: a second finger may come');
  hand('pointermove', x + 12, y - 6); assert.deepEqual(told.splice(0), [`pull ${Math.round(x + 12)},${Math.round(y - 6)}`]);
  // Far up into the prices and back to a day that is over: the height stays in the strip, the day the first to come.
  hand('pointermove', on(c, 40), 60); const [px, py] = told.splice(0)[0]!.slice(5).split(',').map(Number) as [number, number]; assert.ok(py >= top && py <= foot, `${py}`); assert.equal(px, Math.round(on(c, N)));
  hand('pointermove', W + 40, H); const [qx, qy] = told.splice(0)[0]!.slice(5).split(',').map(Number) as [number, number]; assert.ok(qx < c.plotW && qy <= foot, `${qx},${qy}`);
  hand('pointerup', x, y); assert.deepEqual(told, ['drop'], 'let go where it was led, not pressed anew'); assert.equal(stands(c), was);
}));

test('resting there shows it at once, a tap is a tap, and a second finger takes both for the zoom', t => { const { awake } = pageClock(t); return chart((c, hand, told, takes) => {
  takes.all = true; const x = on(c, N + 80), y = mid(c, 0); hand('pointerdown', x, y); awake(HELD - 1); assert.deepEqual(told, ['grab']); awake(1); assert.deepEqual(told.splice(0), ['grab', `pull ${Math.round(x)},${Math.round(y)}`]); hand('pointerup', x, y); assert.deepEqual(told.splice(0), ['drop']);
  hand('pointerdown', x, y); hand('pointerup', x, y); assert.deepEqual(told.splice(0), ['grab', 'drop', `click ${Math.round(x)},${Math.round(y)}`]);
  hand('pointerdown', x, y); hand('pointerdown', x - 90, y, { id: 2 }); assert.ok(told.includes('drop')); told.length = 0; const span = c.view.t1 - c.view.t0; hand('pointermove', x - 150, y, { id: 2 }); assert.ok(c.view.t1 - c.view.t0 < span, 'zoomed in'); assert.ok(!told.some(w => w.startsWith('pull')));
  hand('pointerup', x - 150, y, { id: 2 }); hand('pointerup', x, y);
}); });

test('a page at work hears late of what a finger did: a tap is a tap, and a quick swipe still moves the days', t => { const { awake, busy } = pageClock(t); return chart((c, hand, told, takes) => {
  const work = (): void => { busy(300); awake(80); };
  // Down for 90 ms, whenever the page is told of it.
  takes.all = true; const ahead = on(c, N + 80), y = mid(c, 0), there = `${Math.round(ahead)},${Math.round(y)}`; hand('pointerdown', ahead, y, { at: 1000 }); work(); hand('pointerup', ahead, y, { at: 1090 }); assert.deepEqual(told, ['grab', 'drop', `click ${there}`]);
  // Told of later still, when it has been taken to rest there: what that showed goes again, and then it is a tap. A guest that cannot say what it was before keeps it: a tap on top would put it away.
  const late = (): string[] => { told.length = 0; hand('pointerdown', ahead, y, { at: 2000 }); awake(HELD); hand('pointerup', ahead, y, { at: 2090 }); return told; }; assert.deepEqual(late(), ['grab', `pull ${there}`, 'drop']);
  c.guest = { ...c.guest!, keeps: () => { told.push('as it was'); return () => { told.push('put back'); }; } }; assert.deepEqual(late(), ['grab', 'as it was', `pull ${there}`, 'put back', 'drop', `click ${there}`]);
  // One that rested there while the page was at work, told of as it lifts.
  told.length = 0; hand('pointerdown', ahead, y, { at: 3000 }); hand('pointerup', ahead, y, { at: 3240 }); assert.deepEqual(told, ['grab', 'as it was', `pull ${there}`, 'drop']);
  const x = on(c, 250), from = c.view.t0, span = c.view.t1 - from; hand('pointerdown', x, 200); work(); for (const far of [30, 60, 90]) hand('pointermove', x + far, 200); assert.ok(from - c.view.t0 > span * 0.1, 'the days went along with it');
  awake(80); hand('pointerup', x + 90, 200); // Let go at rest: nothing glides on.
}); });

test('over the days a finger that lay there reads and one that tapped presses, by its own times, whatever the page took it for', t => { const { awake } = pageClock(t); return chart((c, hand) => {
  const heard: string[] = []; c.guest = { ...c.guest!, click: () => { heard.push('press'); return true; } }; const x = on(c, 200), dim = { mouse: false }; let at = 1000;
  const down = (): void => { at += 1000; hand('pointerdown', x, 200, { ...dim, at }); }, up = (after: number, far = 0): string => { hand('pointerup', x + far, 200, { ...dim, at: at + after }); return heard.splice(0).join(' ') || 'read'; };
  down(); assert.equal(up(239), 'press'); down(); assert.equal(up(240), 'read', 'missed by the page'); assert.ok(c.pointer, 'and told of after the finger is gone');
  down(); awake(HELD); assert.equal(up(90), 'press', 'taken to rest there'); down(); awake(HELD); assert.equal(up(700), 'read');
  // One that went on before it had lain there long enough moves the days, one that did so after reads them.
  for (const [after, moves] of [[120, true], [900, false]] as const) { const was = c.view.t0; down(); awake(HELD); for (const far of [30, 60, 90]) hand('pointermove', x + far, 200, { at: at + after + far }); hand('pointerup', x + 90, 200, { at: at + after + 400 }); assert.equal(c.view.t0 < was, moves, String(after)); }
  // The same, told of only when it has gone on: the first of the moves made one that went anywhere says it; a browser that does not tell them apart has it move the days.
  for (const [first, moves] of [[120, true], [400, false], [null, true]] as const) {
    const was = c.view.t0; down(); hand('pointermove', x + 60, 200, { at: at + 700, ...(first === null ? {} : { way: [{ x: x + 3, at: at + 60 }, { x: x + 30, at: at + first }, { x: x + 60, at: at + 700 }] }) });
    hand('pointermove', x + 90, 200, { at: at + 720 }); hand('pointerup', x + 90, 200, { at: at + 1100 }); assert.equal(c.view.t0 < was, moves, `went on after ${first}`);
  }
}); });

test('with a tool in hand a tap puts the point under the finger, also one the page took for a rest that aims, and one it missed as that', t => { const { awake, busy } = pageClock(t); return chart((c, hand) => {
  const did: string[] = [], to = (x: number, y: number): string => `${Math.round(x)},${Math.round(y)}`; let glass = false, armed = true;
  c.tools = { down: () => false, move: () => true, up: () => false, click: (x, y) => { did.push(to(x, y)); return true; }, cancel() { /* none */ }, leave: () => { did.push('left'); }, cursor: () => armed ? 'crosshair' : '', aim: on => { glass = on; } };
  const x = on(c, 200), tap = (at: number, after: number, waits: boolean): string[] => { did.length = 0; hand('pointerdown', x, 200, { at }); if (waits) { awake(HELD); assert.equal(glass, true, 'it aims'); } hand('pointerup', x, 200, { at: at + after }); assert.equal(glass, false); return did; };
  assert.deepEqual(tap(1000, 90, false), [to(x, 200)]); assert.deepEqual(tap(2000, 90, true), ['left', to(x, 200)]); assert.deepEqual(tap(3000, 700, false), [to(x, 200)]);
  const [aimed, left] = tap(4000, 700, true); assert.equal(left, 'left'); assert.ok(Number(aimed!.split(',')[1]) < 180, `where the glass showed it, over the finger: ${aimed}`);
  // A mouse button let go over the chart that went down elsewhere is none of the chart's: the finger aims on.
  did.length = 0; hand('pointerdown', x, 200); awake(HELD); assert.equal(glass, true); hand('pointerup', x + 90, 120, { id: 9, mouse: true }); assert.equal(glass, true); hand('pointerup', x, 200); assert.equal(glass, false); assert.equal(did.length, 2, 'the point, and the tool is left');
  // The tool put away while a finger lies there: it reads the day, as without one, whether the page saw it rest or hears of it as it lifts.
  for (const seen of [true, false]) { did.length = 0; armed = true; hand('pointerdown', x, 200); armed = false; if (seen) awake(HELD); else busy(700); hand('pointerup', x, 200); assert.equal(glass, false); assert.deepEqual(did, []); assert.ok(c.pointer, 'told of after the finger is gone'); hand('pointerdown', x, 200); hand('pointerup', x, 200); }
  // And once the glass is up: as the finger goes on, or as it lifts.
  for (const goes of [true, false]) { armed = true; hand('pointerdown', x, 200); awake(HELD); assert.equal(glass, true); armed = false; did.length = 0; if (goes) { hand('pointermove', x + 20, 200); assert.equal(glass, false); } hand('pointerup', x + (goes ? 20 : 0), 200); assert.equal(glass, false); assert.deepEqual(did, []); assert.ok(c.pointer, 'the day is told of'); hand('pointerdown', x, 200); hand('pointerup', x, 200); }
}); });

test('a finger taken away without a lift, or lifted elsewhere with no move told of, presses nothing and is not counted with the next', t => { const { awake } = pageClock(t); return chart((c, hand) => {
  const heard: string[] = []; c.guest = { ...c.guest!, click: () => { heard.push('press'); return true; } }; const x = on(c, 200), span = c.view.t1 - c.view.t0;
  hand('pointerdown', x, 200, { id: 1 }); hand('lostpointercapture', x, 200, { id: 1 }); assert.deepEqual(heard, []); hand('pointerdown', x + 60, 200, { id: 2 }); hand('pointermove', x + 120, 200, { id: 2 }); assert.ok(Math.abs(c.view.t1 - c.view.t0 - span) < 1, 'no pinch'); hand('pointerup', x + 120, 200, { id: 2 });
  awake(1000); hand('pointerdown', x, 200, { id: 3 }); hand('pointerup', x + 90, 200, { id: 3 }); assert.deepEqual(heard, []); hand('pointerdown', x, 200, { id: 4 }); hand('pointerup', x, 200, { id: 4 }); hand('lostpointercapture', x, 200, { id: 4 }); assert.deepEqual(heard, ['press']);
}); });

test('with the view left nothing is waited for any more, and no finger is held', t => { const { awake } = pageClock(t); return chart((c, hand, told, takes) => {
  const x = on(c, 200), ahead = on(c, N + 80), y = mid(c, 0); takes.all = true;
  hand('pointerdown', x, 200); c.leave(); assert.equal(c.pointer, null); awake(1000); assert.equal(c.pointer, null); hand('pointerdown', ahead, y); c.leave(); awake(1000); assert.deepEqual(told, ['grab', 'drop'], 'what lay under it is not asked for');
  // The lifts were told to nobody. The next finger is the first again: it moves the days, and does not stretch them.
  const from = c.view.t0, span = c.view.t1 - from; hand('pointerdown', x, 200, { id: 5 }); for (const far of [30, 60, 90]) hand('pointermove', x + far, 200, { id: 5 }); assert.ok(c.view.t0 < from); assert.ok(Math.abs(c.view.t1 - c.view.t0 - span) < 1); awake(80); hand('pointerup', x + 90, 200, { id: 5 });
  // Which is what leaving it does (page.ts).
  assert.match(fs.readFileSync('src/app/macro/page.ts', 'utf8'), /\n  hide\(\): void \{[^\n]* this\.chart\.leave\(\);/);
}); });

test('the edge between two strips is a finger’s from a little beside it over the days there are, and right on it over those to come', () => chart((c, hand, _told, takes) => {
  takes.all = true; const pulled: string[] = []; c.onTall = (id, share) => { pulled.push(`${id} ${share === null ? 'none' : 'to'}`); }; const edge = c.stripTop(1);
  const pull = (x: number, off: number): boolean => { pulled.length = 0; hand('pointerdown', x, edge + off); for (let k = 1; k <= 5; k++) hand('pointermove', x, edge + off - 8 * k); hand('pointerup', x, edge + off - 40); return pulled.length > 0; };
  assert.deepEqual([pull(on(c, 200), 9), pull(on(c, N + 80), 9), pull(on(c, N + 80), 2)], [true, false, true]);
}));

test('what a finger was told of stays while it touches the chart, and goes when it touches anything else', () => chart((c, hand, told, _takes, touched) => {
  c.guest = { ...c.guest!, click: () => false }; const x = on(c, 200), tap = (): void => { hand('pointerdown', x, 200); hand('pointerup', x, 200); }; tap(); assert.ok(c.pointer, 'told of after the finger is gone'); touched(c.over); assert.ok(c.pointer); assert.deepEqual(told, []); touched(document.body); assert.equal(c.pointer, null); assert.deepEqual(told, ['untap'], 'and what its guest told of');
}));

test('where a finger was held the guest hears of with the next tap: it has been told of that place', t => { const { awake } = pageClock(t); return chart((c, hand) => {
  const heard: string[] = []; c.guest = { ...c.guest!, click: (_x, _y, _touch, before) => { heard.push(before ? `${Math.round(before.x)},${Math.round(before.y)}` : '-'); return true; } }; const x = on(c, 200), tap = (dx = 0): void => { hand('pointerdown', x + dx, 200); hand('pointerup', x + dx, 200); };
  tap(); tap(); assert.deepEqual(heard.splice(0), ['-', '-'], 'what a tap told of is the guest’s own to know'); hand('pointerdown', x, 200); awake(HELD); hand('pointerup', x, 200); assert.deepEqual(heard, [], 'held is not tapped'); tap(5); tap(5); assert.deepEqual(heard, [`${Math.round(x)},200`, '-']);
}); });

test('the guest hears whether the pointer moves the chart: nothing is told of what goes along with it, and a finger held still reads', t => { const { awake } = pageClock(t); return chart((c, hand) => {
  const heard: string[] = [], last = (): string => { heard.length = 0; c.invalidateOver(); awake(40); return heard.at(-1) ?? ''; }; c.guest = { ...c.guest!, click: () => false, heed: (q, moving) => { heard.push(`${q ? 'on' : 'off'}${moving ? ' moving' : ''}`); } }; const x = on(c, 300);
  for (const mouse of [true, false]) {
    if (mouse) hand('pointermove', x, 200, { mouse }); hand('pointerdown', x, 200, { mouse }); assert.equal(last(), 'on'); for (let k = 1; k <= 4; k++) hand('pointermove', x + 9 * k, 200, { mouse }); assert.equal(last(), 'on moving'); hand('pointerup', x + 36, 200, { mouse }); if (!mouse) hand('pointerleave', x + 36, 200); assert.equal(last(), mouse ? 'on' : 'off');
  }
  hand('pointerdown', x, 200); awake(HELD); hand('pointermove', x + 30, 200); assert.equal(last(), 'on', 'led along the days, which stand still'); hand('pointerup', x + 30, 200);
}); });

test('a line that has something of the guest’s on it is not taken hold of there', () => chart((c, hand) => {
  const pulled: string[] = []; c.onPull = id => { pulled.push(id); }; c.lines = [{ id: 'avg', name: 'Average', color: '#888', width: 1.5, data: flat(101), by: 1, home: 1 } as unknown as MacroChart['lines'][number]]; const x = on(c, 200), y = c.view.yOf(101, c.plotH);
  const drag = (): number => { pulled.length = 0; hand('pointermove', x, y, { mouse: true }); hand('pointerdown', x, y, { mouse: true }); for (let k = 1; k <= 6; k++) hand('pointermove', x, y - 6 * k, { mouse: true }); hand('pointerup', x, y - 36, { mouse: true }); return pulled.length; }; assert.ok(drag() > 0); c.auto = true; c.view.p0 = 40; c.view.p1 = 250; c.guest = { ...c.guest!, owns: () => true }; assert.equal(drag(), 0);
}));

test('beside a strip the price axis has nothing to stretch: a finger there moves nothing', () => chart((c, hand) => {
  const was = stands(c), x = W - 14, y = mid(c, 1); hand('pointerdown', x, y); for (let k = 1; k <= 8; k++) hand('pointermove', x, y + 8 * k); hand('pointerup', x, y + 64); assert.equal(stands(c), was);
  hand('pointerdown', x, 200); for (let k = 1; k <= 8; k++) hand('pointermove', x, 200 + 8 * k); hand('pointerup', x, 264); assert.notEqual(stands(c), was, 'beside the prices it stretches them');
}));

test('a press on a strip’s own reading asks of the days that were as low, one beside it of the level pressed, and one beyond it of nothing', () => chart(c => {
  c.strips = [{ ...strip('ratio'), data: Float64Array.from({ length: N }, (_, i) => i < 200 ? 3 : 3 - (i - 200) / 100) }]; const day = 350, own = 1.5, x = on(c, day), top = c.stripTop(0), asked = Array.from({ length: Math.floor(c.stripTall(0)) }, (_, i) => c.asks(x, top + i, false)?.at ?? null), got = asked.filter(v => v !== null);
  const near = got.filter(v => Math.abs(v - own) < 1e-6); assert.ok(near.length >= 9 && near.every(v => v > own), `${near.length}`); assert.ok(got.length > near.length + 10); assert.ok(got.every(v => v > own)); assert.equal(asked.at(-3), null); assert.equal(c.pointer, null, 'the pointer is where it was');
}));

/** A turn of the wheel, and a while for the chart to come after it. */
const wheel = (c: MacroChart, x: number, y: number, { shiftKey = false, ...more }: { shiftKey?: boolean; deltaX?: number; deltaY?: number } = {}): void => { const e = new FakeEvent('wheel', { shiftKey }); Object.assign(e, { clientX: x, clientY: y, deltaX: 0, deltaY: -100, deltaMode: 0, ...more }); (c.over as unknown as FakeElement).dispatchEvent(e); };
const rest = (ms = 420): Promise<void> => new Promise(done => { setTimeout(done, ms); });
/** Until the chart has come to rest, however busy the computer is. */
const still = async (c: MacroChart): Promise<void> => { await rest(60); for (let i = 0; i < 150 && c.moving; i++) await rest(20); };
const spans = (c: MacroChart): { days: number; prices: number } => ({ days: (c.view.t1 - c.view.t0) / DAY, prices: Math.log(c.view.p1 / c.view.p0) }), close = (a: number, b: number, e = 1e-6): void => assert.ok(Math.abs(a / b - 1) < e, `${a} is not ${b}`);

test('the wheel over the plot zooms days and prices together, by the same factor, about the place pointed at, and the chart glides after it', () => chart(async c => {
  c.invalidate(); await rest(60); const was = spans(c), x = on(c, 200), y = c.view.yOf(101, c.plotH), day = c.view.tOf(x, c.plotW); assert.equal(c.auto, true);
  wheel(c, x, y); assert.deepEqual(spans(c), was, 'not at once'); await rest(40); const some = spans(c); assert.ok(some.days < was.days && some.days >= was.days * Math.exp(-0.16) - 1e-6); close(some.days / was.days, some.prices / was.prices); assert.equal(c.auto, false);
  // On its way the window of prices moves a little to keep a candle in sight that is about to leave, by a pixel or two as the frames come: so the price pointed at is as good as still.
  await still(c); close(spans(c).days, was.days * Math.exp(-0.16)); close(spans(c).prices, was.prices * Math.exp(-0.16)); assert.ok(!c.moving); close(c.view.tOf(x, c.plotW), day, 1e-9); assert.ok(Math.abs(c.view.yOf(101, c.plotH) - y) < 4, `${c.view.yOf(101, c.plotH)} is not ${y}`);
  // Turned on before it is there: all of it is done. Back out, the candles have what they ask for and lead the prices again.
  wheel(c, x, y); await rest(30); wheel(c, x, y); await still(c); close(spans(c).days, was.days * Math.exp(-0.48)); close(spans(c).prices, was.prices * Math.exp(-0.48)); wheel(c, x, y, { deltaY: 150 }); wheel(c, x, y, { deltaY: 150 }); await still(c); await rest(300); await still(c); close(spans(c).days, was.days); close(spans(c).prices, was.prices); assert.equal(c.auto, true);
}));
test('turned out over the plot the chart ends at the whole history, wherever the pointer is, or at what it already showed beyond it; the days alone go on', () => chart(async c => {
  c.invalidate(); await rest(60); const { whole } = c, price = c.view.yOf(101, c.plotH); c.view.t0 = whole.t0; c.view.t1 = whole.t1; for (let k = 0; k < 3; k++) wheel(c, on(c, 380), price); await still(c); assert.ok(c.view.t0 > whole.t0 + 50 * DAY);
  // Out again with the pointer at the other end: the window comes to rest on the whole of it, and stays there.
  for (let k = 0; k < 6; k++) wheel(c, 20, price, { deltaY: 100 }); await still(c); await still(c); close(c.view.t0, whole.t0); close(c.view.t1, whole.t1); assert.equal(c.auto, true); const was = spans(c); for (let k = 0; k < 4; k++) wheel(c, on(c, 100), price, { deltaY: 100 }); await still(c); close(spans(c).days, was.days); close(spans(c).prices, was.prices);
  c.view.t1 = FROM + 900 * DAY; wheel(c, on(c, 100), price); await still(c); for (let k = 0; k < 5; k++) wheel(c, on(c, 30), price, { deltaY: 100 }); await still(c); close(c.view.t0, whole.t0); close(c.view.t1, FROM + 900 * DAY);
  const some = spans(c); wheel(c, on(c, 100), price, { deltaY: 100, shiftKey: true }); await still(c); close(spans(c).days, some.days * Math.exp(0.16));
}));
test('with Shift, over a strip and over the days at the foot the wheel zooms the days alone, and over the price scale the prices alone', () => chart(async c => {
  c.invalidate(); await rest(60); c.auto = false; const x = on(c, 200); let was = spans(c);
  // Some browsers turn the wheel sideways with Shift.
  for (const [at, more] of [[c.plotH / 2, { shiftKey: true }], [c.plotH / 2, { shiftKey: true, deltaX: -100, deltaY: 0 }], [mid(c, 1), {}], [H - 4, {}]] as const) { wheel(c, x, at, more); await still(c); const now = spans(c); close(now.days, was.days * Math.exp(-0.16)); close(now.prices, was.prices); was = now; }
  const scale = c.plotW + 20; assert.equal(c.regionAt(scale, 100), 'axis'); wheel(c, scale, 100); await still(c); close(spans(c).days, was.days); close(spans(c).prices, was.prices * Math.exp(-0.16)); was = spans(c); const t0 = c.view.t0; wheel(c, x, 100, { deltaX: 60, deltaY: 0 }); assert.ok(c.view.t0 > t0); assert.deepEqual(spans(c).prices, was.prices); close(spans(c).days, was.days);
}));
test('without motion the wheel does it at once; and prices a hand had moved go back to the candles’ window as gently as the days go where they are sent', () => chart(async c => {
  c.invalidate(); await rest(60); const g = globalThis as Record<string, unknown>, fit = { p0: c.view.p0, p1: c.view.p1 }, was = spans(c), had = g.matchMedia; g.matchMedia = () => ({ matches: true }); wheel(c, on(c, 200), c.view.yOf(101, c.plotH)); g.matchMedia = had; close(spans(c).days, was.days * Math.exp(-0.16)); close(spans(c).prices, was.prices * Math.exp(-0.16)); assert.ok(!c.moving);
  c.view.p0 = 10; c.view.p1 = 1000; c.go(FROM, FROM + 600 * DAY, 240); assert.equal(c.auto, true); await rest(70); assert.ok(c.view.p0 > 10 && c.view.p0 < fit.p0 * 1.000001 && c.view.p1 < 1000 && c.view.p1 > fit.p1 / 1.000001, `${c.view.p0} to ${c.view.p1}`); await still(c); await rest(200); close(c.view.p0, fit.p0); close(c.view.p1, fit.p1);
}));
test('a place led to the right end takes the chart along until its last day is in sight, and no further; back from the end it stands still', () => chart(async (c, hand, told, takes) => {
  const wait = (ms: number): Promise<void> => new Promise(done => { setTimeout(done, ms); }), last = FROM + (N + 380) * DAY, v = c.view, y = mid(c, 1), seen = (): boolean => v.xOf(last + DAY / 2, c.plotW) <= c.plotW; let leads = false;
  c.guest = { ...c.guest!, get last() { return leads ? last : null; }, grab: () => { leads = true; return true; }, pull: () => { told.push('pull'); }, drop: () => { leads = false; } } as ChartGuest; v.t0 = FROM + 300 * DAY; v.t1 = FROM + 700 * DAY; const at = v.t0, span = v.t1 - v.t0;
  // On its way, before the end, nothing moves; nor for a hand that rests where it came down.
  hand('pointerdown', c.plotW - 60, y); hand('pointermove', c.plotW - 40, y); await wait(40); assert.equal(v.t0, at); hand('pointermove', c.plotW + 20, y); await wait(120); const one = v.t0; assert.ok(one > at, 'it goes along'); close(v.t1 - v.t0, span); assert.ok(told.filter(q => q === 'pull').length > 4, 'and the place with it');
  hand('pointermove', c.plotW - 50, y); await wait(30); const rests = v.t0; await wait(60); assert.equal(v.t0, rests, 'back from the end it rests');
  hand('pointermove', c.plotW + 40, y); await wait(60); for (let k = 0; k < 120 && c.moving; k++) await wait(60); assert.ok(seen(), 'as far as that day'); const there = [v.t0, v.t1]; await wait(80); assert.deepEqual([v.t0, v.t1], there, 'and no further'); assert.ok(FROM + N * DAY - v.t0 > 0.1 * (v.t1 - v.t0) && v.t1 - v.t0 > span, 'some of the past stays: it took in more days for that'); hand('pointerup', c.plotW + 40, y); assert.equal(leads, false);
}));
