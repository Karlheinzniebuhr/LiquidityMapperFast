// The coin on a phone's bar: the phone's own list, unseen, over the live view's coin key, which says the coin that is shown.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { FakeElement, FakePage } from './fake-dom.mts';
import { startDevice } from '../src/app/device.ts';
import { MacroBar, opensOn, type BarHost } from '../src/app/macro/bar.ts';
import { openCoins, pairsKept, type CoinHost } from '../src/app/macro/coin-pick.ts';
import { closePanel } from '../src/app/ui.ts';
import { GAUGE_LOOK } from '../src/app/macro/meter.ts';
import { COIN_KEYS, MACRO_COINS, MacroStore, phoneOrder, type MacroCoin } from '../src/app/macro/state.ts';
import { PALETTES } from '../src/app/theme.ts';

/** A page as wide and high as that, under a finger or a mouse. */
function device(w: number, h: number, finger: boolean, run: () => void): void {
  const pg = new FakePage(), done = pg.install(), proto = FakeElement.prototype as unknown as Record<string, unknown>, g = globalThis as Record<string, unknown>, had = new Map<string, unknown>(), put = (name: string, v: unknown): void => { had.set(name, g[name]); g[name] = v; };
  put('innerWidth', w); put('innerHeight', h); put('screen', {}); put('Option', function option(text: string, value: string) { const o = new FakeElement('OPTION'); o.textContent = text; o.value = value; return o; });
  const media = (query: string): object => ({ matches: finger && query.includes('coarse'), addEventListener() { /* it stays as it is */ }, removeEventListener() { /* - */ } }), window = g.window as Record<string, unknown>;
  put('matchMedia', media); window.matchMedia = media; window.addEventListener ??= () => { /* never turned or resized */ }; window.removeEventListener ??= () => { /* - */ }; startDevice();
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
  show('BTC/USDT.D'); assert.ok(face.classList.contains('mc-long')); show('SOL/ETH'); assert.equal(face.textContent, 'SOL/ETH'); assert.ok(face.classList.contains('mc-two') && !face.classList.contains('mc-long')); show('ETH/BTC.cap'); assert.equal(face.textContent, 'ETH\u00a0cap / BTC\u00a0cap'); show('BTC/USDT.D.cap'); assert.equal(face.textContent, 'BTC\u00a0cap / USDT.D'); show('USDT.D/STABLES.D'); assert.equal(face.textContent, 'USDT.D / STABLES.D'); show('LINK/STABLES.D.cap'); assert.equal(face.textContent, 'LINK\u00a0cap / STABLES.D'); assert.ok(face.classList.contains('mc-longest'), 'in two lines, broken at the stroke'); show('BTC/TOTAL'); assert.equal(face.textContent, 'BTC.D'); show('SOL'); assert.ok(!face.classList.contains('mc-two'));
}));

test('a computer\'s bar has a key for each of the first coins, one for all the others and one for what the price is divided by', () => device(1600, 900, false, () => {
  const { root, asked, show, opened } = bar('BTC'), keys = (): string[] => root.querySelectorAll('button').map(b => b.textContent), of = (name: string): FakeElement & { onclick(): void } => root.querySelectorAll('button').find(b => b.textContent === name)! as never, lit = (name: string): boolean => of(name).classList.contains('on'); assert.equal(root.querySelectorAll('.mc-coin').length, 0);
  for (const c of MACRO_COINS.slice(0, COIN_KEYS)) assert.ok(keys().includes(c), c); for (const c of MACRO_COINS.slice(COIN_KEYS)) assert.ok(!keys().includes(c), c); assert.ok(lit('BTC') && !lit('More') && !lit('/ USD')); of('More').onclick(); of('/ USD').onclick(); assert.equal(opened.length, 2);
  show('LTC'); assert.ok(lit('LTC') && !keys().includes('More') && !lit('BTC'), 'one of the others stands on their key'); show('ETH/BTC'); assert.ok(lit('ETH') && lit('/ BTC') && !lit('BTC') && !lit('More')); show('USDT.D'); assert.ok(lit('USDT.D') && !lit('/ –'), 'a share is in per cent, not in dollars'); show('BTC/TOTAL'); assert.ok(lit('BTC') && lit('/ TOTAL')); show('SOL.cap'); assert.ok(lit('SOL') && lit('cap / USD')); of('ETH').onclick(); assert.equal(asked.pop(), 'ETH.cap', 'another coin counts by the same'); show('ETH/BTC');
  of('SOL').onclick(); of('BTC').onclick(); assert.deepEqual(asked, ['SOL', 'BTC'], 'a coin pressed is shown by itself, whatever was divided before');
}));

/** The window, over a page that has those files, on the chart named; its groups by their headings. */
function windowOf(first: MacroCoin, files: { market: boolean; cap: boolean }, more: Partial<CoinHost> = {}): { now(): MacroCoin; asked: MacroCoin[]; kept: string[][]; text(): string; keys(group: string): FakeElement[]; names(group: string): string[]; lit(group: string): string[]; press(group: string, name: string): void; key(group: string, name: string): FakeElement; close(): void } {
  let coin = first; const asked: MacroCoin[] = [], kept: string[][] = []; closePanel();
  openCoins(document.createElement('button'), { coin: () => coin, setCoin: c => { coin = c; asked.push(c); }, has: () => ({ then: (f: (v: typeof files) => void) => { f(files); } }) as unknown as Promise<typeof files>, pairs: () => kept.at(-1) ?? [], keep: p => { kept.push([...p]); }, ...more });
  const body = (): FakeElement => (document.body as unknown as FakeElement).querySelectorAll('.panel-body').at(-1)!;
  // A group's keys are those between its heading and the next one.
  const keys = (group: string): FakeElement[] => { let on = false; const out: FakeElement[] = []; for (const e of body().children as FakeElement[]) { const h = e.tagName === 'H4' ? e : e.querySelector('h4'); if (h) on = h.textContent === group; if (on) out.push(...e.querySelectorAll('button')); } return out; };
  const key = (group: string, name: string): FakeElement => { const k = keys(group).find(b => b.textContent === name); assert.ok(k, `${group}: ${name} of ${keys(group).map(b => b.textContent).join()}`); return k; };
  return { now: () => coin, asked, kept, text: () => body().textContent, keys, key, names: g => keys(g).map(b => b.textContent), lit: g => keys(g).filter(b => b.classList.contains('on')).map(b => b.textContent), press: (g, n) => { (key(g, n) as FakeElement & { onclick?(): void }).onclick?.(); }, close: () => { closePanel(); } };
}
const ALL_FILES = { market: true, cap: true }, NO_FILES = { market: false, cap: false };
test('in the window a press shows a coin, a pair, or the pair turned round, and says what it means', () => device(1600, 900, false, () => {
  const w = windowOf('ETH', NO_FILES); assert.deepEqual(w.names('Coin'), [...MACRO_COINS]); assert.deepEqual(w.names('Divided by'), ['USD', 'BTC', 'ETH', 'All ▾'], 'one row of the usual ones'); assert.deepEqual([w.lit('Coin'), w.lit('Divided by')], [['ETH'], ['USD']]); assert.match(w.text(), /What one ETH costs in dollars/);
  assert.deepEqual(w.names('Ready-made ratios'), ['ETH / BTC'], 'what needs a file this page does not have is not there'); assert.ok(!/Whole market|Market cap/.test(w.text())); assert.ok(w.key('Divided by', 'ETH').classList.contains('mc-not'), 'not by itself');
  w.press('Divided by', 'BTC'); assert.equal(w.now(), 'ETH/BTC'); assert.deepEqual([w.lit('Coin'), w.lit('Divided by'), w.lit('Ready-made ratios')], [['ETH'], ['BTC'], ['ETH / BTC']]); assert.match(w.text(), /How many BTC one ETH costs/); w.press('Coin', 'LTC'); assert.equal(w.now(), 'LTC', 'by itself'); w.press('Divided by', 'BTC'); assert.equal(w.now(), 'LTC/BTC');
  ((document.body as unknown as FakeElement).querySelectorAll('.mc-pair').at(-1)!.querySelector('button') as unknown as { onclick(): void }).onclick(); assert.equal(w.now(), 'BTC/LTC'); assert.deepEqual(w.lit('Divided by'), ['LTC ▾'], 'a rarer one stands on the key of all'); w.press('Coin', 'LTC'); assert.equal(w.now(), 'LTC', 'what it is divided by, by itself');
  w.press('Divided by', 'All ▾'); assert.deepEqual(w.names('Divided by').slice(4), [...MACRO_COINS]); w.press('Divided by', 'ADA'); assert.equal(w.now(), 'LTC/ADA'); assert.deepEqual(w.lit('Divided by'), ['ADA ▴', 'ADA']); w.press('Divided by', 'ADA ▴'); assert.equal(w.keys('Divided by').length, 4, 'folded again'); w.press('Divided by', 'USD'); assert.equal(w.now(), 'LTC'); w.close();
}));
test('the charts of the whole market stand on either side, but for what says nothing', () => device(1600, 900, false, () => {
  const w = windowOf('BTC', ALL_FILES); assert.deepEqual(w.names('Whole market'), ['TOTAL', 'TOTALES', 'OTHERS', 'BTC.D', 'OTHERS.D', 'USDT.D', 'STABLES.D']); assert.deepEqual(w.names('Divided by'), ['USD', 'BTC', 'ETH', 'USDT.D', 'STABLES.D', 'All ▾']); assert.deepEqual(w.names('Ready-made ratios'), ['ETH / BTC', 'BTC / USDT.D', 'ETH / USDT.D', 'OTHERS / BTC']);
  w.press('Ready-made ratios', 'BTC / USDT.D'); assert.equal(w.now(), 'BTC/USDT.D'); assert.match(w.text(), /BTC’s price divided by the market share of USDT\. A higher price lifts the line, while a larger market share for USDT pulls it down/); w.press('Whole market', 'OTHERS'); assert.equal(w.now(), 'OTHERS'); w.press('Divided by', 'BTC'); assert.equal(w.now(), 'OTHERS/BTC'); assert.match(w.text(), /The value of OTHERS, measured in BTC/);
  w.press('Whole market', 'STABLES.D'); w.press('Divided by', 'None'); assert.equal(w.now(), 'STABLES.D'); assert.deepEqual(w.names('Divided by')[0], 'None'); assert.match(w.text(), /made up by USDT, USDC and DAI\./); w.press('Divided by', 'All ▾');
  for (const no of ['TOTAL', 'TOTALES', 'OTHERS', 'STABLES.D']) { const k = w.key('Divided by', no); assert.ok(k.classList.contains('mc-not'), no); w.press('Divided by', no); assert.equal(w.now(), 'STABLES.D'); }
  // A coin's share of the market is that coin over TOTAL, and has nothing to divide it further; another chart of the market pressed then stands alone.
  w.press('Whole market', 'BTC.D'); assert.equal(w.now(), 'BTC/TOTAL'); assert.deepEqual([w.lit('Coin'), w.lit('Whole market')], [['Market cap', 'BTC'], ['BTC.D']]); assert.ok(w.lit('Divided by').includes('TOTAL')); assert.match(w.text(), /Percentage of the whole market’s value made up by BTC\./); w.press('Whole market', 'USDT.D'); assert.equal(w.now(), 'USDT.D'); w.close();
}));
test('one switch says what coins count by: held at market cap over a sum of market values, and back where it was after', () => device(1600, 900, false, () => {
  const w = windowOf('ETH/BTC', ALL_FILES), at = (): string[] => w.lit('Coin').filter(n => /Price|Market cap/.test(n)); assert.deepEqual(at(), ['Price']); w.press('Coin', 'Market cap'); assert.equal(w.now(), 'ETH/BTC.cap'); assert.deepEqual(at(), ['Market cap']); assert.match(w.text(), /ETH’s market cap divided by BTC’s market cap\. When the line rises, ETH is gaining against BTC/); w.press('Coin', 'SOL'); assert.equal(w.now(), 'SOL.cap', 'counted as before'); w.press('Divided by', 'BTC'); assert.equal(w.now(), 'SOL/BTC.cap'); w.press('Divided by', 'USD'); assert.match(w.text(), /Total value of all SOL in circulation, in dollars/);
  w.press('Coin', 'Price'); assert.equal(w.now(), 'SOL'); w.press('Divided by', 'All ▾'); w.press('Divided by', 'TOTAL'); assert.equal(w.now(), 'SOL/TOTAL'); assert.deepEqual(at(), ['Market cap']); w.press('Coin', 'Price'); assert.equal(w.now(), 'SOL/TOTAL', 'held'); w.press('Divided by', 'USD'); assert.equal(w.now(), 'SOL'); assert.deepEqual(at(), ['Price']); w.close();
  const without = windowOf('ETH', { market: true, cap: false }); assert.ok(!without.names('Whole market').includes('BTC.D') && !without.text().includes('Market cap')); without.close();
}));
test('pairs made by hand have a key the next time, the last two, and a beginning later than the coin\'s own is said', () => device(1600, 900, false, () => {
  const w = windowOf('SOL', ALL_FILES, { begins: () => ({ on: Date.UTC(2017, 10, 3), who: 'USDT.D' }) }); assert.match(w.text(), /From Nov 2017, when USDT\.D data starts/); w.press('Divided by', 'ETH'); w.press('Ready-made ratios', 'ETH / BTC'); w.press('Coin', 'LTC'); w.press('Divided by', 'BTC'); assert.equal(w.names('Ready-made ratios').length, 4, 'the keys stay where they are while it is open'); w.close(); assert.deepEqual(w.kept.at(-1), ['LTC/BTC', 'SOL/ETH']);
  const next = windowOf('BTC', ALL_FILES, { pairs: () => ['LTC/BTC', 'SOL/ETH'] }); assert.deepEqual(next.names('Ready-made ratios').slice(4), ['LTC / BTC', 'SOL / ETH']); next.press('Ready-made ratios', 'SOL / ETH'); assert.equal(next.now(), 'SOL/ETH'); next.close(); assert.deepEqual(next.kept.at(-1), ['SOL/ETH', 'LTC/BTC']);
  assert.deepEqual(pairsKept(['A/B', 'ETH/BTC', 'BTC/TOTAL', 'ADA/ETH.cap'], ['BTC', 'BTC/USDT.D']), ['ADA/ETH.cap'], 'those with a key of their own, a coin alone and what is no pair are not kept');
}));
test('a ratio is left by one press: on any coin or chart of the market, on the ratio lit, or on what it is divided by (Karl, 2026-12-30)', () => device(1600, 900, false, () => {
  for (const [group, name, then] of [['Whole market', 'OTHERS', 'OTHERS'], ['Whole market', 'TOTAL', 'TOTAL'], ['Coin', 'ETH', 'ETH'], ['Coin', 'BTC', 'BTC'], ['Ready-made ratios', 'OTHERS / BTC', 'OTHERS'], ['Divided by', 'BTC', 'OTHERS'], ['Divided by', 'USD', 'OTHERS']] as const) {
    const w = windowOf('OTHERS/BTC', ALL_FILES); w.press(group, name); assert.equal(w.now(), then, `${group}: ${name}`); assert.deepEqual(w.lit('Divided by'), ['USD']); assert.deepEqual(w.lit('Ready-made ratios'), []); w.close();
  }
}));
test('a coin\'s share of the whole has one name on its key, at the head of the window and on the chart, and beside it what it is made of', () => device(390, 844, true, () => { const w = windowOf('SOL/TOTAL', ALL_FILES); assert.match(w.text(), /^SOL\.DSOL cap \/ TOTAL/); w.close(); const e = windowOf('ETH/BTC.cap', ALL_FILES); assert.match(e.text(), /^ETH cap\/BTC cap/); e.close(); }));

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
