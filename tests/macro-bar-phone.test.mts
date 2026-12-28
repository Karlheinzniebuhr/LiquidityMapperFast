// The coin on a phone's bar: the phone's own list, unseen, over the live view's coin key, which says the coin that is shown.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FakeElement, FakePage } from './fake-dom.mts';
import { startDevice } from '../src/app/device.ts';
import { MacroBar, opensOn, type BarHost } from '../src/app/macro/bar.ts';
import { openCoins } from '../src/app/macro/coin-pick.ts';
import { GAUGE_LOOK } from '../src/app/macro/meter.ts';
import { COIN_KEYS, MACRO_COINS, MacroStore, phoneOrder, type MacroCoin } from '../src/app/macro/state.ts';
import { PALETTES } from '../src/app/theme.ts';

/** A page as wide and high as that, under a finger or a mouse. */
function device(w: number, h: number, finger: boolean, run: () => void): void {
  const pg = new FakePage(), done = pg.install(), proto = FakeElement.prototype as unknown as Record<string, unknown>, g = globalThis as Record<string, unknown>, had = new Map<string, unknown>(), put = (name: string, v: unknown): void => { had.set(name, g[name]); g[name] = v; };
  put('innerWidth', w); put('innerHeight', h); put('screen', {}); put('Option', function option(text: string, value: string) { const o = new FakeElement('OPTION'); o.textContent = text; o.value = value; return o; });
  const media = (query: string): object => ({ matches: finger && query.includes('coarse'), addEventListener() { /* it stays as it is */ }, removeEventListener() { /* - */ } }), window = g.window as Record<string, unknown>;
  put('matchMedia', media); window.matchMedia = media; window.addEventListener ??= () => { /* never turned or resized */ }; startDevice();
  // What is painted goes nowhere.
  proto.getContext = () => new Proxy({}, { get: () => () => ({}), set: () => true });
  try { run(); } finally { delete proto.getContext; for (const [name, v] of had) if (v === undefined) delete g[name]; else g[name] = v; done(); }
}
function bar(first: MacroCoin, more: Partial<BarHost> = {}): { root: FakeElement; bar: MacroBar; asked: MacroCoin[]; opened: unknown[]; show: (coin: MacroCoin) => void } {
  const store = new MacroStore(), asked: MacroCoin[] = [], opened: unknown[] = []; let coin = first;
  const answers: Partial<BarHost> = { state: () => store.state, palette: () => PALETTES.daylight, coin: () => coin, setCoin: c => { asked.push(c); }, coins: at => { opened.push(at); }, knob: () => document.createElement('span'), spanNow: () => 'all', reading: () => null, look: () => GAUGE_LOOK, dayWords: () => '', replaying: () => false, valueFold: () => false, drawing: () => false, compass: () => null, all: () => null };
  // Whatever else the bar may ask of its page does nothing here.
  Object.assign(answers, more); const host = new Proxy(answers, { get: (o, k) => o[k as keyof BarHost] ?? (() => undefined) }) as BarHost;
  const made = new MacroBar(host); return { root: made.root as unknown as FakeElement, bar: made, asked, opened, show: c => { coin = c; made.sync(); } };
}

test('the coin\'s key opens the window of coins, and says the coin once it is shown', () => device(412, 892, true, () => {
  const { root, asked, show, opened } = bar('BTC'), face = root.querySelector('.mc-coin')!.querySelector('.coin-btn')! as FakeElement & { onclick(): void }; assert.equal(root.querySelectorAll('select').length, 0); assert.equal(root.querySelectorAll('.coin-btn').length, 1);
  assert.equal(face.textContent, 'BTC'); face.onclick(); assert.deepEqual(opened, [face]); assert.deepEqual(asked, []); show('ETH'); assert.equal(root.querySelector('.coin-btn'), face, 'the window hangs from it, so it stays the same key'); assert.equal(face.textContent, 'ETH');
  show('SOL/ETH'); assert.equal(face.textContent, 'SOL/ETH'); assert.ok(face.classList.contains('mc-two')); show('SOL'); assert.ok(!face.classList.contains('mc-two'));
}));

test('a computer\'s bar has a key for each of the first coins, one for all the others and one for what the price is divided by', () => device(1600, 900, false, () => {
  const { root, asked, show, opened } = bar('BTC'), keys = (): string[] => root.querySelectorAll('button').map(b => b.textContent), of = (name: string): FakeElement & { onclick(): void } => root.querySelectorAll('button').find(b => b.textContent === name)! as never, lit = (name: string): boolean => of(name).classList.contains('on'); assert.equal(root.querySelectorAll('.mc-coin').length, 0);
  for (const c of MACRO_COINS.slice(0, COIN_KEYS)) assert.ok(keys().includes(c), c); for (const c of MACRO_COINS.slice(COIN_KEYS)) assert.ok(!keys().includes(c), c); assert.ok(lit('BTC') && !lit('More') && !lit('/ USD')); of('More').onclick(); of('/ USD').onclick(); assert.equal(opened.length, 2);
  show('LTC'); assert.ok(lit('LTC') && !keys().includes('More') && !lit('BTC'), 'one of the others stands on their key'); show('ETH/BTC'); assert.ok(lit('ETH') && lit('/ BTC') && !lit('BTC') && !lit('More'));
  of('SOL').onclick(); of('BTC').onclick(); assert.deepEqual(asked, ['SOL/BTC', 'BTC'], 'another coin is divided by the same one; that one by itself is in dollars');
}));

test('in the window a press shows a coin, a pair, or the pair turned round, and says what it means', () => device(1600, 900, false, () => {
  let coin: MacroCoin = 'ETH'; openCoins(document.createElement('button'), { coin: () => coin, setCoin: c => { coin = c; } }); const body = (): FakeElement => (document.body as unknown as FakeElement).querySelectorAll('.panel-body').at(-1)!, grids = (): FakeElement[] => body().querySelectorAll('.mc-picks'), press = (grid: number, name: string): void => { (grids()[grid]!.querySelectorAll('button').find(b => b.textContent === name)! as FakeElement & { onclick(): void }).onclick(); }, lit = (grid: number): string[] => grids()[grid]!.querySelectorAll('button').filter(b => b.classList.contains('on')).map(b => b.textContent);
  assert.deepEqual(grids()[0]!.querySelectorAll('button').map(b => b.textContent), [...MACRO_COINS]); assert.deepEqual(grids()[1]!.querySelectorAll('button').map(b => b.textContent), ['USD', ...MACRO_COINS.filter(c => c !== 'ETH')]); assert.deepEqual([lit(0), lit(1)], [['ETH'], ['USD']]); assert.match(body().textContent, /in dollars/);
  press(1, 'BTC'); assert.equal(coin, 'ETH/BTC'); assert.deepEqual([lit(0), lit(1)], [['ETH'], ['BTC']]); assert.match(body().textContent, /How many BTC one ETH costs/); press(0, 'LTC'); assert.equal(coin, 'LTC/BTC'); (body().querySelector('.mc-pair')!.querySelector('button') as unknown as { onclick(): void }).onclick(); assert.equal(coin, 'BTC/LTC');
  press(0, 'LTC'); assert.equal(coin, 'LTC', 'the coin it is divided by, by itself'); press(1, 'ETH'); press(1, 'USD'); assert.equal(coin, 'LTC');
}));

/** What the row of instruments shows, from the left: the gauge of all signals, the Compass, the lamps, and each pinned one by its id. */
const row = (root: FakeElement): string[] => (root.querySelector('.mc-swipe')!.children as FakeElement[]).map(e => e.dataset['what'] ?? (e.classList.contains('mc-lamps') ? 'lamps' : e.dataset['inst'] ?? e.textContent));
const key = (what: string): HTMLElement => { const e = document.createElement('button'); e.dataset['what'] = what; return e; };
const pins = new MacroStore().state.pins, inOrder = (names: readonly string[], all: readonly string[]): boolean => names.every((n, i) => i === 0 || all.indexOf(names[i - 1]!) < all.indexOf(n));

test('on a phone three gauges stand first: all the signals at once, the Compass, then the coins at a loss; the lamps wait at the end', () => {
  const all = new Map<string, HTMLElement>(); device(390, 844, true, () => {
    const host: Partial<BarHost> = { all: () => all.get('all') ?? (all.set('all', key('ALL')), all.get('all')!), compass: () => all.get('compass') ?? (all.set('compass', key('COMPASS')), all.get('compass')!) };
    const { root } = bar('BTC', host), seen = row(root); assert.deepEqual(seen.slice(0, 2), ['ALL', 'COMPASS']); assert.equal(seen.at(-1), 'lamps'); assert.equal(seen.length, pins.length + 3, 'every pinned one is there');
    assert.deepEqual([seen[2], seen[3], seen[4]].map(s => /loss|real|200/i.exec(s!)?.[0]?.toLowerCase()), ['loss', 'real', '200'], seen.join(' | '));
  });
});

test('a tablet has the room for the lamps first and keeps the order of the pins; held sideways a phone\'s lamps have a place of their own', () => {
  device(820, 1180, true, () => { const seen = row(bar('BTC', { all: () => key('ALL'), compass: () => key('COMPASS') }).root); assert.deepEqual(seen.slice(0, 3), ['lamps', 'ALL', 'COMPASS']); assert.match(seen[3]!, /200W/); });
  device(844, 390, true, () => { const { root } = bar('BTC', { all: () => key('ALL') }), seen = row(root); assert.equal(seen[0], 'ALL'); assert.ok(!seen.includes('lamps')); assert.ok(root.querySelector('.mc-lamps'), 'beside the row'); });
});

test('the order on a phone keeps every pin, once, the others as they were', () => {
  const to = phoneOrder(pins); assert.deepEqual([...to].sort(), [...pins].sort()); assert.deepEqual(to.slice(0, 3), ['lossshare', 'realized', 'sma200w']); assert.ok(inOrder(to.slice(3), pins));
  // Whoever took one of the three off has the others first; an empty bar stays empty.
  assert.deepEqual(phoneOrder(['mayer', 'realized', 'rsiw']), ['realized', 'mayer', 'rsiw']); assert.deepEqual(phoneOrder(['mayer', 'rsiw']), ['mayer', 'rsiw']); assert.deepEqual(phoneOrder([]), []);
});

test('a phone opens on the last eight years where there are more; a tablet, a computer and a young coin on all there is', () => {
  const year = 365.25; assert.equal(opensOn(16 * year, true), 8); assert.equal(opensOn(9 * year, true), 8); assert.equal(opensOn(6 * year, true), 'all'); assert.equal(opensOn(8 * year, true), 'all', 'the same view, so the key for all of it is the one lit');
  assert.equal(opensOn(16 * year, false), 'all'); assert.equal(opensOn(0, true), 'all');
});

test('the knob ends where the view opens: the way in from Live is no other door', () => {
  const turn = readFileSync('src/app/macro/switch.ts', 'utf8'), enter = turn.slice(turn.indexOf('async #enter('), turn.indexOf('async #leave('));
  assert.match(enter, /page\.begin\(MS\)/); assert.doesNotMatch(enter, /chart\.(go|fit|last)\(/, 'a stretch of its own would pass over the one a phone opens on');
});
