// One coin divided by another: the days both have, prices that are truly one over the other, wicks that hold the body, and how the prices are written then.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DAY } from '../src/app/macro/candles.ts';
import { readPrices, type PriceFile } from '../src/app/macro/data.ts';
import { axisPrice, barePrice, countIn, levelPrice, macroPrice } from '../src/app/macro/dates.ts';
import { divided, pairFile } from '../src/app/macro/pair.ts';

const held = (coin: string): PriceFile => readPrices(JSON.parse(readFileSync(`src/app/public/macro/prices/${coin}.json`, 'utf8')))!, a = held('ETH'), b = held('BTC');

test('a pair has the days both coins have, and each open and close is one over the other', () => {
  const d = divided(a.days, b.days), end = Math.min(a.days.from + a.days.n * DAY, b.days.from + b.days.n * DAY); assert.equal(d.from, a.days.from); assert.equal(d.from + d.n * DAY, end); for (const q of [d.o, d.h, d.l, d.c, d.v]) assert.equal(q.length, d.n);
  const j = Math.round((d.from - b.days.from) / DAY); for (let i = 0; i < d.n; i++) { assert.equal(d.o[i], a.days.o[i]! / b.days.o[j + i]!); assert.equal(d.c[i], a.days.c[i]! / b.days.c[j + i]!); assert.ok(d.h[i]! >= Math.max(d.o[i]!, d.c[i]!) && d.l[i]! <= Math.min(d.o[i]!, d.c[i]!) && d.l[i]! > 0); }
});
test('turned round it is one over what it was, its highs the lows', () => {
  const d = divided(a.days, b.days), e = divided(b.days, a.days); assert.equal(e.n, d.n); for (let i = 0; i < d.n; i += 7) { assert.ok(Math.abs(e.c[i]! * d.c[i]! - 1) < 1e-12); assert.ok(Math.abs(e.h[i]! * d.l[i]! - 1) < 1e-12); }
});
test('its sources are those that reach into its days, and coins without a day in common have no pair', () => {
  const f = pairFile(a, b)!; assert.equal(f.coin, 'ETH/BTC'); assert.equal(f.days.from, a.days.from); const names = new Set(f.parts.map(p => p.name)); assert.ok(names.has('Binance') && names.has('Bitstamp') && !names.has('On-chain estimate')); assert.ok(f.parts.every((p, i) => p.from >= f.days.from && (!i || p.from >= f.parts[i - 1]!.from)));
  const cut = (f: PriceFile, from: number, n: number): PriceFile => ({ ...f, days: { from: f.days.from + from * DAY, n, o: f.days.o.slice(from, from + n), h: f.days.h.slice(from, from + n), l: f.days.l.slice(from, from + n), c: f.days.c.slice(from, from + n), v: f.days.v.slice(from, from + n) } }); assert.equal(pairFile(a, cut(b, 0, 300)), null);
});
test('prices are written in what they are counted in; far under a bitcoin in its hundred-millionths', () => {
  try {
    assert.equal(macroPrice(68789), '$68,789'); assert.equal(levelPrice(20000), '$20K'); countIn('BTC', 0.035); assert.equal(macroPrice(0.0352), '0.0352\u00a0BTC'); assert.equal(barePrice(0.0352), '0.0352'); assert.equal(axisPrice(0.035), '0.035'); assert.equal(levelPrice(0.035), '0.035');
    countIn('BTC', 1.04e-6); assert.equal(macroPrice(1.04e-6), '104.0\u00a0sats'); assert.equal(axisPrice(1e-6), '100'); assert.equal(macroPrice(NaN), '–'); countIn('ETH', 0.00002); assert.equal(macroPrice(0.0000271), '0.0000271\u00a0ETH'); assert.equal(axisPrice(0.00002), '0.00002');
  } finally { countIn(null); } assert.equal(macroPrice(0.07), '$0.0700');
});
