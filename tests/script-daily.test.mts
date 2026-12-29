import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { INDICATORS, hasFor } from '../src/app/macro/catalog.ts';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import { onDays, readChain, readPrices } from '../src/app/macro/data.ts';
import { standing } from '../src/app/macro/math.ts';
import { MACRO_COINS } from '../src/app/macro/state.ts';
import { COIN_FIELDS, COMPASS_NAMES, DAILY_COINS, MACRO_FIGURES, MACRO_NAMES, btcOnly, coinRef, daysOfCandles, macroRef, nearest, onCandles } from '../src/app/script/daily.ts';
import { transferables, type BarInputs } from '../src/app/script/inputs.ts';
import { inEnglish } from '../src/app/i18n.ts';
import { errorText } from '../src/app/script/messages.ts';
import { analyze, dailyWith } from '../src/app/script/lang/analysis.ts';
import { ScriptSyntaxError } from '../src/app/script/lang/lexer.ts';
import { createRunner, runScript } from '../src/app/script/lang/engine.ts';
import { RANK_LEAST } from '../src/app/script/lang/builtins.ts';
import type { ScriptResult } from '../src/app/script/protocol.ts';

const HOUR = 3_600_000;
function candles(n: number, more: Partial<BarInputs> = {}, tf = DAY): BarInputs {
  const close = Float64Array.from({ length: n }, (_, i) => 100 + i);
  return { tf, time: Float64Array.from({ length: n }, (_, i) => i * tf), open: close.slice(), high: close.map(c => c + 1), low: close.map(c => c - 1), close, volume: new Float64Array(n).fill(1), sources: { '': { vbuy: new Float64Array(n), vsell: new Float64Array(n), lbuy: new Float64Array(n), lsell: new Float64Array(n), markets: 1 } }, forming: false, ...more };
}
const ok = (r: ScriptResult): Extract<ScriptResult, { ok: true }> => { assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error)); return r; };
const drawn = (r: ScriptResult, k = 0): number[] => [...ok(r).plots[k]!.fields.value!];
const refused = (source: string): { code: string; line: number; detail?: string } => { try { analyze(source); } catch (e) { if (e instanceof ScriptSyntaxError) return e.info; throw e; } assert.fail(`read: ${source}`); };

test('the names a script reads are the catalogue’s: every indicator, and every further line that is not a plain multiple of its first', () => {
  const n = 1600, up = Float64Array.from({ length: n }, (_, i) => 100 * 1.002 ** i * (1 + 0.1 * Math.sin(i / 9))), days: Days = { from: Date.UTC(2015, 0, 1), n, o: up, h: up, l: up, c: up, v: up };
  const chain = (id: string): Float64Array => { let k = 0; for (const c of id) k = (k * 31 + c.charCodeAt(0)) % 99_991; return up.map((v, i) => v * (1 + 0.3 * Math.sin(i / (11 + k / 999)))); }, want = new Map<string, { btc: boolean; line: boolean; name: string }>();
  for (const i of INDICATORS) {
    const made = i.make({ days, chain }); want.set(i.id, { btc: !hasFor(i, 'ETH'), line: i.over, name: i.name() });
    made.lines.slice(1).forEach(l => { const by = l.data.map((v, d) => v / made.lines[0]!.data[d]!), last = by[n - 1]!; if (by.some(v => Number.isFinite(v) && Math.abs(v / last - 1) > 1e-9)) want.set(l.key, { btc: !hasFor(i, 'ETH'), line: true, name: i.name() }); });
  }
  assert.deepEqual(Object.keys(MACRO_NAMES).sort(), [...want.keys()].sort());
  for (const [name, w] of want) { const m = MACRO_NAMES[name]!; assert.equal(btcOnly(name), w.btc, `${name}: only Bitcoin`); assert.equal(!!m.line, w.line, `${name}: a line in dollars`); assert.ok(m.is.startsWith(w.name) || w.name === 'Power-law floors' || w.name === 'Computing power' && m.is.startsWith(w.name), `${name}: “${m.is}” begins as the view calls it, ${w.name}`); }
  assert.deepEqual(DAILY_COINS, [...MACRO_COINS]); for (const name of Object.keys(MACRO_FIGURES)) assert.ok(!(name in MACRO_NAMES) && btcOnly(name), name);
  for (const name of ['compass', 'compasszone']) assert.ok(name in COMPASS_NAMES && !(name in MACRO_NAMES) && !(name in MACRO_FIGURES) && btcOnly(name) && macroRef(name)?.key === `macro ${name}`, name); assert.deepEqual(nearest('compas zone').slice(0, 1), ['compasszone']);
  const read = new Set(INDICATORS.flatMap(i => i.chain)); for (const { series } of Object.values(MACRO_FIGURES)) assert.ok(read.has(series), `${series} is a history the page has already`);
});

test('a script names its histories in the text or by an option, and the page knows them before a run', () => {
  const a = analyze('which = option(default="mvrvz", type=list, options=["mvrvz", "nupl"])\nline(macro(which) + macro("Realized") + coin("eth") + coin("SOL", "High") + macro("mvrvz"))');
  assert.deepEqual([...dailyWith(a, {}).keys()], ['macro mvrvz', 'macro realized', 'coin ETH close', 'coin SOL high']);
  assert.deepEqual([...dailyWith(a, { which: 'nupl' }).keys()][0], 'macro nupl'); assert.ok(![...dailyWith(a, { which: 'nonsense' }).keys()].some(k => k.includes('nonsense')));
  assert.equal(analyze('line(1)').dailyCalls.length, 0);
});

test('a name nothing has, or one only the run could work out, is said where it stands, with the nearest that there are', () => {
  assert.deepEqual([refused('var a = 1\nline(macro("mvrv-z"))')].map(e => [e.code, e.line, e.detail])[0], ['macro-name', 2, 'mvrv-z']);
  assert.equal(refused('x = "mvrv"\nline(macro(x))').code, 'macro-name'); assert.equal(refused('line(macro("mv" + "rv"))').code, 'macro-name'); assert.equal(refused('line(macro())').code, 'macro-name');
  assert.equal(refused('line(coin("ETHUSDT"))').code, 'coin-name'); assert.equal(refused('line(coin("ETH", "volume"))').code, 'coin-field'); assert.equal(refused(Array.from({ length: 49 }, (_, k) => `line(coin("${DAILY_COINS[k >> 2]}", "${COIN_FIELDS[k % 4]}"))`).join('\n')).code, 'too-many-daily');
  assert.equal(nearest('mvrv-z')[0], 'mvrvz'); assert.equal(nearest('realised price')[0], 'realized'); assert.equal(nearest('puel')[0], 'puell'); assert.equal(nearest('200-week average')[0], 'sma200w'); assert.deepEqual(nearest(''), []);
  assert.match(inEnglish(() => errorText({ code: 'macro-name', line: 2, col: 6, detail: 'mvrv-z' })), /^Line 2, column 6: No Macro indicator is called “mvrv-z”\. Nearest: mvrvz \(MVRV Z-score\)/);
});

test('a script’s own macro and coin stay its own, as every word added later does', () => {
  assert.deepEqual(drawn(runScript('t', 'function macro(x) { return x * 2 }\ncoin = 3\nline(macro(21) + coin)', {}, candles(2))), [45, 45]);
  assert.equal(analyze('function macro(x) { return x }\nline(macro(1))').dailyCalls.length, 0); assert.equal(analyze('coin = option(default="ETH")\nline(1)').dailyCalls.length, 0);
  assert.deepEqual(drawn(runScript('t', 'function percentrank(x) { return 7 }\nline(percentrank(1))', {}, candles(2))), [7, 7]);
});

test('macro and coin read the candle’s value; one the page has not answered reads NaN, and an option that names none is said', () => {
  const daily = { 'macro mvrvz': Float64Array.of(1, 2, 3), 'coin ETH close': Float64Array.of(10, 20, 30) };
  assert.deepEqual(drawn(runScript('t', 'line(macro("mvrvz") * coin("ETH"))', {}, candles(3, { daily }))), [10, 40, 90]);
  assert.deepEqual(drawn(runScript('t', 'line(macro("nupl"))', {}, candles(3, { daily }))), [NaN, NaN, NaN]);
  const odd = ok(runScript('t', 'which = option(default="mvrvz", type=text)\nline(macro(which))', { which: 'nonsense' }, candles(3, { daily }))); assert.deepEqual(odd.warnings, [{ code: 'unknown-reference', detail: 'macro("nonsense")' }]);
  assert.deepEqual(drawn(runScript('t', 'const m = macro\nline(macro("mvrvz") + m("mvrvz"))', {}, candles(3, { daily }))), [2, 4, 6], 'reached by another name, too');
  assert.equal(transferables(candles(3, { daily })).length, 6 + 4 + 2);
});

test('renderer says which view runs the script and what its chart shows', () => {
  const said = (more: Partial<BarInputs>): string[] => ok(runScript('t', 'table.row(renderer.view, renderer.coin)', {}, candles(1, more))).table!.rows[0]!.map(c => c.text);
  assert.deepEqual(said({}), ['live', '']); assert.deepEqual(said({ view: 'macro', coin: 'ETH/BTC' }), ['macro', 'ETH/BTC']); assert.deepEqual(analyze('line(renderer.view == "macro" ? 1 : 0)').warnings, []);
});

test('a history that changed in a closed day is run again from the first day; a new day alone is not', () => {
  const r = createRunner('t', 'line(cum(macro("mvrvz")))', {}), at = (n: number, last: number, first = 1): BarInputs => candles(n, { daily: { 'macro mvrvz': Float64Array.from({ length: n }, (_, i) => i === 0 ? first : i === n - 1 ? last : 1) }, forming: true });
  assert.equal(drawn(r.run(at(5, 1)))[4], 5); assert.equal(drawn(r.run(at(5, 3)))[4], 7); assert.equal(r.startedAt, 4);
  assert.equal(drawn(r.run(at(5, 3, 2)))[4], 8); assert.equal(r.startedAt, 0);
  ok(r.run({ ...at(5, 3, 2), coin: 'ETH' })); assert.equal(r.startedAt, 0, 'another coin is another history');
});

test('a candle shorter than a day reads the last day that had ended when it began, a longer one its own last day', () => {
  const from = Date.UTC(2026, 0, 1), at = (time: number[], tf: number): number[] => [...daysOfCandles(time, tf, from, 5)];
  // The hour before midnight, the one after it, and noon: none may read the day it lies in.
  assert.deepEqual(at([from, from + 23 * HOUR, from + 24 * HOUR, from + 36 * HOUR], HOUR), [-1, -1, 0, 0]); assert.deepEqual(at([from + 20 * HOUR, from + 24 * HOUR], 4 * HOUR), [-1, 0]);
  assert.deepEqual(at([from - DAY, from, from + 4 * DAY, from + 9 * DAY], DAY), [-1, 0, 4, 4]); assert.deepEqual(at([from, from + 7 * DAY], 7 * DAY), [4, 4], 'a week under way reads the newest day');
  assert.deepEqual([...onCandles(Float64Array.of(1, NaN, 3, 4, NaN), Int32Array.of(-1, 0, 1, 3, 4), 2)], [NaN, 1, NaN, 4, 4], 'the newest day’s figure is the last one known; a hole further back stays one');
});

test('percentrank says what the Macro view says of a day: the share of the days before it that were lower', () => {
  const days = readPrices(JSON.parse(readFileSync('src/app/public/macro/prices/BTC.json', 'utf8')))!.days, z = onDays(readChain(JSON.parse(readFileSync('src/app/public/macro/chain/mvrv_z.json', 'utf8')))!, days), n = days.n;
  const inputs = candles(n, { daily: { 'macro mvrvz': z } }), got = drawn(runScript('t', 'line(percentrank(macro("mvrvz")))', {}, inputs)), want = standing(z); let seen = 0;
  for (let i = 0; i < n; i++) if (Number.isFinite(want[i]!)) { seen++; assert.ok(Math.abs(got[i]! / 100 - want[i]!) < 1e-12, `day ${i}`); } assert.ok(seen > 4000);
});

test('percentrank over a window agrees with counting it out, whatever its length, on values with equals and holes among them', () => {
  let s = 7; const rnd = (): number => (s = s * 16_807 % 2_147_483_647) / 2_147_483_647, n = 3000, close = Float64Array.from({ length: n }, () => rnd() < 0.03 ? NaN : Math.floor(rnd() * 400) / 4);
  for (const len of [1, 2, 60, 250, 2000, 0]) {
    const got = drawn(runScript('t', len ? `line(percentrank($price.close, ${len}))` : 'line(percentrank($price.close))', {}, candles(n, { close }))), seen: number[] = [];
    for (let i = 0; i < n; i++) {
      const v = close[i]!; if (Number.isNaN(v)) { assert.ok(Number.isNaN(got[i]!)); continue; } seen.push(v); const w = len ? seen.slice(-len) : seen, under = w.filter(x => x < v).length, same = w.filter(x => x === v).length, want = w.length < Math.min(len || Infinity, RANK_LEAST) ? NaN : 100 * (under + same / 2) / w.length;
      if (Number.isNaN(want)) assert.ok(Number.isNaN(got[i]!), `${len} at ${i}`); else assert.ok(Math.abs(got[i]! - want) < 1e-9, `${len} at ${i}: ${got[i]} for ${want}`);
    }
  }
});

test('percentrank among all of 100,000 candles is worked out in the time a run has, and a live update takes it over', () => {
  const n = 100_000, close = Float64Array.from({ length: n }, (_, i) => Math.sin(i * 12.9898) * 43_758.5453 % 1), r = createRunner('t', 'line(percentrank($price.close))', {}), started = Date.now();
  const a = drawn(r.run(candles(n, { close, forming: true }))); assert.ok(Date.now() - started < 8000, `${Date.now() - started} ms`); const again = close.slice(); again[n - 1] = 2; const b = drawn(r.run(candles(n, { close: again, forming: true }))); assert.equal(r.startedAt, n - 1); assert.ok(b[n - 1]! > 99.99 && a[n - 1] !== b[n - 1]);
  assert.equal(b[n - 2], a[n - 2]);
});

test('names are read however their letters are written, and nothing on an object’s own chain is a name', () => {
  assert.equal(macroRef(' MVRVZ ')!.key, 'macro mvrvz'); for (const odd of ['constructor', 'toString', '__proto__', '']) assert.equal(macroRef(odd), null, odd); assert.equal(coinRef('btc')!.key, 'coin BTC close'); assert.equal(coinRef('TOTAL'), null);
});
