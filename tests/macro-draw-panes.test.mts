/** Drawing in the strips under the Macro view's price (macro/chart.ts `paneOf`, macro/draw.ts): where a hand's points land, what is refused there, and what becomes of a drawing when its strip goes. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeElement, FakeEvent, FakePage } from './fake-dom.mts';
import { startDevice } from '../src/app/device.ts';
import type { Projection } from '../src/app/draw/geometry.ts';
import { loadKit } from '../src/app/draw/kit/hook.ts';
import { entryOf } from '../src/app/draw/kit/all.ts';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import { MacroChart, type ChartHost, type ChartStrip } from '../src/app/macro/chart.ts';
import type { MacroPage } from '../src/app/macro/page.ts';
import { MacroStore } from '../src/app/macro/state.ts';
import { turnsOf } from '../src/app/macro/turns.ts';
import { PALETTES } from '../src/app/theme.ts';

const { MacroDraw } = await import('../src/app/macro/draw.ts'), { closeMenus } = await import('../src/app/menu.ts');
const N = 400, FROM = Date.UTC(2020, 0, 1), W = 900, H = 800, flat = (v: number): Float64Array => new Float64Array(N).fill(v), made = (f: (i: number) => number): Float64Array => Float64Array.from({ length: N }, (_, i) => f(i));
const days: Days = { from: FROM, n: N, o: flat(100), h: made(i => 104 + 30 * Math.sin(i / 30)), l: flat(60), c: flat(101), v: flat(1) };
/** Three strips: a reading of steps from 0 to 100 that peaks on day 200, one that goes through zero, and one that counts in growth. */
const RSI: ChartStrip = { id: 'rsim', name: 'Monthly RSI', color: '#888', data: made(i => i < 20 ? NaN : 90 - Math.abs(i - 200) / 4), log: false, place: flat(0.5), marks: [30, 70], since: 0, say: v => `r${v.toFixed(1)}` };
const NUPL: ChartStrip = { ...RSI, id: 'mvrvz', name: 'Z', data: made(i => 3 * Math.sin(i / 40)), marks: [0], say: v => `z${v.toFixed(2)}` }, MULT: ChartStrip = { ...RSI, id: 'mvrv', name: 'MVRV', data: made(i => Math.exp(Math.sin(i / 50))), log: true, marks: [1], say: v => `×${v.toFixed(2)}` };

interface Stand { chart: MacroChart; drawing: InstanceType<typeof MacroDraw>; settings: MacroStore; said: () => string; texts: string[]; /** Each stroke's two ends on the chart. */ lines: number[][]; strips: (all: ChartStrip[]) => void; asked: string[]; hand: (type: string, x: number, y: number, touch?: boolean) => void; press: (x: number, y: number, touch?: boolean) => void; frame: () => Promise<void> }
async function stand(run: (s: Stand) => void | Promise<void>): Promise<void> {
  const pg = new FakePage(), done = pg.install(), proto = FakeElement.prototype as unknown as Record<string, unknown>, g = globalThis as Record<string, unknown>, had = new Map(['ResizeObserver', 'Path2D', 'cancelAnimationFrame', 'requestAnimationFrame', 'innerWidth', 'innerHeight', 'screen', 'getComputedStyle'].map(k => [k, g[k]])), win = g.window as Record<string, unknown>, changes: (() => void)[] = [], texts: string[] = [], lines: number[][] = []; let at = [0, 0], pen = [0, 0], stack: number[][] = [];
  const does: Record<string, unknown> = { measureText: (s: string) => ({ width: s.length * 6 }), createImageData: (w: number, h: number) => ({ data: new Uint8ClampedArray(w * h * 4) }), getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }), createLinearGradient: () => ({ addColorStop() { /* one ink will do */ } }), save: () => { stack.push([...at]); }, restore: () => { at = stack.pop() ?? [0, 0]; }, translate: (x: number, y: number) => { at = [at[0]! + x, at[1]! + y]; }, setTransform: () => { at = [0, 0]; stack = []; }, fillText: (s: string, x: number, y: number) => { texts.push(`${s} @${Math.round(x + at[0]!)},${Math.round(y + at[1]!)}`); }, moveTo: (x: number, y: number) => { pen = [x + at[0]!, y + at[1]!]; }, lineTo: (x: number, y: number) => { const to = [x + at[0]!, y + at[1]!]; lines.push([...pen, ...to]); pen = to; } };
  proto.getContext = () => new Proxy({}, { get: (_, k) => does[k as string] ?? (() => undefined), set: () => true });
  g.requestAnimationFrame = (f: (t: number) => void) => setTimeout(() => { f(performance.now()); }, 4); g.cancelAnimationFrame = (id: number) => { clearTimeout(id); }; g.Path2D = class { moveTo(): void { /* - */ } lineTo(): void { /* - */ } rect(): void { /* - */ } arc(): void { /* - */ } closePath(): void { /* - */ } addPath(): void { /* - */ } }; g.ResizeObserver = class { constructor(f: () => void) { changes.push(f); } observe(): void { /* told by hand */ } };
  Object.assign(g, { innerWidth: 1600, innerHeight: 900, screen: {}, getComputedStyle: () => ({ getPropertyValue: () => '', borderLeftWidth: '1', borderRightWidth: '1' }) }); win.addEventListener = win.removeEventListener = () => { /* none come */ }; startDevice(); const settings = new MacroStore(null as unknown as Storage), asked: string[] = []; let drawing: InstanceType<typeof MacroDraw> | null = null;
  try {
    const chart = new MacroChart({ palette: () => PALETTES.nightfall, title: () => 'BTC', candles: () => ({ kind: 'filled', ink: () => ({ body: '#fff', edge: '#fff', wick: '#fff' }) }), paintDrawings: (ctx: CanvasRenderingContext2D, pr: Projection, pane?: string) => drawing?.paint(ctx, pr, pane) ?? [], paintEditing: (ctx: CanvasRenderingContext2D, pr: Projection) => { drawing?.paintOver(ctx, pr); } } as unknown as ChartHost), box = { left: 0, top: 0, right: W, bottom: H, width: W, height: H };
    for (const e of [chart.root, chart.over]) (e as unknown as { getBoundingClientRect(): object }).getBoundingClientRect = () => box; Object.assign(chart.over, { setPointerCapture() { /* none to hold */ } });
    const strips = (all: ChartStrip[]): void => { chart.strips = all; drawing?.refresh(); };
    const page = { chart, coin: 'BTC', days, allDays: days, cost: null, asOf: null, palette: PALETTES.nightfall, folded: false, replaying: false, settings, turnsFrom: (least: number) => turnsOf(days, least), measure() { /* - */ }, canUnmove: () => false, unmove: () => false, bar: { sync() { /* - */ } }, compass: { set: () => { asked.push('compass'); } }, movedLine: () => null, setOn: (id: string) => { asked.push(id); }, span: () => { asked.push('all'); }, reset() { /* - */ }, goBackTo() { /* - */ }, sendHome() { /* - */ } };
    drawing = new MacroDraw(page as unknown as MacroPage); await loadKit(); settings.set({ draw: { ...settings.state.draw, magnet: 'off' } }); settings.subscribe(() => drawing!.settingsChanged());
    chart.days = days; strips([RSI, NUPL, MULT]); for (const f of changes) f(); chart.view.t0 = FROM; chart.view.t1 = FROM + 500 * DAY; chart.view.p0 = 40; chart.view.p1 = 250; chart.auto = true;
    const hand = (type: string, x: number, y: number, touch = false): void => { const e = new FakeEvent(type); Object.assign(e, { clientX: x, clientY: y, pointerId: 1, pointerType: touch ? 'touch' : 'mouse', button: 0, buttons: type === 'pointerup' ? 0 : 1, altKey: false }); (chart.over as unknown as FakeElement).dispatchEvent(e); };
    const say = drawing.root.querySelector('.mc-say') as unknown as FakeElement;
    await run({ chart, drawing, settings, said: () => say.hidden ? '' : say.textContent.replace(/\s/g, ' '), texts, lines, strips, asked, hand, press: (x, y, touch) => { hand('pointermove', x, y, touch); hand('pointerdown', x, y, touch); hand('pointerup', x, y, touch); }, frame: () => new Promise(ok => { setTimeout(ok, 30); }) });
    closeMenus(); chart.done();
  } finally {
    // What the card and the count of hits still had to do a moment later is done before the page goes.
    await new Promise(ok => { setTimeout(ok, 220); }); for (const [k, v] of had) if (v === undefined) delete g[k]; else g[k] = v; delete proto.getContext; done();
  }
}
const x = (c: MacroChart, day: number): number => c.view.xOf(FROM + (day + 0.5) * DAY, c.plotW), near = (a: number, b: number, e = 0.6): void => { assert.ok(Math.abs(a - b) <= e, `${a} is not ${b}`); };

test('a strip is a place to draw in: its days and readings both ways, past its own ends, in steps or in growth', () => stand(({ chart }) => {
  for (const s of [RSI, NUPL, MULT]) {
    const at = chart.paneOf(s.id)!, i = chart.strips.indexOf(s); assert.equal(at.top, chart.stripTop(i)); assert.equal(at.h, chart.stripTall(i)); assert.equal(at.pr.plain ?? false, !s.log); assert.equal(chart.paneAt(at.top + at.h / 2)?.id, s.id);
    for (const y of [-20, 15, at.h / 2, at.h + 30]) near(at.pr.y(at.pr.p(y)), y, 1e-6); near(at.pr.t(at.pr.x(FROM + 70 * DAY)), FROM + 70 * DAY, 1);
  }
  assert.equal(chart.paneOf('rsim'), chart.paneOf('rsim'), 'the same one while nothing changed'); const was = chart.paneOf('rsim'); chart.view.t1 += 30 * DAY; assert.notEqual(chart.paneOf('rsim'), was);
  assert.equal(chart.paneOf('none'), null); assert.equal(chart.paneAt(20), null, 'over the price there is none'); chart.flat = 1; assert.equal(chart.paneOf('rsim'), null, 'nor on a chart that is not in dollars'); chart.flat = 0;
}));

test('a line drawn in a strip stands at its days and readings there, is painted there and nowhere else, and one over the price is as ever', () => stand(async s => {
  const { chart, drawing } = s, at = chart.paneOf('rsim')!, { draw } = drawing; drawing.take(entryOf('trend')!); s.press(x(chart, 60), at.top + 60); assert.equal(draw.draft?.points.length, 1);
  // While it is being placed the pointer may stray over the price: the point stays in the strip, at its edge.
  s.hand('pointermove', x(chart, 200), 120); assert.equal(draw.pane, 'rsim'); near(draw.cursor!.y, 0); s.press(x(chart, 300), at.top + 25);
  const [d] = draw.list(); assert.equal(d!.pane, 'rsim'); assert.equal(d!.ruler, undefined); near(d!.points[0]!.p, at.pr.p(60), 1e-6); near(d!.points[1]!.p, at.pr.p(25), 1e-6); near(d!.points[0]!.t, FROM + 60.5 * DAY, 1);
  const through = (px: number, py: number): number => s.lines.filter(([a, b, c, e]) => c! - a! > 200 && Math.abs(b! + (e! - b!) * (px - a!) / (c! - a!) - py) < 0.6).length, seen = async (): Promise<[number, number]> => { s.lines.length = 0; chart.invalidate(); await s.frame(); return [through(x(chart, 60), at.top + 60), through(x(chart, 300), at.top + 25)]; };
  const [a, b] = await seen(); assert.ok(a > 0 && b > 0, `it runs through both its points on the chart: ${a}, ${b}`); draw.update(d!.id, { hidden: true }); const [e, f] = await seen(); assert.ok(e < a && f < b, 'and it is that line, not another');
  // Growth in a strip that counts in it.
  drawing.take(entryOf('trend')!); const m = chart.paneOf('mvrv')!; s.press(x(chart, 60), m.top + 40); s.press(x(chart, 200), m.top + 30); assert.equal(draw.list()[1]!.pane, 'mvrv'); assert.equal(draw.list()[1]!.ruler, 'growth');
  drawing.take(entryOf('trend')!); s.press(x(chart, 60), 200); s.press(x(chart, 200), 150); assert.equal(draw.list()[2]!.pane, undefined); near(draw.list()[2]!.points[0]!.p, chart.view.pOf(200, chart.plotH), 1e-6);
}));

test('the magnet in a strip holds the high of the strip’s own line, on its day and at its reading', () => stand(async s => {
  const { chart, drawing, settings } = s, at = chart.paneOf('rsim')!; settings.set({ draw: { ...settings.state.draw, magnet: 'strong' } }); drawing.take(entryOf('level')!); s.hand('pointermove', x(chart, 200) + 6, at.top + at.pr.y(90) + 7);
  s.texts.length = 0; chart.invalidateOver(); await s.frame(); assert.ok(s.texts.some(q => q.startsWith('High r90.0 @')), s.texts.join(' | ')); s.press(x(chart, 200) + 6, at.top + at.pr.y(90) + 7); const [d] = drawing.draw.list(); assert.equal(d!.pane, 'rsim'); assert.equal(d!.points[0]!.p, 90);
  s.texts.length = 0; chart.invalidate(); await s.frame(); assert.ok(s.texts.some(q => q.startsWith('r90.0 @')), 'its level is on the axis, in the strip’s words');
}));

test('a finger held down in a strip aims right under it, and stays in there; over the price its aim stands over the tip', () => stand(async s => {
  const { chart, drawing } = s, at = chart.paneOf('rsim')!, { draw } = drawing, say = drawing.root.querySelector('.mc-say')!; drawing.take(entryOf('level')!);
  // Until the finger is taken to lie still: a busy computer needs longer for it than a page's own 240 ms.
  const rest = async (): Promise<void> => { for (let i = 0; i < 800 && !say.classList.contains('aiming'); i++) await new Promise(ok => { setTimeout(ok, 25); }); };
  s.hand('pointerdown', x(chart, 200), at.top + 50, true); await rest(); assert.ok(say.classList.contains('aiming'), 'how to aim has been read'); assert.equal(draw.pane, 'rsim'); near(draw.cursor!.y, 50);
  s.hand('pointermove', x(chart, 204), at.top + 40, true); near(draw.cursor!.y, 40); s.hand('pointermove', x(chart, 204), at.top - 90, true); near(draw.cursor!.y, 1); s.hand('pointermove', x(chart, 204), at.top + 40, true); s.hand('pointerup', x(chart, 204), at.top + 40, true);
  const [level] = draw.list(); assert.equal(level!.pane, 'rsim'); near(level!.points[0]!.p, at.pr.p(40), 0.01); assert.ok(!say.classList.contains('aiming'));
  draw.selected = null; drawing.take(entryOf('level')!); s.hand('pointerdown', x(chart, 200), 300, true); await rest(); near(draw.cursor!.y, 244); s.hand('pointerup', x(chart, 200), 300, true); near(chart.view.yOf(draw.list()[1]!.points[0]!.p, chart.plotH), 244);
}));

test('a tool that reads candles says so over a strip and places nothing there; over the price it goes on', () => stand(s => {
  const { chart, drawing } = s, at = chart.paneOf('rsim')!, { draw } = drawing; drawing.take(entryOf('position')!); s.hand('pointermove', x(chart, 60), at.top + 40); assert.equal(chart.tools!.cursor(), 'not-allowed'); assert.match(s.said(), /This tool needs candles: use it on the price chart/);
  const placed = (): number => draw.draft?.points.length ?? 0; s.press(x(chart, 60), at.top + 40); assert.equal(placed(), 0); assert.equal(draw.tool, 'position'); s.hand('pointermove', x(chart, 60), 200); assert.equal(chart.tools!.cursor(), 'crosshair'); assert.doesNotMatch(s.said(), /needs candles/); s.press(x(chart, 60), 200); assert.equal(placed(), 1); assert.equal(draw.pane, '');
}));

test('a drawing in a strip is selected, dragged and undone there, and goes and comes with its strip', () => stand(s => {
  const { chart, drawing } = s, at = chart.paneOf('mvrvz')!, { draw } = drawing; drawing.take(entryOf('level')!); s.press(x(chart, 60), at.top + 40); const id = draw.list()[0]!.id, was = draw.list()[0]!.points[0]!.p;
  // The press that lets it go does nothing else; the next one asks what a press there always does.
  const asked: string[] = []; chart.onClick = (_x, _y, region) => { asked.push(region); }; s.press(x(chart, 100), at.top + 62); assert.equal(draw.selected, null, 'a press elsewhere lets it go'); assert.deepEqual(asked, []); s.press(x(chart, 100), at.top + 62); assert.deepEqual(asked, ['strip']); s.press(x(chart, 220), at.top + 40); assert.equal(draw.selected, id);
  s.hand('pointerdown', x(chart, 220), at.top + 40); s.hand('pointermove', x(chart, 220), at.top + 60); s.hand('pointerup', x(chart, 220), at.top + 60); near(draw.get(id)!.points[0]!.p, was - (at.pr.p(40) - at.pr.p(60)), 1e-6); draw.undo(); near(draw.get(id)!.points[0]!.p, was, 1e-9);
  draw.selected = id; s.strips([RSI, MULT]); assert.equal(draw.selected, null); assert.equal(draw.visible().length, 0); assert.equal(draw.list().length, 1, 'kept'); const card = drawing.root.querySelector('.mc-dcard') as unknown as FakeElement; assert.equal(card.hidden, true);
  // Asked for in the list, its strip is asked for, and it is selected once that is there.
  draw.find(id); assert.deepEqual(s.asked, ['mvrvz']); assert.equal(draw.selected, null); s.strips([RSI, NUPL, MULT]); assert.equal(draw.selected, id); assert.equal(card.hidden, false);
}));

test('a drawing half made goes with its strip, and the right-hand menu puts a level where it was opened', () => stand(s => {
  const { chart, drawing } = s, at = chart.paneOf('rsim')!, { draw } = drawing; drawing.take(entryOf('trend')!); s.press(x(chart, 60), at.top + 60); assert.ok(draw.draft); s.strips([NUPL]); assert.equal(draw.draft, null); assert.equal(draw.tool, null); assert.equal(draw.pane, '');
  s.strips([RSI, NUPL]); const now = chart.paneOf('rsim')!, e = Object.assign(new FakeEvent('contextmenu'), { clientX: x(chart, 80), clientY: now.top + 30 }); chart.onMenu(e as unknown as MouseEvent, 'strip');
  const menu = (document as unknown as { body: FakeElement }).body.querySelectorAll('button').find(b => /Add level at r/.test(b.textContent)); assert.ok(menu, 'said as the strip says it'); (menu as unknown as { onclick(e: unknown): void }).onclick(new FakeEvent('click')); const [d] = draw.list(); assert.equal(d!.kind, 'level'); assert.equal(d!.pane, 'rsim'); near(d!.points[0]!.p, now.pr.p(30), 1e-6);
}));

test('a level line stays level over the price and in a strip, whatever the height of the second press, and is not a line of growth', () => stand(s => {
  const { chart, drawing } = s, { draw } = drawing, at = chart.paneOf('rsim')!; drawing.take(entryOf('levelspan')!); s.press(x(chart, 60), 200); s.press(x(chart, 200), 120);
  drawing.take(entryOf('levelspan')!); s.press(x(chart, 60), at.top + 60); s.press(x(chart, 300), at.top + 20); const [over, under] = draw.list();
  for (const [d, p] of [[over!, chart.view.pOf(200, chart.plotH)], [under!, at.pr.p(60)]] as const) { assert.equal(d.flat, true); assert.equal(d.ruler, undefined); assert.equal(d.extendRight, false); near(d.points[0]!.p, p, 1e-6); assert.equal(d.points[1]!.p, d.points[0]!.p); }
  assert.equal(over!.pane, undefined); assert.equal(under!.pane, 'rsim'); near(under!.points[1]!.t, FROM + 300.5 * DAY, 1); assert.equal(drawing.titleOf(over!), 'Horizontal segment');
}));

test('the axis can say how far each price is from the current one, which keeps its price; against a line it has that line’s multiples', () => stand(async s => {
  const { chart } = s, said = async (): Promise<string[]> => { s.texts.length = 0; chart.invalidate(); await s.frame(); return s.texts.map(q => q.replace(/ @.*$/, '').replace(/\u00a0/g, ' ')); };
  chart.view.scale = 'linear'; const prices = await said(); assert.ok(prices.includes('101.0') && prices.includes('80'), prices.join()); assert.ok(!prices.some(q => /^[+−]\d+ %$/.test(q)), prices.join());
  chart.says = 'away'; const away = await said(); assert.ok(away.includes('101.0') && away.includes('0 %') && away.includes('−20 %'), away.join()); assert.ok(!away.includes('80'));
  chart.measure = { name: 'a line', ref: flat(50) }; chart.flat = 1; const against = await said(); assert.ok(!against.includes('0 %') && against.some(q => q.startsWith('×')), against.join());
}));
