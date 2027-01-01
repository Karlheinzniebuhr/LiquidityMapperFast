import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { DOCK_TABS } from '../src/app/dock.ts';
import { PLUS_PARTS, plusSection, sheetPlan, type PlusPart } from '../src/app/sheet-plan.ts';

const TABS = DOCK_TABS.map(t => t.id);

test('a touch tablet in the desktop arrangement keeps the whole sheet on every tab, the screenshot included', () => {
  for (const tab of TABS) for (const axis of ['portrait', 'landscape'] as const) for (const handheld of [true, false]) {
    assert.deepEqual(sheetPlan({ phone: false, handheld, tab, axis }), { own: null, map: true, toMap: false, range: true, screenshot: true }, `${tab} ${axis}`);
  }
});

test('held upright, the Liq tab opens with its own levels, without the map\'s sections or the Range tool (Karl, 2026-12-10)', () => {
  const plan = sheetPlan({ phone: true, handheld: true, tab: 'liq', axis: 'portrait' });
  assert.equal(plan.own, 'liq');
  assert.equal(plan.map, false);
  assert.equal(plan.toMap, true, 'a key to the Map tab stands in for Chart and Heatmap');
  assert.equal(plan.range, false);
  assert.equal(plan.screenshot, false);
});

test('held sideways the Liq tab and the book sit beside the map, which keeps its sections', () => {
  for (const tab of ['liq', 'book'] as const) {
    const plan = sheetPlan({ phone: true, handheld: true, tab, axis: 'landscape' });
    assert.equal(plan.map, true, tab); assert.equal(plan.toMap, false, tab); assert.equal(plan.range, true, tab);
  }
  assert.equal(sheetPlan({ phone: true, handheld: true, tab: 'liq', axis: 'landscape' }).own, 'liq');
  assert.equal(sheetPlan({ phone: true, handheld: true, tab: 'book', axis: 'portrait' }).map, false);
});

test('the Tape and the Flow cover the map either way; the Flow keeps the Range tool, which selects along its lines', () => {
  for (const axis of ['portrait', 'landscape'] as const) {
    const tape = sheetPlan({ phone: true, handheld: true, tab: 'candle', axis }), flow = sheetPlan({ phone: true, handheld: true, tab: 'flow', axis });
    assert.equal(tape.own, 'tape'); assert.equal(tape.map, false); assert.equal(tape.range, false);
    assert.equal(flow.own, 'pane'); assert.equal(flow.map, false); assert.equal(flow.range, true);
  }
});

test('the map and the panes under it have the map\'s sections and no settings of their own in the sheet (their headers hold theirs)', () => {
  for (const tab of ['map', 'depth', 'oi', 'delta', 'ls', 'stats', 'script'] as const) for (const axis of ['portrait', 'landscape'] as const) {
    const plan = sheetPlan({ phone: true, handheld: true, tab, axis });
    assert.deepEqual(plan, { own: null, map: true, toMap: false, range: true, screenshot: false }, `${tab} ${axis}`);
  }
});

test('the screenshot leaves a phone in the hand only: a narrow window on a computer and a tablet held upright keep it', () => {
  for (const tab of TABS) for (const axis of ['portrait', 'landscape'] as const) {
    assert.equal(sheetPlan({ phone: true, handheld: true, tab, axis }).screenshot, false, `${tab} ${axis}`);
    assert.equal(sheetPlan({ phone: true, handheld: false, tab, axis }).screenshot, true, `${tab} ${axis}`);
  }
});

test('a tablet held upright has the phone arrangement, so the tab\'s own settings first, as on a phone, and keeps the screenshot', () => {
  const phone = sheetPlan({ phone: true, handheld: true, tab: 'liq', axis: 'portrait' }), tablet = sheetPlan({ phone: true, handheld: false, tab: 'liq', axis: 'portrait' });
  assert.deepEqual({ ...tablet, screenshot: false }, phone);
  assert.equal(tablet.screenshot, true);
});

test('every tab is either the map or has its map\'s sections replaced by a key to it, never neither', () => {
  for (const tab of TABS) for (const axis of ['portrait', 'landscape'] as const) {
    const plan = sheetPlan({ phone: true, handheld: true, tab, axis });
    assert.notEqual(plan.map, plan.toMap, `${tab} ${axis}`);
  }
});

const ALL = (): boolean => true, only = (...parts: PlusPart[]) => (part: PlusPart): boolean => parts.includes(part);

test('what a member\'s plan switches stands together, first: what warns, then what is drawn on the map (Karl, 2026-12-30)', () => {
  assert.deepEqual(plusSection('pro', true, ALL), { first: true, parts: ['argus', 'skiron', 'positions'] });
  assert.deepEqual(plusSection('plus', true, only('positions')), { first: true, parts: ['positions'] });
  assert.deepEqual(plusSection('pro', true, only('positions')), { first: true, parts: ['positions'] }, 'another coin than Bitcoin');
});

test('what is still on its way holds its place, so that nothing moves under the thumb as it comes', () => {
  const soon = (part: PlusPart): boolean | 'coming' => part === 'positions' || 'coming';
  assert.deepEqual(plusSection('pro', true, soon), { first: true, parts: ['argus', 'skiron', 'positions'], coming: ['argus', 'skiron'] });
  assert.deepEqual(plusSection('pro', false, soon), { first: true, parts: ['argus'], coming: ['argus'] });
  // Not the same as once they are here: an open sheet's section is made anew (`#plusKey`), with the real keys in those places.
  assert.notEqual(JSON.stringify(plusSection('pro', true, soon)), JSON.stringify(plusSection('pro', true, ALL)));
  const src = fs.readFileSync('src/app/toolbar.ts', 'utf8'); assert.match(src, /plus\.parts\.map\(part => this\.#plusNode\(part\) \?\? heldPlace\(part\)\)/);
  assert.match(src, /#plusHas\(part: PlusPart\): boolean \| 'coming' \{ return this\.#plusNode\(part\) !== null \|\| \(part !== 'positions' && this\.innerOffered\?\.\(\) === true && 'coming'\); \}/, 'for whoever has the plan alone');
  const place = src.slice(src.indexOf('function heldPlace('), src.indexOf('\n}\n', src.indexOf('function heldPlace('))); assert.match(place, /place\.inert = true/, 'nothing to press');
  // Argus's sentence takes two lines on a narrow phone in some languages (320 px: de, it, ru, uk): the usual one holds the room, unseen.
  assert.match(place, /class: 'ar-says', textContent: t\('No warning\. Checked \{time\}', /); assert.match(fs.readFileSync('src/app/mobile.css', 'utf8'), /\n\.sheet \.split\.coming \.ar-says \{ visibility: hidden; \}/);
});

test('on a tab that covers the map only Argus is offered, which speaks over every view; without it there is no section', () => {
  assert.deepEqual(plusSection('pro', false, ALL), { first: true, parts: ['argus'] });
  assert.equal(plusSection('plus', false, only('positions')), null);
  assert.equal(plusSection('pro', false, only('positions')), null);
});

test('without a plan it is one row further down, naming what there is and switching nothing, and only where the page has it to offer', () => {
  assert.deepEqual(plusSection('none', true, only('positions')), { first: false, parts: [] });
  assert.equal(plusSection('none', false, only('positions')), null, 'nor on a tab that covers the map');
  for (const tier of ['none', 'plus', 'pro'] as const) for (const map of [true, false]) assert.equal(plusSection(tier, map, () => false), null, `${tier}: nothing placed`);
});

test('the toolbar puts the section before everything that holds on every tab, a visitor\'s row before the chart\'s features, and nothing of a plan among them', () => {
  const src = fs.readFileSync('src/app/toolbar.ts', 'utf8'), fill = src.slice(src.indexOf('  #fillSheet(body: HTMLElement): void {'), src.indexOf('/** The candles the map draws (candle-switch.ts)'));
  const at = (piece: string): number => { const i = fill.indexOf(piece); assert.ok(i > 0, piece); assert.equal(fill.indexOf(piece, i + 1), -1, `once: ${piece}`); return i; };
  const order = ['...own,\n', '...(plus?.first ? plusSec : []),', "section('tools'", "section('panels'", '...(plus?.first ? [] : plusSec),', "section('chart'", "section('heatmap'", "section('venues'", "section('alerts'", "section('appearance'"].map(at);
  assert.deepEqual(order, [...order].sort((a, b) => a - b));
  const chart = fill.slice(at("section('chart'"), at("section('heatmap'")); assert.doesNotMatch(chart, /#positions|#inner|INNER_CONTROLS|#plusNode/, 'the free ones alone');
  for (const part of PLUS_PARTS) assert.ok(part === 'positions' || /const INNER_CONTROLS = \['skiron', 'argus'\]/.test(src), part);
  // A pass that comes or goes, or Pro's code arriving, while Settings is open: the section alone is made anew, so that a field at work elsewhere keeps its focus and the list it has open; at its very top
  // the sheet stays there, so that the section is seen.
  assert.match(src, /if \(this\.#sheet && this\.#sheetPlus !== this\.#plusKey\(\)\) this\.#fillPlus\(this\.#sheet\.body\);\n  \};\n  #plusNode\(/);
  assert.match(src, /#plusKey\(\): string \{ const plus = this\.#plusSection\(\); return plus \? .*tierLit\(\).*JSON\.stringify\(plus\).* : ''; \}/); assert.doesNotMatch(/#planKey\(\): string \{ (.*) \}/.exec(src)![1]!, /tierLit|plusSection/, 'a change of the plan is none of the sheet\'s own');
  const anew = src.slice(src.indexOf('  #fillPlus(body: HTMLElement): void {'), src.indexOf('  #sheetPlace(')); assert.doesNotMatch(anew, /replaceChildren|#fillSheet\(/); assert.match(anew, /at\(plus\.first \? 'tools' : 'chart'\)!\.before\(sec\)/, 'where the sheet itself puts it');
  assert.match(src, /kept = body\.scrollTop > 0 \? /);
  // Its ways out: a member's to the window behind the plan's key, a visitor's to what the plans are, with Settings left under it.
  assert.match(fill, /t\('More in Pro'\) : t\('More in Plus'\), \{ onclick: \(\) => \{ this\.#sheet\?\.close\(\); pressPlus\(this\.#more\); \} \}/);
  assert.match(fill, /\.join\(' · '\), \{ onclick: e => \{ togglePlus\(e\.currentTarget as HTMLElement\); \} \}/, 'back to that row when it closes');
});

test('its look is the plan\'s key grown to a panel: the night plate for Pro alone, the accent for Plus, a plain row without a plan; the light stands still where motion is not wanted', () => {
  const css = fs.readFileSync('src/app/mobile.css', 'utf8'), rule = (sel: string): string => { const i = css.indexOf(`\n${sel} {`); assert.ok(i >= 0, sel); return css.slice(i, css.indexOf('}', i)); };
  assert.match(rule('.sheet .sheet-sec[data-tier="pro"]'), /background: linear-gradient\(#0a0e16/); assert.doesNotMatch(rule('.sheet .sheet-sec:is([data-tier="plus"], [data-tier="pro"])'), /#0a0e16/);
  assert.doesNotMatch(css, /data-tier="none"/);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\) \{ \.sheet \.sheet-sec\[data-tier\]::after \{ animation: none; \} \}/);
  assert.match(fs.readFileSync('src/app/inner/argus.css', 'utf8'), /\n\.ar-says \{ display: none; \}/, 'the desktop\'s key stays as wide as it was'); assert.match(rule('.sheet .ar-key > .ar-says'), /display: block/);
});

test('the toolbar builds its sheet from the plan and follows the tab while the sheet is open', () => {
  const src = fs.readFileSync('src/app/toolbar.ts', 'utf8'), main = fs.readFileSync('src/app/main.ts', 'utf8');
  assert.match(src, /sheetPlan\(\{ phone: isPhone\(\), handheld: isHandheldPhone\(\), tab: this\.#dockTab, axis: axisOf\(layoutMode\(\)\) \}\)/);
  assert.match(src, /setTab\(tab: DockTab\): void/);
  // Every path that moves the tab or the arrangement tells the toolbar (the dock's change, the layout's, and the page's start).
  assert.match(main, /const syncTapeTab = \(\): void => \{[^\n]*toolbar\.setTab\(dock\.tab\)/);
});
