import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { FOOT_W, UPRIGHT_MIN_W, captionKeepOut, laneNames, namesAtFoot, packUpright, pinnedCaptions, placeCaptions } from '../src/app/liq-split.ts';
import { captionPlace, stripeLanes } from '../src/app/liq-levels.ts';

const H = 20, TOP = 8, RIGHT = 298;

test('a phone\'s caption plates: right-aligned at the plot\'s edge in the lanes\' order, a row more where a row is full', () => {
  // Two that fit one row: side by side, the last ending at the edge, one height.
  assert.deepEqual(pinnedCaptions([{ w: 100 }, { w: 120 }], [], TOP, H, RIGHT), [{ x: 74, y: TOP }, { x: 178, y: TOP }]);
  // Take profits and Liq + stops, each about half the plot: two rows, the take profits' (the lane by the live edge) first.
  assert.deepEqual(pinnedCaptions([{ w: 150 }, { w: 160 }], [], TOP, H, RIGHT), [{ x: 148, y: TOP }, { x: 138, y: TOP + H + 2 }]);
  // The out-of-date line starts a row of its own under the titles.
  assert.deepEqual(pinnedCaptions([{ w: 60 }, { w: 70, row: true }], [], TOP, H, RIGHT), [{ x: 238, y: TOP }, { x: 228, y: TOP + H + 2 }]);
  // Wider than the plot: from the left edge (the words end in "…" there).
  assert.deepEqual(pinnedCaptions([{ w: 400 }], [], TOP, H, RIGHT), [{ x: 2, y: TOP }]);
});

test('each row stands clear of the legend, the note under it and the corner tools, and none past the plot\'s foot', () => {
  const keep = captionKeepOut({ corner: { x0: 250, y0: 0, x1: 298, y1: 34 }, legend: { right: 180, bottom: 60 }, note: { x0: 6, x1: 280, top: 70, bottom: 100 } });
  const [tp, ls] = pinnedCaptions([{ w: 150 }, { w: 160 }], keep, TOP, H, RIGHT);
  assert.deepEqual(tp, { x: 148, y: 103 }, 'under the note (3 px), which runs under the legend');
  assert.deepEqual(ls, { x: 138, y: 125 });
  // A narrow plate right of the legend and the note stands under the corner tools.
  assert.deepEqual(pinnedCaptions([{ w: 14 }], keep, TOP, H, RIGHT), [{ x: 284, y: 38 }]);
  // No room above the foot: left out, and every one after it.
  assert.deepEqual(pinnedCaptions([{ w: 150 }, { w: 160 }], keep, TOP, H, RIGHT, 130), [{ x: 148, y: 103 }, null]);
});

test('panning moves the live edge and the lanes; pinned plates stay where they are, the old placement slid and jumped (Karl, 2026-11-29)', () => {
  const keep = captionKeepOut({ corner: { x0: 250, y0: 0, x1: 298, y1: 34 }, legend: { right: 180, bottom: 60 }, note: { x0: 6, x1: 280, top: 70, bottom: 100 } });
  const widths = [150, 160], old = new Set<string>(), pinned = new Set<string>();
  for (let x0 = 120; x0 <= 290; x0 += 5) {
    const lanes = stripeLanes(x0, 300, true), along = [lanes.takes!, lanes.levels].map((lane, i) => captionPlace(lane, widths[i]!));
    const ys = placeCaptions(along, keep, TOP, H, 600);
    old.add(JSON.stringify(along.map((a, i) => [a.x, ys[i]])));
    pinned.add(JSON.stringify(pinnedCaptions(widths.map(w => ({ w })), keep, TOP, H, RIGHT, 600)));
  }
  assert.ok(old.size > 10, `the old placement took ${old.size} places over the sweep`);
  assert.equal(pinned.size, 1, 'one place for every live edge');
});

test('the map names the lanes of a phone upright, pins its plates where the plot is too low for that, and the corner tools follow only the lanes there', () => {
  const pane = fs.readFileSync('src/app/panes/heat-pane.ts', 'utf8');
  assert.match(pane, /const small = narrow \|\| isPhone\(\), /);
  assert.match(pane, /const step = own \|\| low \? 'own' : small \? 'upright' : laneNamesStep\(/);
  assert.match(pane, /this\.#liqPinned = small \|\| /);
  assert.match(pane, /const spots = pinnedCaptions\(\[\.\.\.plates\.map\(pl => \(\{ w: pl\.w \}\)\), \.\.\.warns\.map\(\(wn, i\) => \(\{ w: wn\.w, row: i === 0 \}\)\)\]/);
  assert.match(pane, /\(this\.#liqPinned \? \[\] : this\.#liqPlates \?\? \[\]\)\.map\(pl => pl\.x\)/);
  assert.match(pane, /\} else ys = placeCaptions\(\[\.\.\.plates, \.\.\.warns\], keep, plateTop\(look\), PLATE_H, this\.plotH\);/, 'the desktop keeps its rows');
});

test('a phone\'s upright names: over their lanes where these hold them, else side by side in the lanes\' order, every one of them on the plot (Karl, 2026-12-22)', () => {
  const lanes = (from: number, w: number, n: number) => Array.from({ length: n }, (_, i) => ({ lane: { x0: from + i * w, x1: from + (i + 1) * w } }));
  // Lanes with room: each name at the right of its own.
  for (const [i, s] of packUpright(lanes(180, 40, 3), 300, FOOT_W).entries()) assert.deepEqual(s, { x0: 180 + i * 40 + 40 - FOOT_W, x1: 180 + i * 40 + 40 });
  // The stripe a phone opens with (24 px): two to four names, none over another, none off the plot.
  for (const n of [1, 2, 3, 4]) for (let from = 40; from <= 298; from += 3) {
    const spots = packUpright(lanes(from, 24 / n, n), 300, H);
    spots.forEach((s, i) => {
      assert.ok(s.x1 - s.x0 >= UPRIGHT_MIN_W && s.x1 <= 300 && s.x0 >= 0, `${n} from ${from}: ${JSON.stringify(s)}`);
      if (i) assert.ok(s.x0 > spots[i - 1]!.x1, `${n} from ${from}: in order, apart`);
    });
  }
  // Lanes thinner than a line of words: a wide map leaves the names out, a phone has every one of them, on one foot.
  const items = lanes(276, 6, 4).map((l, i) => ({ ...l, group: `g${i}`, dashed: i === 0, old: false, need: 90, tall: 90, groupW: 40, kindW: 30 }));
  const o = { keepOut: [], top: TOP, right: 300, bottom: 500, oldW: 60 };
  assert.equal(laneNames('upright', items, { ...o, h: H }).plates.length, 0);
  assert.deepEqual(namesAtFoot(items, o).plates.map(p => [p.item, p.says, p.y, p.h]), [0, 1, 2, 3].map(i => [i, 'whole', 410, 90]));
});

const named = (talls: number[], from = 180, w = 40, old = false) => talls.map((tall, i) => ({ lane: { x0: from + i * w, x1: from + (i + 1) * w }, group: `g${i}`, dashed: false, old, need: 90, tall, groupW: 40, kindW: 30 }));
test('a phone\'s names stand on the plot\'s foot, at the right of their lanes, and over whatever lies there', () => {
  const o = { keepOut: [], top: TOP, right: 300, bottom: 600, oldW: 60 }, { y, plates } = namesAtFoot(named([80, 50, 52]), o);
  assert.equal(y, 600); assert.deepEqual(plates.map(p => [p.x + p.w, p.y + p.h, p.h]), [[220, 600, 80], [260, 600, 50], [300, 600, 52]], 'one foot, words of any length');
  // The Live key under the last lane, or the switch of the layers under the first: all of them over it, on one foot still.
  for (const key of [{ x0: 262, y0: 570, x1: 296, y1: Infinity }, { x0: 0, y0: 584, x1: 190, y1: Infinity }]) { const at = namesAtFoot(named([80, 50, 52]), { ...o, keepOut: [key] }); assert.equal(at.y, key.y0 - 2); assert.ok(at.plates.every(p => p.y + p.h === at.y)); }
  assert.equal(namesAtFoot(named([80, 50, 52]), { ...o, keepOut: [{ x0: 0, y0: 584, x1: 170, y1: Infinity }] }).y, 600, 'a switch that ends left of the lanes is no matter');
  // The name of the volume strip crosses the first lane too close to the foot for the longest name: they stand over it.
  assert.equal(namesAtFoot(named([80, 50, 52]), { ...o, keepOut: [{ x0: 150, y0: 540, x1: 210, y1: 552 }] }).y, 538);
});

test('no room for the whole of them: cut to what can be read, else left out; an out-of-date lane says so under its name', () => {
  const o = { top: TOP, right: 300, bottom: 200, oldW: 60 }, legend = (y1: number) => [{ x0: -Infinity, y0: -Infinity, x1: 290, y1 }];
  const cut = namesAtFoot(named([90, 50, 52]), { ...o, keepOut: legend(140) }).plates;
  assert.deepEqual(cut.map(p => [p.y, p.h]), [[140, 60], [150, 50], [148, 52]]);
  assert.deepEqual(namesAtFoot(named([90, 50, 52]), { ...o, keepOut: legend(175) }).plates, []);
  const old = namesAtFoot(named([80], 260, 40, true), { ...o, bottom: 600, keepOut: [] }).plates;
  assert.deepEqual(old.map(p => [p.says, p.y, p.h]), [['whole', 458, 80], ['old', 540, 60]]);
});

test('while a hand moves the map the names keep their foot and their place in the lane, wider or narrower; they settle once it lets go', () => {
  const o = { keepOut: [], top: TOP, right: 400, bottom: 600, oldW: 60 }, half = (lane: { x0: number; x1: number }) => { const x1 = Math.round((lane.x0 + lane.x1) / 2); return { x0: x1 - FOOT_W, x1 }; };
  const first = namesAtFoot(named([80, 50], 200, 50), { ...o, room: half });
  assert.deepEqual(first.plates.map(p => p.x + p.w), [225, 275]); assert.deepEqual(first.off, [0.5, 0.5]);
  const key = [{ x0: 0, y0: 570, x1: 400, y1: Infinity }], asked: unknown[] = [];
  const during = namesAtFoot(named([80, 50], 120, 100), { ...o, keepOut: key, held: true, was: first, room: lane => { asked.push(lane); return { x0: 0, x1: 16 }; } });
  assert.deepEqual([during.y, ...during.plates.map(p => p.x + p.w)], [600, 170, 270]); assert.equal(asked.length, 0);
  assert.equal(namesAtFoot(named([80, 50], 120, 100), { ...o, keepOut: key, was: during, room: half }).y, 568);
});
