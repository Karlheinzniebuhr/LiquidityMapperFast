// What kind of day a day is for a line (macro/ways.ts): crossed, back at it, or so long after; and which earlier days were of the same kind, by what was known on each.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LEAD, STAYS, Ways, otherSide, type Way } from '../src/app/macro/ways.ts';

/** A reading that goes one step up or down a day about a course written as [height, days]: its usual move is 1, so near its line at 0 is within 2 and clear of it past 4. */
const course = (...runs: [number, number][]): Float64Array => { const at = runs.flatMap(([h, n]) => Array.from({ length: n }, () => h)); return Float64Array.from(at, (h, i) => h + (i % 2 ? 0.5 : -0.5)); };
const ways = (r: Float64Array, n = r.length, log = false): Ways => new Ways(i => r[i]!, () => 0, n, log);
const cross = (side: 'below' | 'above'): Way => ({ kind: 'cross', side, days: 0 }), back = (side: 'below' | 'above'): Way => ({ kind: 'back', side, days: 0 });
const days = (w: Ways, way: Way, least = 5): string => w.times(way, least).map(q => `${q.day}(${q.stay})`).join(' ');

test('it crossed on the first day on the other side, and what it had been on before is how long that had lasted', () => {
  const w = ways(course([10, 200], [-10, 40], [10, 7], [-10, 3], [10, 60], [-10, 12])); assert.equal(days(w, cross('below')), '200(200) 247(7) 310(60)'); assert.equal(days(w, cross('above')), '240(40)', 'three days are a flicker'); assert.equal(days(w, cross('above'), 1), '240(40) 250(3)');
  assert.equal(days(w, cross('below'), 30), '200(200) 310(60)'); assert.deepEqual([...STAYS], [5, 10, 20, 30]); assert.equal(otherSide('below'), 'above');
  assert.equal(days(ways(course([10, 100], [-10, 60], [10, 60])), cross('below')), '', 'the first half year of a price has none'); assert.equal(LEAD, 180);
});

test('it came back on the first day near it again, or across it, once it had been clear of it; one that turned round there counts too', () => {
  const w = ways(course([10, 200], [-10, 40], [-1, 3], [-10, 30], [10, 50])); assert.equal(days(w, back('below')), '240(41) 273(73)', 'on day 240 nobody could know that it would turn round'); assert.equal(days(w, back('above')), '200(200)', 'straight through is back at it as well');
  // Between near and clear nothing happens: it must first have been far.
  assert.equal(days(ways(course([10, 200], [-3, 40], [-1, 5], [-3, 20], [10, 10])), back('below')), '', 'never clear of it'); assert.equal(days(ways(course([10, 200], [-10, 40], [-1, 5], [-3, 20], [-1, 5], [10, 10])), back('below')), '240(41)', 'nor twice without leaving again');
});

test('every day is told by what was known on it: cut there, the same, and nothing that came later changes it', () => {
  const r = course([10, 200], [-10, 40], [-1, 3], [-10, 30], [3, 12], [-10, 25], [10, 40], [1, 6], [10, 20]), all = ways(r);
  for (let n = 190; n <= r.length; n++) { const w = ways(r, n); for (const way of [cross('below'), cross('above'), back('below'), back('above')]) assert.equal(days(w, way), all.times(way, 5).filter(q => q.day < n).map(q => `${q.day}(${q.stay})`).join(' '), `${way.kind} ${way.side}, cut at ${n}`); assert.deepEqual(w.on(n - 1), all.on(n - 1), `day ${n - 1}`); }
});

test('a day is the kind it was itself: the day it crossed, back at it until it is clear of it again, or so many days after', () => {
  const w = ways(course([10, 200], [-10, 40], [-1, 6], [-10, 10], [10, 30])), on = (d: number): string => { const q = w.on(d); return q ? `${q.kind} ${q.side} ${q.days}` : ''; };
  assert.equal(on(150), '', 'it had never crossed by then'); assert.equal(on(200), 'cross below 0'); assert.equal(on(223), 'days below 23'); assert.equal(on(240), 'back below 0'); assert.equal(on(244), 'back below 0', 'still at it'); assert.equal(on(246), 'days below 46', 'gone again'); assert.equal(on(256), 'cross above 0'); assert.equal(on(260), 'days above 4');
  assert.equal(w.stayOn('below', 244), 45); assert.equal(w.stayOn('above', 244), 200, 'the last time it was there'); assert.deepEqual([w.stay(back('below'), 244), w.stay(cross('above'), 214), w.stay(cross('above'), 202)], [30, 10, 5]);
});

test('a day is no earlier time of its own: the crossing its stay began with is told apart, and the way back it is part of', () => {
  const w = ways(course([10, 200], [-10, 40], [-1, 6], [-10, 10], [10, 30])); assert.deepEqual([200, 230, 244, 256, 270].map(d => w.mine(cross('below'), d)), [200, 200, 200, -1, -1], 'once it is through, that stay is an earlier time'); assert.deepEqual([230, 240, 244, 246, 256].map(d => w.mine(back('below'), d)), [-1, 240, 240, -1, -1]); assert.equal(w.mine(cross('above'), 270), 256); assert.equal(w.mine({ kind: 'days', side: 'below', days: 30 }, 230), -1);
  assert.deepEqual([w.behind('below', 244), w.behind('below', 258), w.behind('above', 150)], [45, 56, 151], 'up to a day, on that side alone');
});

test('so many days after: the others as many days after they had crossed, where they were still on that side, or on it again', () => {
  const w = ways(course([10, 200], [-10, 40], [10, 40], [-10, 12], [10, 40], [-10, 30], [10, 3], [-10, 10])); assert.equal(days(w, { kind: 'days', side: 'below', days: 20 }), '220(200) 352(40)', 'the one of twelve days was over by then'); assert.equal(days(w, { kind: 'days', side: 'below', days: 31 }), '231(200)', 'on that very day it was above'); assert.equal(days(w, { kind: 'days', side: 'below', days: 35 }), '235(200) 367(40)');
  assert.deepEqual(w.on(370), { kind: 'days', side: 'below', days: 38 }, 'three days back are no new beginning');
});

test('a press where many days lie on a pixel is meant for the nearest on which it crossed or came back', () => {
  const w = ways(course([10, 200], [-10, 40], [-1, 6], [-10, 10], [10, 30])); assert.equal(w.near(203, 5), 200); assert.equal(w.near(236, 5), 240); assert.equal(w.near(220, 5), 220); assert.equal(w.near(203, 2), 203);
});

test('what doubles is as far as what halves where that is asked, and a day without a reading is passed over', () => {
  const r = Float64Array.from(course([10, 200], [-10, 40], [-1, 6], [10, 5]), v => Math.exp(v / 50)), w = new Ways(i => r[i]!, () => 1, r.length, true); assert.equal(days(w, back('below')), '240(41)');
  const gaps = course([10, 200], [-10, 40], [10, 5]); for (let i = 210; i < 216; i++) gaps[i] = NaN; assert.equal(days(ways(gaps), cross('above')), '240(34)'); assert.deepEqual(ways(new Float64Array(300).fill(NaN)).on(299), null); assert.equal(days(ways(new Float64Array(300)), cross('below')), '');
});
