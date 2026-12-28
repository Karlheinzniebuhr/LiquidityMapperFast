import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { RUNS_ON, SignalsAhead, TOLD, TOO_ROUGH, UNTOLD, allAhead, evenWay, gainAndLoss, moveOf, pullOf, type Grounds } from '../src/app/macro/ahead.ts';
import { Fan } from '../src/app/macro/ahead-fan.ts';
import { firstDays } from '../src/app/macro/candles.ts';
import { indicator, leansOf, type Input } from '../src/app/macro/catalog.ts';
import { onDays, readChain, readPrices } from '../src/app/macro/data.ts';
import { standing } from '../src/app/macro/math.ts';
import { VOTERS, juryOf } from '../src/app/macro/together.ts';

const json = (path: string): unknown => JSON.parse(readFileSync(`src/app/public/macro/${path}`, 'utf8'));
const days = readPrices(json('prices/BTC.json'))!.days, held = new Map<string, Float64Array>();
const x: Input = { days, chain(id) { let a = held.get(id); if (!a) held.set(id, a = onDays(readChain(json(`chain/${id}.json`))!, days)); return a; } };
const reads = new Map(VOTERS.map(i => [i.id, i.make(x).read])), grounds: Grounds = { days, chain: id => x.chain(id), read: id => reads.get(id) ?? null, cost: null };

test('the ten signals of the price alone: with the closes that came they read what the page read on those days', () => {
  const last = Math.round((Date.UTC(2020, 5, 1) - days.from) / 86_400_000), s = new SignalsAhead(grounds, last, { moves: true, wobble: false }), later = days.c.subarray(last + 1, last + 401), got = s.reads(later);
  for (const id of ['sma200w', 'mayer', 'bmsb', 'golden', 'ma2y', 'picycle', 'rsiw', 'rsim', 'pace']) { const real = reads.get(id)!, mine = got.get(id)!; for (let j = 0; j < later.length; j++) assert.ok(Math.abs(mine[j]! - real[last + 1 + j]!) < 1e-9 * Math.max(1, Math.abs(real[last + 1 + j]!)), `${id} on day ${j + 1}: ${mine[j]} for ${real[last + 1 + j]}`); }
});
test('a place among a signal’s own days so far is what standing says of the whole', () => {
  const last = 4000, s = new SignalsAhead(grounds, last), r = reads.get('mayer')!, whole = standing(r.subarray(0, last + 201)), mine = s.places('mayer', r.subarray(last + 1, last + 201)); for (let j = 0; j < 200; j++) assert.equal(mine[j], whole[last + 1 + j]);
  const way = evenWay(days.c[last]!, 40_000, 120), all = s.places('mayer', s.reads(way).get('mayer')!); assert.equal(s.placeAtEnd('mayer', way), all[119]);
});
test('what is told and what is not', () => {
  assert.equal(TOLD.length + UNTOLD.size, VOTERS.length); for (const id of UNTOLD) assert.ok(indicator(id), id);
  const way = evenWay(100, 200, 4); assert.deepEqual([...way].map(v => Math.round(v * 100) / 100), [118.92, 141.42, 168.18, 200]); assert.deepEqual(gainAndLoss(-3, 0), [0, 3]); const [up, down] = gainAndLoss(1, 2); assert.ok(Math.abs(up - down - 1) < 1e-9 && up > 1 && down > 0);
  const price = new Float64Array(500).fill(10), level = new Float64Array(500).fill(5); for (let i = 1; i < 500; i++) level[i] = level[i - 1]! + 0.01 * (10 - level[i - 1]!); assert.ok(Math.abs(pullOf(level, price, 499) - 0.01) < 1e-9);
});
test('all together on a way: every told signal has a place on every day, and a higher price never lowers the reading', () => {
  const s = new SignalsAhead(grounds, days.n - 1), at = (p: number): number => { const q = allAhead(s, evenWay(days.c[days.n - 1]!, p, 300)); assert.equal(q.read.length, 300); for (const [id, a] of q.places) assert.ok(a.every(v => v >= 0 && v <= 1), id); return q.read[299]!; };
  let was = -1; for (const p of [5_000, 15_000, 40_000, 90_000, 250_000, 900_000]) { const v = at(p); assert.ok(v >= was, `${p}: ${v} after ${was}`); was = v; } assert.ok(was > 0.9);
  assert.deepEqual(firstDays(days, days.n), days);
});
test('another coin’s days to come are read by the ten signals of its price, all of them', () => {
  const eth = readPrices(json('prices/ETH.json'))!.days, mine = juryOf('ETH'), y: Input = { days: eth, chain: () => { throw new Error('no chain of its own'); } }, own = new Map(mine.voters.map(i => [i.id, i.make(y).read])), s = new SignalsAhead({ days: eth, chain: y.chain, read: id => own.get(id) ?? null, cost: null, jury: mine }, eth.n - 1), p = eth.c[eth.n - 1]!; assert.ok(s.whole);
  let was = -1; for (const k of [0.3, 0.7, 1.2, 3, 9]) { const q = allAhead(s, evenWay(p, p * k, 200)); assert.equal(q.places.size, 10); assert.equal(q.votes.length, 1); const v = q.read[199]!; assert.ok(v >= was && v >= 0 && v <= 1, `${k}: ${v} after ${was}`); was = v; } assert.ok(was > 0.8);
  const f = new Fan(s), way = f.to(120, p * 1.6), real = allAhead(s, evenWay(p, p * 1.6, 120)); assert.ok(Math.abs(way.read(120) - real.read[119]!) < 0.02, `${way.read(120)} and ${real.read[119]}`);
});
test('the fan reads a way between two it has followed as the arithmetic would say it, and finds the price for a reading', () => {
  const s = new SignalsAhead(grounds, days.n - 1), f = new Fan(s), p = days.c[days.n - 1]!; assert.ok(s.whole); let worst = 0, far = 0; const off: number[] = [];
  for (const [n, k] of [[1, 1.3], [3, 0.8], [20, 1.13], [47, 0.61], [90, 1.9], [180, 0.42], [240, 3.1], [365, 1.21], [365, 0.3], [500, 5.5], [728, 1.05], [728, 9]] as const) {
    const real = allAhead(s, evenWay(p, p * k, n)), way = f.to(n, p * k); assert.ok(Math.abs(way.closeOn(n) / (p * k) - 1) < 1e-9);
    for (const d of new Set([1, Math.ceil(n / 3), Math.ceil(n / 2), n])) { worst = Math.max(worst, Math.abs(way.read(d) - real.read[d - 1]!)); real.votes.forEach((v, i) => { far = Math.max(far, Math.abs(way.vote(i, d) - v[d - 1]!)); }); for (const id of RUNS_ON) off.push(Math.abs(way.place(id, d) - real.places.get(id)![d - 1]!)); }
    const back = f.priceAt(n, way.read(n)); assert.ok(back !== null && Math.abs(f.to(n, back).read(n) - way.read(n)) < 0.004, `${n} days, ${k} times: ${back}`);
  }
  off.sort((a, b) => a - b); assert.ok(worst < 0.008, `reading off by ${worst}`); assert.ok(far < 0.02, `a family off by ${far}`); assert.ok(off[Math.floor(off.length * 0.99)]! < 0.03, `a row off by ${off[Math.floor(off.length * 0.99)]}, the worst ${off.at(-1)}`);
  assert.ok(Number.isNaN(f.to(30, p).place('sopr', 10)) && Number.isNaN(f.to(30, p).place('nvt', 10))); assert.equal(f.priceAt(90, 1.5), null);
  let n = 0; const all = new Fan(s); while (all.more()) n++; assert.ok(n > 40 && !all.more()); while (f.more()) n--; assert.ok(n > 0, 'the ways asked for are not followed twice');
});
test('a signal alone: the price at which it stands among its lowest or its highest', () => {
  const s = new SignalsAhead(grounds, days.n - 1), p = days.c[days.n - 1]!, on = (id: string, n: number, price: number): number => { const v = s.placeAtEnd(id, evenWay(p, price, n)), all = allAhead(s, evenWay(p, price, n)).places.get(id)![n - 1]!; assert.ok(Math.abs(v - all) < 1e-12, id); return leansOf(id) < 0 ? 1 - v : v; };
  for (const [id, n] of [['mayer', 200], ['mvrv', 120], ['reserve', 30], ['sma200w', 480]] as const) { const under = s.priceAt(id, n, 0.05)!, over = s.priceAt(id, n, 0.95)!; assert.ok(under > 0 && under < over, id); assert.ok(on(id, n, under * 0.997) < 0.05 && on(id, n, under * 1.003) >= 0.05 && on(id, n, over * 0.997) < 0.95 && on(id, n, over * 1.003) >= 0.95, `${id}: ${under} and ${over}`); }
  assert.equal(s.priceAt('mayer', 200, 1.5), null);
});
test('readings that only rounding tells apart count as the same, so a price asked for does not jump from one day to the next', () => {
  const s = new SignalsAhead(grounds, days.n - 1), v = reads.get('bmsb')![days.n - 40]!, flat = Array<number>(300).fill(v), wavy = flat.map((q, i) => q * (1 + (i % 3 - 1) * 2.3e-16)); assert.ok(new Set(wavy).size > 1);
  const a = s.places('bmsb', flat), b = s.places('bmsb', wavy); for (let j = 0; j < 300; j++) assert.ok(Math.abs(a[j]! - b[j]!) < 1e-12, `day ${j + 1}: ${a[j]} and ${b[j]}`);
  // An average of 140 days holds nothing but supposed closes by then: evenly on, its reading is the same every day but for the rounding.
  const on = [360, 361, 362, 363, 364].map(n => s.priceAt('bmsb', n, 0.05)!); for (let i = 1; i < on.length; i++) assert.ok(Math.abs(Math.log(on[i]! / on[i - 1]!)) < 0.03, on.join(' '));
});
test('for one signal the price stands still and goes there at the end, in about the time that gives the nearest such price', () => {
  const way = evenWay(100, 400, 5, 2); assert.deepEqual([...way].map(q => Math.round(q)), [100, 100, 100, 200, 400]); assert.deepEqual([...evenWay(100, 400, 2, 30)].map(q => Math.round(q)), [200, 400], 'no more days than that: evenly from today');
  const s = new SignalsAhead(grounds, days.n - 1), p = days.c[days.n - 1]!, off = (q: number | null): number => q === null ? Infinity : Math.abs(Math.log(q / p));
  for (const [id, level] of [['bmsb', 0.05], ['golden', 0.05], ['mayer', 0.95], ['sth', 0.95], ['picycle', 0.95]] as const) { const mine = off(s.priceAt(id, 365, level, moveOf(id))); for (const over of [30, 90, 180, 365]) assert.ok(mine <= off(s.priceAt(id, 365, level, over)) + 0.12, `${id}: ${mine} and in ${over} days ${off(s.priceAt(id, 365, level, over))}`); }
  // From half a year out the price asked for hardly moves any more: the average has come to the price that stands still.
  const far = [200, 365, 728].map(n => s.priceAt('bmsb', n, 0.05, 30)!); assert.ok(Math.max(...far) / Math.min(...far) < 1.02, far.join(' ')); assert.ok(far[0]! > p * 0.4, `${far[0]} for ${p}`);
});
test('the fan follows a way that stands still first over its last days alone, and says of the rest what standing still says', () => {
  const s = new SignalsAhead(grounds, days.n - 1), f = new Fan(s), p = days.c[days.n - 1]!, real = allAhead(s, evenWay(p, p * 0.6, 200, 30)), way = f.late(200, p * 0.6, 30), still = f.to(200, p); assert.equal(way.hold, 170); assert.equal(f.late(200, p * 0.6, 30), way, 'followed once');
  for (const d of [1, 60, 170, 171, 185, 200]) { assert.ok(Math.abs(way.read(d) - real.read[d - 1]!) < 1e-6, `day ${d}: ${way.read(d)} for ${real.read[d - 1]}`); for (const id of RUNS_ON) { const v = real.places.get(id)![d - 1]!; assert.ok(Math.abs(way.place(id, d) - (leansOf(id) < 0 ? 1 - v : v)) < 1e-6, `${id} on day ${d}`); } real.votes.forEach((v, i) => assert.ok(Math.abs(way.vote(i, d) - v[d - 1]!) < 1e-6)); if (d <= 170) assert.equal(way.read(d), still.read(d)); }
  assert.equal(way.closeOn(170), p); assert.ok(Math.abs(way.closeOn(200) / (p * 0.6) - 1) < 1e-12); assert.ok(Math.abs(way.closeOn(185) / (p * Math.sqrt(0.6)) - 1) < 1e-12); const short = f.late(20, p * 0.9, 30); assert.equal(short.hold, 0); assert.equal(short.read(20), f.to(20, p * 0.9).read(20)); assert.ok(Number.isNaN(way.place('sopr', 200)));
});
test('a reading asked for is given on every day to come: evenly while that takes no more than a cycle has, then by standing still first, without a jump between the two', () => {
  const s = new SignalsAhead(grounds, days.n - 1), f = new Fan(s), p = days.c[days.n - 1]!, reads_ = (n: number, a: { price: number; over?: number }): number => (a.over ? f.late(n, a.price, a.over) : f.to(n, a.price)).read(n);
  for (const n of [100, 365, 749, 1045, 1461]) {
    const [least, most] = f.ends(n); assert.ok(least < 0.05 && most > 0.93, `${n} days: ${least} to ${most}`); let price = 0, over = n;
    for (let v = 0.36; v <= 0.92; v += 0.02) {
      const a = f.wayFor(n, v), got = reads_(n, a); assert.ok(Math.abs(got - v) < 0.01, `${v.toFixed(2)} in ${n} days: ${got}`); assert.ok(a.price >= price * 0.999 && (a.over ?? n) <= over, `${v}`); if (a.over) assert.ok(a.price > p * 7.99); else assert.ok(a.price < p * 8.01);
      if (price && a.price < p * 7.9) assert.ok(a.price / price < 1.6, `${v} in ${n} days: ${price} to ${a.price}`); price = a.price; over = a.over ?? n;
    }
    for (const v of [0.2, 0.1, 0.05]) { const a = f.wayFor(n, v); assert.ok(Math.abs(reads_(n, a) - v) < 0.012, `${v} in ${n} days: ${reads_(n, a)}`); }
  }
  assert.equal(f.wayFor(30, 0.9).over, undefined, 'so near it can only go evenly');
});
test('what runs on is what past days allowed', () => { assert.equal(RUNS_ON.size, 27); for (const id of [...UNTOLD, ...TOO_ROUGH]) assert.ok(!RUNS_ON.has(id), id); });
