import test from 'node:test';
import assert from 'node:assert/strict';
import { addressed } from '../src/app/macro/address.ts';
import { MACRO_COINS, MACRO_DEFAULTS, MACRO_KEY, MARKETS, MOST_ON, MOST_PINS, MacroStore, countedIn, dividedBy, isCoin, isMacroCoin, measureOf, nameOf, opensOnCoin, pairName, partsOf, readMacroCoin, readMacroSettings } from '../src/app/macro/state.ts';
import { INDICATORS, NEUTRAL_IDS, indicator, leansOf } from '../src/app/macro/catalog.ts';
import { lampOf } from '../src/app/macro/bar.ts';
import { MACRO_KEYS } from '../src/app/macro/keys.ts';
import { QUICK } from '../src/app/macro/draw.ts';
import { asksForMacro } from '../src/app/macro/switch.ts';
import { TOGETHER } from '../src/app/macro/together.ts';
import { ALIASES } from '../src/app/draw/kit/aliases.ts';
import { ENTRIES, entryOf } from '../src/app/draw/kit/all.ts';
import { SHORTCUTS } from '../src/app/shortcuts.ts';
import { ROWS_ORDER } from '../src/app/bar-fit.ts';

test('nothing saved, or nothing readable, is the defaults; each field stands by itself', () => {
  for (const bad of [null, undefined, 7, 'x', [], {}]) assert.deepEqual(readMacroSettings(bad), MACRO_DEFAULTS);
  const s = readMacroSettings({ grain: 'hour', scale: 'linear', on: ['puell', 7, 'puell', 'NOT AN ID', 'x'.repeat(60)], pins: 'all', by: { thermo: 16, sma200w: -1, realized: 'x', puell: 1e9 }, holders: 'some', tint: 4, stay: true, woke: 'yes', fold: 'top', measure: 'realized', ruler: 'dollars', tray: false, tools: { fib: 'fibext', gann: 5 }, bells: { high: 'x', low: 15, on: { low: '2026-12-01' } }, unknown: 1 });
  assert.deepEqual([s.grain, s.scale, s.on, s.pins, s.by, s.holders, s.tint, s.stay, s.woke, s.fold, s.measure, s.ruler, s.tray, s.tools, s.bells], ['auto', 'linear', ['puell'], MACRO_DEFAULTS.pins, { thermo: 16 }, 'all', 0.75, true, false, 'top', 'realized', 'dollars', false, { fib: 'fibext' }, { ...MACRO_DEFAULTS.bells, low: 15, on: { low: '2026-12-01' } }]); assert.ok(!('unknown' in s));
  assert.equal(readMacroSettings({ tint: 0.15 }).tint, 0.15); assert.equal(readMacroSettings({ on: Array.from({ length: 40 }, (_, i) => `id${i}`), pins: Array.from({ length: 40 }, (_, i) => `id${i}`) }).on.length, MOST_ON); assert.equal(readMacroSettings({ pins: Array.from({ length: 40 }, (_, i) => `id${i}`) }).pins.length, MOST_PINS);
  assert.deepEqual(readMacroSettings(JSON.parse(JSON.stringify(s))), s, 'what is written is read as it was');
});
test('a first visit finds the heat map of all signals under the price and the Compass closed; on a phone the price alone; what was saved stands as it was', () => {
  const saved = (raw: string | null): Storage => ({ getItem: () => raw, setItem: () => {} } as unknown as Storage), on = (raw: string | null, small: boolean): string[] => new MacroStore(saved(raw), small).state.on;
  assert.deepEqual(on(null, false), ['sma200w', 'realized', 'together']); assert.deepEqual(on(null, true), ['sma200w', 'realized']); assert.equal(MACRO_DEFAULTS.compass.on, false);
  const own = JSON.stringify({ on: ['puell'], compass: { on: true } }); for (const small of [false, true]) { assert.deepEqual(on(own, small), ['puell']); assert.equal(new MacroStore(saved(own), small).state.compass.on, true); }
  // All that is said about a phone is what is drawn: the rest of its first visit is the same.
  const { on: _, ...rest } = new MacroStore(null, true).state, { on: __, ...all } = MACRO_DEFAULTS; assert.deepEqual(rest, all);
});
test('the earlier tops and lows are marked until they are switched off', () => {
  assert.equal(MACRO_DEFAULTS.times, true); assert.equal(readMacroSettings({ times: false }).times, false); assert.equal(readMacroSettings({ times: 'no' }).times, true);
});
test('how tall a strip was pulled is kept by its id, and only where it can be', () => {
  assert.deepEqual(readMacroSettings({ tall: { compass: 0.4, rsiw: 0.02, puell: 2, mvrv: 'x', 'NOT AN ID': 0.3 } }).tall, { compass: 0.4 }); assert.deepEqual(readMacroSettings({ tall: 'x' }).tall, {});
});
test('how far ahead what followed runs, and how large, is kept each by itself', () => {
  const on = (followed: unknown): unknown => readMacroSettings({ followed }).followed; assert.deepEqual(MACRO_DEFAULTS.followed, { months: 12, calm: false, starts: 'first' });
  assert.deepEqual(on({ months: 24, calm: true, starts: 'last' }), { months: 24, calm: true, starts: 'last' }); assert.deepEqual(on({ months: 7, calm: true, today: true }), { months: 12, calm: true, starts: 'first' }, 'what an earlier visit kept beside them goes'); assert.deepEqual(on({ months: 6, calm: 'yes', starts: 'middle' }), { months: 6, calm: false, starts: 'first' }); assert.deepEqual(on({ months: 0 }), { months: 0, calm: false, starts: 'first' }, 'only the days so far'); assert.deepEqual(on('x'), MACRO_DEFAULTS.followed);
});
test('a change is kept and told once, after all of it is made; a storage that refuses loses nothing on the page', () => {
  const kept = new Map<string, string>(), storage = { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => { kept.set(k, v); } } as unknown as Storage, s = new MacroStore(storage), heard: string[][] = []; const off = s.subscribe((_, changed) => heard.push([...changed]));
  s.set({ scale: 'linear', tint: 0.5 }); assert.deepEqual(heard, [['scale', 'tint']]); assert.equal(JSON.parse(kept.get(MACRO_KEY)!).tint, 0.5); assert.equal(new MacroStore(storage).state.scale, 'linear'); off(); s.set({ fold: 'low' }); assert.equal(heard.length, 1);
  const full = new MacroStore({ getItem: () => '{broken', setItem: () => { throw new Error('full'); } } as unknown as Storage); assert.deepEqual(full.state, MACRO_DEFAULTS); full.set({ stay: true }); assert.equal(full.state.stay, true); assert.deepEqual(new MacroStore(null).state, MACRO_DEFAULTS);
});
test('the first view names indicators that exist, and every coin of the bar is one with a history', () => {
  for (const id of [...MACRO_DEFAULTS.on, ...MACRO_DEFAULTS.pins, ...NEUTRAL_IDS]) assert.ok(id === TOGETHER || indicator(id), id); assert.equal(new Set(MACRO_COINS).size, 24); assert.ok(isMacroCoin('ZEC') && !isMacroCoin('btc') && !isMacroCoin('HYPE'));
  assert.ok(isMacroCoin('ETH/BTC') && isMacroCoin('LTC/ETH')); for (const no of ['BTC/BTC', 'ETH/', '/BTC', 'ETH/USD', 'ETH/BTC/SOL', 'eth/btc']) assert.ok(!isMacroCoin(no), no);
  assert.deepEqual([partsOf('ETH'), partsOf('ETH/BTC')], [['ETH', null], ['ETH', 'BTC']]); assert.deepEqual([dividedBy('SOL', 'ETH'), dividedBy('ETH', 'ETH'), dividedBy('SOL', null)], ['SOL/ETH', 'ETH', 'SOL']); assert.deepEqual([pairName('ETH'), pairName('ETH/BTC')], ['ETH/USD', 'ETH/BTC']);
});
test('a lamp lights at the end that says high or low of the price, in the middle where it says neither', () => {
  const at = (place: number, ready = true) => ({ place, early: false, ready }), mvrv = indicator('mvrvz')!, loss = indicator('lossshare')!, calm = INDICATORS.find(i => leansOf(i.id) === 0)!;
  assert.deepEqual([lampOf(mvrv, at(0.97)), lampOf(mvrv, at(0.03)), lampOf(mvrv, at(0.5)), lampOf(mvrv, at(NaN)), lampOf(mvrv, null), lampOf(mvrv, at(0.97, false))], ['high', 'low', 'calm', 'none', 'none', 'none']);
  assert.deepEqual([lampOf(loss, at(0.97)), lampOf(loss, at(0.03))], ['low', 'high'], 'many coins at a loss is a low price'); assert.deepEqual([lampOf(calm, at(0.97)), lampOf(calm, at(0.02))], ['rare', 'rare']);
});
test('a key does one thing: the view’s own letters are none of those both views have', () => {
  const own = MACRO_KEYS.map(k => k.key); assert.equal(new Set(own).size, own.length); const both = SHORTCUTS.filter(s => ['recenter', 'now', 'zoom', 'draw', 'screenshot', 'view'].includes(s.action.kind)).map(s => s.key); assert.ok(both.length >= 5); assert.deepEqual(own.filter(k => both.includes(k)), []);
  for (const id of Object.values(QUICK)) assert.ok(entryOf(id), id); for (const id of Object.keys(ALIASES)) assert.ok(entryOf(id), `${id} is a tool`); assert.deepEqual(ENTRIES.filter(e => !ALIASES[e.id]).map(e => e.id), [], 'every tool has another name to be found by');
});
test('the address says which view, and the switch is the first box of the bar', () => { assert.deepEqual([asksForMacro('?coin=ETH&view=macro'), asksForMacro('?view=live'), asksForMacro('')], [true, false, false]); assert.equal(ROWS_ORDER[0], 'view'); assert.equal(new Set(ROWS_ORDER).size, ROWS_ORDER.length); });

test('any coin and any chart of the whole market stands on either side of a division, but for itself and a share over a sum', () => {
  const all = [...MACRO_COINS, ...MARKETS]; for (const a of all) for (const b of all) { const name = dividedBy(a, b), whole = a !== b && !(a.endsWith('.D') && ['TOTAL', 'TOTALES', 'OTHERS'].includes(b)); assert.equal(name, whole ? `${a}/${b}` : a); assert.ok(isMacroCoin(name), name); assert.deepEqual(partsOf(name), whole ? [a, b] : [a, null]); }
  for (const no of ['OTHERS.D/TOTAL', 'TOTAL/TOTAL', 'OTHERS/USD', 'BTC/USDT', 'TOTAL.cap', 'BTC.D', 'OTHERS/USDT.D.cap', 'BTC.capcap', 'BTC/ETH.cap/SOL', '']) assert.ok(!isMacroCoin(no), no); assert.ok(!isCoin('TOTAL') && isCoin('ETH'), 'a coin of that name on an exchange is not meant');
});
test('a coin by its market cap has a name of its own; over a sum of market values it counts by nothing else', () => {
  assert.deepEqual([dividedBy('BTC', null, 'cap'), dividedBy('ETH', 'BTC', 'cap'), dividedBy('BTC', 'USDT.D', 'cap'), dividedBy('OTHERS', 'BTC', 'cap'), dividedBy('TOTAL', null, 'cap'), dividedBy('OTHERS', 'USDT.D', 'cap'), dividedBy('SOL', 'TOTAL', 'cap'), dividedBy('SOL', 'TOTAL')], ['BTC.cap', 'ETH/BTC.cap', 'BTC/USDT.D.cap', 'OTHERS/BTC.cap', 'TOTAL', 'OTHERS/USDT.D', 'SOL/TOTAL', 'SOL/TOTAL']);
  assert.deepEqual((['BTC', 'BTC.cap', 'ETH/BTC', 'ETH/BTC.cap', 'SOL/TOTAL', 'OTHERS/TOTAL', 'BTC/USDT.D.cap'] as const).map(measureOf), ['price', 'cap', 'price', 'cap', 'cap', 'price', 'cap']); assert.deepEqual(partsOf('BTC/USDT.D.cap'), ['BTC', 'USDT.D']);
  assert.equal(readMacroCoin('SOL/TOTAL.cap'), 'SOL/TOTAL', 'said twice it is the same chart'); assert.equal(readMacroCoin('ETH/BTC/SOL'), null); assert.equal(readMacroCoin(5), null); assert.deepEqual([nameOf('ETH/BTC.cap'), nameOf('BTC/USDT.D'), pairName('BTC'), pairName('BTC.cap'), pairName('USDT.D')], ['ETH cap / BTC cap', 'BTC/USDT.D', 'BTC/USD', 'BTC cap', 'USDT.D']); assert.deepEqual((['SOL/TOTAL', 'SOL/OTHERS', 'OTHERS/BTC.cap', 'TOTAL/OTHERS'] as const).map(nameOf), ['SOL.D', 'SOL cap / OTHERS', 'OTHERS / BTC cap', 'TOTAL/OTHERS']); assert.equal(readMacroCoin('BTC.D'), 'BTC/TOTAL', 'an address may say it as the page does');
});
test('a chart is written in what it is counted in: dollars, a coin, per cent of the whole, or as a bare number', () => {
  const of = (...names: Parameters<typeof countedIn>[0][]): unknown[] => names.map(countedIn); assert.deepEqual(of('BTC', 'BTC.cap', 'TOTAL', 'USDT.D'), [{ by: null, as: 'price' }, { by: null, as: 'value' }, { by: null, as: 'value' }, { by: null, as: 'share', most: 100 }]);
  assert.deepEqual(of('ETH/BTC', 'OTHERS/BTC', 'ETH/BTC.cap', 'BTC/USDT.D', 'BTC/USDT.D.cap', 'TOTAL/USDT.D', 'OTHERS.D/USDT.D', 'USDT.D/BTC'), [{ by: 'BTC', as: 'price' }, { by: 'BTC', as: 'value' }, { by: '', as: 'price' }, { by: '', as: 'price' }, { by: '', as: 'value' }, { by: '', as: 'value' }, { by: '', as: 'price' }, { by: '', as: 'price' }]);
  assert.deepEqual(of('SOL/TOTAL', 'SOL/OTHERS', 'OTHERS/TOTAL', 'TOTAL/OTHERS', 'USDT.D/BTC.cap'), [{ by: '', as: 'share', times: 100, most: 1 }, { by: '', as: 'share', times: 100 }, { by: '', as: 'share', times: 100, most: 1 }, { by: '', as: 'price' }, { by: '', as: 'price', times: 1e12 }]);
});
test('the view opens on the chart its address names, else on the one last chosen while the live view was on this coin, else on that coin', () => {
  const kept = { shown: 'ETH/USDT.D', live: 'BTC' }; assert.equal(opensOnCoin('?view=macro&market=OTHERS%2FBTC', kept, 'BTC'), 'OTHERS/BTC'); assert.equal(opensOnCoin('?view=macro&market=BTC/USDT.D.cap', kept, 'SOL'), 'BTC/USDT.D.cap');
  assert.equal(opensOnCoin('?view=macro', kept, 'BTC'), 'ETH/USDT.D'); assert.equal(opensOnCoin('?view=macro&market=nonsense', kept, 'SOL'), 'SOL', 'the live view has gone to another coin since'); assert.equal(opensOnCoin('', kept, 'HYPE'), null); assert.equal(opensOnCoin('', { shown: '', live: '' }, 'BTC'), 'BTC');
  const at = 'https://liquiditymapper.com/?coin=ETH'; assert.equal(addressed(at, true, 'BTC/USDT.D.cap'), 'https://liquiditymapper.com/?coin=ETH&view=macro&market=BTC/USDT.D.cap'); assert.equal(addressed(addressed(at, true, 'ETH/BTC'), true), 'https://liquiditymapper.com/?coin=ETH&view=macro&market=ETH/BTC', 'told nothing new it stays'); assert.equal(addressed(addressed(at, true, 'ETH/BTC'), false), at);
});
test('the chart last chosen and the last two pairs are kept, and nothing that is no chart', () => {
  const back = (saved: unknown): unknown => { const { market, pairs } = readMacroSettings(saved); return [market, pairs]; }; assert.deepEqual(back({ market: { shown: 'BTC/USDT.D', live: 'BTC' }, pairs: ['SOL/ETH', 'LTC/BTC.cap', 'ADA/BTC'] }), [{ shown: 'BTC/USDT.D', live: 'BTC' }, ['SOL/ETH', 'LTC/BTC.cap']]);
  assert.deepEqual(back({ market: { shown: '<b>', live: 7 }, pairs: ['BTC', 5, 'x/y', 'SOL/ETH', 'SOL/ETH'] }), [{ shown: '', live: '' }, ['SOL/ETH']]); assert.deepEqual(back({ market: 'BTC', pairs: 'ETH/BTC' }), [{ shown: '', live: '' }, []]);
});
