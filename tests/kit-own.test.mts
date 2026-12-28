import test from 'node:test';
import assert from 'node:assert/strict';
import { ENTRIES, entryOf } from '../src/app/draw/kit/all.ts';
import { cardOf, countOf, paneCard, pointsFor } from '../src/app/draw/kit/own.ts';
import type { Projection } from '../src/app/draw/geometry.ts';
import { newDrawing, type Anchor, type Drawing } from '../src/app/draw/model.ts';
import { daysOf, envOf, plotOf, walk, when } from './kit-help.mts';

const days = daysOf(walk(1400, 11)), env = envOf(days), pr = plotOf(days, true), t0 = pr.t(0), t1 = pr.t(pr.w);
const own = (kind: Drawing['kind'], points: Anchor[], more: Partial<Drawing> = {}): Drawing => ({ ...newDrawing(kind, points, 1), ...more });

test('every entry with a place finds one in view, with its points on the chart', () => {
  for (const e of ENTRIES) { if (e.btc) continue; const at = pointsFor(e, env, t0, t1); if (!at) { assert.ok(e.kind === 'note' || (e.tool && !e.tool.auto), `${e.id} has no place`); continue; } for (const q of at) assert.ok(Number.isFinite(q.t) && q.p > 0, e.id); }
  assert.equal(pointsFor(entryOf('trend')!, { ...env, days: null }, t0, t1), null);
});

test('the figures of the page’s own kinds are words and numbers, never a hole', () => {
  const p = days.c[700]!, kinds: Drawing[] = [own('level', [{ t: when(700), p }]), own('zone', [{ t: when(600), p: p * 0.9 }, { t: when(800), p: p * 1.1 }]), own('trend', [{ t: when(300), p: days.l[300]! }, { t: when(900), p: days.l[900]! }], { ruler: 'growth', extendRight: true }), own('trend', [{ t: when(300), p: days.l[300]! }, { t: when(900), p: days.l[900]! }]),
    own('channel', [{ t: when(300), p: 500 }, { t: when(900), p: 900 }, { t: when(600), p: 1400 }], { ruler: 'growth' }), own('vline', [{ t: when(500), p }]), own('position', [{ t: when(700), p }, { t: when(700), p: p * 0.8 }, { t: when(900), p: p * 1.6 }]), own('note', [{ t: when(1), p }]), own('trend', [{ t: when(300), p }, { t: when(900), p }], { flat: true, extendRight: false })];
  for (const d of kinds) { const f = cardOf(d, pr, env); if (d.kind !== 'note') assert.ok(f.length >= 3, d.kind); for (const q of f) assert.ok(q.label && q.text && !/NaN|undefined|Infinity|null/.test(q.text), `${d.kind} ${q.label}: ${q.text}`); }
  assert.deepEqual(cardOf(kinds[0]!, pr, { ...env, days: null }), []);
});

test('a level line is asked of the days it runs over alone, and starts at the last turn in view', () => {
  const up = daysOf([...Array.from({ length: 50 }, () => 100), ...Array.from({ length: 50 }, (_, i) => 100 + i)], 0), rows = cardOf(own('trend', [{ t: when(40), p: 105 }, { t: when(59), p: 105 }], { flat: true, extendRight: false }), plotOf(up, false), envOf(up)).map(f => `${f.label}: ${f.text}`.replace(/\u00a0/g, ' '));
  assert.match(rows.find(r => r.startsWith('Above it'))!, /^Above it: 20 % of the days$/); assert.ok(rows.includes('Crossed: 1 time')); assert.match(rows[0]!, /^From the current price: −30 %/);
  const at = pointsFor(entryOf('levelspan')!, env, t0, t1)!; assert.equal(at[0]!.p, at[1]!.p); assert.ok(at[1]!.t > at[0]!.t);
});

test('a position says which of its two prices came first', () => {
  const up = daysOf([...Array.from({ length: 50 }, () => 100), ...Array.from({ length: 50 }, (_, i) => 100 + i)], 0), e = envOf(up), at = (stop: number, target: number): string => cardOf(own('position', [{ t: when(40), p: 100 }, { t: when(40), p: stop }, { t: when(90), p: target }]), plotOf(up, false), e).pop()!.text;
  assert.match(at(90, 120), /^Target after/); assert.match(at(110, 80), /^Stop after/); assert.equal(at(90, 400), 'Neither reached yet');
});

test('a line, a level and a box are counted against luck, also where they end before today', () => {
  const p = days.l[500]!; for (const d of [own('level', [{ t: when(500), p }]), own('trend', [{ t: when(300), p: days.l[300]! }, { t: when(500), p }], { extendRight: false }), own('zone', [{ t: when(480), p: p * 0.95 }, { t: when(520), p: p * 1.05 }])]) { const c = countOf(d, env); assert.ok(c, d.kind); assert.ok(c.at >= 0 && c.at <= c.of && c.low <= c.high); assert.equal(c.from > 500, true); }
  assert.equal(countOf(own('note', [{ t: when(500), p }]), env), null); assert.equal(countOf(own('level', [{ t: when(1399), p }]), env), null);
});

test('the card of a drawing in a pane says its readings, their steps or growth, and how the line stood to a level', () => {
  const data = Float64Array.from({ length: 100 }, (_, i) => i < 10 || i === 99 ? NaN : i < 50 ? 40 : i < 70 ? 80 : 20), say = (v: number): string => `r${v.toFixed(1)}`, plain: Projection = { ...pr, plain: true }, rows = (d: Drawing, at = plain): string[] => paneCard({ ...d, pane: 'rsim' }, at, data, days.from, say).map(f => `${f.label}: ${f.text}`.replace(/\u00a0/g, ' '));
  assert.deepEqual(rows(own('level', [{ t: when(20), p: 70 }])), ['Level: r70.0', 'Above it: 22 % of the days', 'Crossed: 2 times']);
  assert.deepEqual(rows(own('trend', [{ t: when(40), p: 70 }, { t: when(59), p: 70 }], { flat: true })).slice(0, 3), ['Level: r70.0', 'Above it: 50 % of the days', 'Crossed: 1 time']);
  const trend = rows(own('trend', [{ t: when(60), p: 80 }, { t: when(20), p: 40 }], { extendRight: true })); assert.match(trend[0]!, /^From: r40\.0 · /); assert.match(trend[1]!, /^To: r80\.0 · /); assert.equal(trend[2], 'Change: +r40.0'); assert.match(trend[3]!, /^Time: /); assert.equal(trend[4], 'Line today: r118.0', 'the last day with a reading is day 98');
  const grew = rows(own('trend', [{ t: when(20), p: 40 }, { t: when(60), p: 80 }], { ruler: 'growth' }), pr); assert.match(grew[2]!, /^Change: \+100/); assert.match(grew[4]!, /^If extended to today: r15[0-9]/);
  assert.deepEqual(rows(own('vline', [{ t: when(55), p: 1 }])).map(r => r.split(': ')[1]), ['r80.0']); assert.deepEqual(rows(own('vline', [{ t: when(3), p: 1 }])), []); assert.equal(rows(own('note', [{ t: when(20), p: -4 }])).length, 1); for (const r of [...trend, ...grew]) assert.doesNotMatch(r, /\$|NaN/);
});
