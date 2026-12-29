// A person's scripts on Macro's days: what a run is given and what of its answer is drawn. Nothing read before its day, a chart cut at a day of the past
// answered as on that day, volumes in coins, other coins and the view's own histories by date, and shapes thinned without losing what stood out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { runScript } from '../src/app/script/lang/engine.ts';
import { analyze, dailyWith } from '../src/app/script/lang/analysis.ts';
import { examples } from '../src/app/script/examples.ts';
import { coinRef, macroRef, type DailyRef } from '../src/app/script/daily.ts';
import type { PlotOut, ScriptResult } from '../src/app/script/protocol.ts';
import { groupOf, thinned, timesEach } from '../src/app/script/thin.ts';
import { DAY, type Days } from '../src/app/macro/candles.ts';
import { inputsOf, lacking, mainOf, mainScale, MOST_LINES, onTheseDays, priceLines, scriptOf, stripId, upTo } from '../src/app/macro/script-days.ts';

const N = 900, FROM = Date.UTC(2020, 0, 1), THEME = { dark: true, background: '#000', text: '#fff', up: '#0f0', down: '#f00' };
function wander(seed: number, at: number): Float64Array { let s = seed; const rnd = (): number => (s = (s * 16807) % 2147483647) / 2147483647; let p = at; return Float64Array.from({ length: N }, () => p *= 1 + (rnd() - 0.495) * 0.05); }
function days(seed = 7, at = 8000, from = FROM): Days { const c = wander(seed, at), o = c.map((v, i) => i ? c[i - 1]! : v); return { from, n: N, o, h: c.map((v, i) => Math.max(v, o[i]!) * 1.01), l: c.map((v, i) => Math.min(v, o[i]!) * 0.99), c, v: c.map((v, i) => v * (100 + i % 7)) } as Days; }
const BTC = days(), ok = (r: ScriptResult): Extract<ScriptResult, { ok: true }> => { assert.ok(r.ok, r.ok ? '' : JSON.stringify(r.error)); return r; };
/** Every history a source reads, made up, one a name. */
function histories(source: string): Map<string, Float64Array> { let k = 11; return new Map([...dailyWith(analyze(source), {})].map(([key, ref]: [string, DailyRef]) => [key, ref.of === 'coin' ? wander(++k, 100) : wander(++k, 1).map(v => v * (/^(?:realized|bmsb|lth|sth|wma|power|picycle)/.test(ref.name) ? 7000 : 1))])); }
const run = (source: string, n = N, of: Days = BTC, daily: ReadonlyMap<string, ArrayLike<number> | null> = histories(source), now = FROM + N * DAY + 1): Extract<ScriptResult, { ok: true }> => ok(runScript('x', source, {}, inputsOf({ days: of, n, coin: 'BTC', now, theme: THEME, traded: true }, daily)));
const same = (a: ScriptResult, b: ScriptResult, why: string): void => { const flat = (r: ScriptResult): unknown => { const q = ok(r); return [q.plots.map(p => [p.title, p.kind, Object.entries(p.fields).map(([k, f]) => [k, [...f].map(String)]), p.colors, p.texts ?? null]), q.table ?? null]; }; assert.deepEqual(flat(a), flat(b), why); };
const DAILY = examples().filter(e => e.daily);

test('nothing is read before its day: a chart cut at any day answers as if the days after it did not exist, whatever they hold', () => {
  assert.equal(DAILY.length, 6);
  for (const ex of DAILY) {
    const daily = histories(ex.source);
    for (const n of [200, 431, 700]) {
      const cut = (a: Float64Array, end: number): Float64Array => a.map((v, i) => i < n ? v : end), poison = (end: number): Days => ({ ...BTC, o: cut(BTC.o as Float64Array, end), h: cut(BTC.h as Float64Array, end), l: cut(BTC.l as Float64Array, end), c: cut(BTC.c as Float64Array, end), v: cut(BTC.v as Float64Array, end) }) as Days;
      const first = { ...BTC, n, o: BTC.o.slice(0, n), h: BTC.h.slice(0, n), l: BTC.l.slice(0, n), c: BTC.c.slice(0, n), v: BTC.v.slice(0, n) } as Days, then = run(ex.source, n, first, new Map([...daily].map(([k, a]) => [k, a.slice(0, n)])));
      for (const end of [1e12, NaN, 1e-9]) same(run(ex.source, n, poison(end), new Map([...daily].map(([k, a]) => [k, cut(a, end)]))), then, `${ex.name}, ${n} days, ${end} after them`);
    }
  }
});

test('the Compass plan buys on the Mondays of its zones, each of its plans for the same sum, and counts what every Monday cost beside them', () => {
  const plan = examples().find(e => e.key === 'compass-plan')!, monday = (i: number): boolean => new Date(FROM + i * DAY).getUTCDay() === 1, zones = Float64Array.from({ length: N }, (_, i) => i < 100 ? NaN : i < 300 ? 3 : i < 400 ? 1 : i < 420 ? 0 : 2);
  const ran = run(plan.source, N, BTC, new Map([['macro compasszone', zones]])), on = (from: number, to: number): number[] => Array.from({ length: to - from }, (_, k) => from + k).filter(monday), cost = (all: number[]): number => all.length / all.reduce((sum, i) => sum + 1 / BTC.c[i]!, 0);
  const row = (name: string): string[] => ran.table!.rows.find(r => r[0]!.text === name)!.slice(1).map(q => q.text), value = on(300, 420), deep = on(400, 420), all = on(0, N - 1); assert.deepEqual(row('Weeks bought').map(Number), [value.length, deep.length, all.length]);
  const last = (title: string): number => ran.plots.find(p => p.title === title)!.fields.value![N - 1]!; for (const [title, days] of [['Average cost, Value or lower', value], ['Average cost, Deep value', deep], ['Average cost, every week', all]] as const) assert.ok(Math.abs(last(title) / cost(days) - 1) < 1e-9, title);
  const drawn = (title: string): number => { const p = ran.plots.find(q => q.title === title)!; return [...Object.values(p.fields)[0]!].filter(Number.isFinite).length; }; assert.deepEqual([drawn('Bought in Value'), drawn('Bought in Deep value')], [value.length - deep.length, deep.length], 'one dot a week');
});

test('a planted spike shows on its own day and not on the day before', () => {
  const at = 500, daily = new Map([['macro mvrvz', Float64Array.from({ length: N }, (_, i) => i === at ? 99 : 1)]]), v = run('line(macro("mvrvz"))', N, BTC, daily).plots[0]!.fields.value!;
  assert.deepEqual([v[at - 1], v[at], v[at + 1]], [1, 99, 1]);
});

test('of an answer made from more days, the part up to a day is that day’s own, and what knew the rest is left out', () => {
  const source = 'line(sma($price.close, 20), title=A)\nhistogram($price.close - $price.open, title=B)\nlevel($price.close)\nmark($price.close > 9000 ? $price.close : NaN, text="x")', n = 400, whole = run(source), cut = upTo(whole, N, n), own = run(source, n);
  for (const p of cut.plots) { const q = own.plots.find(o => o.title === p.title && o.kind === p.kind)!; for (const f of Object.keys(p.fields)) assert.deepEqual([...p.fields[f]!].map(String), [...q.fields[f]!].map(String), `${p.kind} ${p.title}`); }
  assert.ok(!cut.plots.some(p => p.kind === 'level')); assert.equal(cut.table, undefined); assert.equal(upTo(whole, N, N), whole); assert.equal(upTo(whole, N, N + 1), whole);
});

test('volume is in coins as everywhere in scripts, and not known of a ratio; who bought is not known at all, never nought', () => {
  const v = run('line($price.volume)').plots[0]!.fields.value!; assert.ok(Math.abs(v[10]! - 103) < 1e-9, `${v[10]}`);
  const none = ok(runScript('x', 'line($price.volume)\nline(vbuy)', {}, inputsOf({ days: BTC, n: N, coin: 'ETH/BTC', now: 0, theme: THEME, traded: false }, new Map()))); assert.ok(none.plots.every(p => p.fields.value!.every(Number.isNaN)));
});

test('the day under way is the forming one, also where the chart is cut before it', () => {
  const made = (n: number, now: number) => inputsOf({ days: BTC, n, coin: 'BTC', now, theme: THEME, traded: true }, new Map()).forming;
  assert.equal(made(N, FROM + (N - 1) * DAY + 5), true); assert.equal(made(N, FROM + N * DAY), false); assert.equal(made(400, FROM + (N - 1) * DAY + 5), false);
});

test('another coin’s days lie on this chart’s by date, those it does not have left open', () => {
  const eth = days(3, 200, FROM + 100 * DAY), on = onTheseDays(eth.c, eth.from, BTC); assert.equal(on.length, N); assert.ok(on.slice(0, 100).every(Number.isNaN)); assert.equal(on[100], eth.c[0]); assert.equal(on[N - 1], eth.c[N - 101]);
  const older = onTheseDays(eth.c, FROM - 50 * DAY, BTC); assert.equal(older[0], eth.c[50]); assert.ok(Number.isNaN(older[N - 1]!));
  const refs = new Map<string, DailyRef>([['a', macroRef('mvrvz')!], ['b', macroRef('rsiw')!], ['c', coinRef('SOL', 'close') as DailyRef]]); assert.deepEqual(lacking(refs, r => r.of === 'coin' || r.name === 'rsiw'), ['mvrvz']);
});

test('what a strip is read by is the first plot that moves, on its own scale; of lines over the price the first few are named', () => {
  const r = run('line(70)\nline(rsi_ = sma($price.close, 5) / 100)\nmark(NaN)'.replace('rsi_ = ', '')), main = mainOf(r.plots)!; assert.notEqual(main, r.plots[0], 'a line at 70 says nothing of a day'); assert.equal(mainScale(r.plots, {})!.plots.length >= 2, true);
  assert.equal(mainOf(run('histogram($price.close - $price.open, title=A)\nline(sma($price.close, 3), title=B)').plots)!.title, 'B', 'a line before bars'); assert.equal(mainOf(run('histogram($price.close - $price.open, title=A)').plots)!.title, 'A');
  assert.equal(mainOf(run('line(70)').plots), null); assert.equal(mainScale([], {}), null);
  const ribbon = run(Array.from({ length: 12 }, (_, k) => `line(sma($price.close, ${k + 2}))`).join('\n')); assert.equal(priceLines(ribbon.plots, {}).length, MOST_LINES);
  assert.equal(scriptOf(`${stripId('ex-vwap-1')}|2`), 'ex-vwap-1'); assert.equal(scriptOf('mvrvz'), null);
});

test('thinned to a shape a pixel: a line keeps its newest value, a histogram its furthest, a candle its whole reach; groups stand still', () => {
  const plot = (kind: PlotOut['kind'], fields: Record<string, number[]>): PlotOut => ({ kind, title: '', style: {}, colors: null, fields: Object.fromEntries(Object.entries(fields).map(([k, v]) => [k, Float64Array.from(v)])) }) as unknown as PlotOut;
  assert.equal(groupOf(3), 1); assert.equal(groupOf(0.4), 3);
  assert.deepEqual([...thinned(plot('line', { value: [1, 2, 3, 4, 5, 6, 7] }), 3).fields.value!], [3, 6, 7]); assert.deepEqual([...thinned(plot('line', { value: [1, 2, NaN, NaN, NaN, NaN] }), 3).fields.value!].map(String), ['2', 'NaN']);
  assert.deepEqual([...thinned(plot('histogram', { value: [1, -9, 3, 0, 2, 1] }), 3).fields.value!], [-9, 2]);
  const c = thinned(plot('candlestick', { open: [5, 6, 7], high: [9, 20, 8], low: [4, 5, 1], close: [6, 7, 2] }), 3).fields; assert.deepEqual([c.open![0], c.high![0], c.low![0], c.close![0]], [5, 20, 1, 2]);
  const m = plot('mark', { value: [1, 2, 3] }); assert.equal(thinned(m, 3), m); const l = plot('line', { value: [1, 2, 3, 4] }); assert.equal(thinned(l, 2), thinned(l, 2), 'made once'); assert.deepEqual([...timesEach(l, i => i).fields.value!], [0, 2, 6, 12]);
});
