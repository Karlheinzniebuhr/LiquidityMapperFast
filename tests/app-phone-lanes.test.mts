// The lanes of a phone's map: chosen on their own, a box for every kind of level of every group (its Levels sheet), each group's take profits a
// running total over that group's levels (lane-curves.ts); and on a wide map, which shows them in lanes, each group's beside its levels.
import test from 'node:test';
import assert from 'node:assert/strict';
import { LIQ_GROUPS, LIQ_PARTS, LIQ_SPLITS, readLiqLevels, traderSplit, type LiqGroup, type LiqLevelSettings, type PhoneLanes } from '../src/app/liq-url.ts';
import { curveOf, liveAsk, livePhoneLanes, liveView, phoneLaneViews, phoneLanesOf, splitPair, viewKey, type LiqView } from '../src/app/liq-view.ts';
import { LANE_MIN_W, type LiqLevelsSource, type LiqSet } from '../src/app/liq-levels.ts';
import { blockLanes, fitLanes, groupedPlan, lanesRoom, liveShare, planBlocks, stripePlan } from '../src/app/liq-split.ts';
import { noStripeHeld, paintStripe } from '../src/app/liq-stripe.ts';
import { CIRCLES_FROM } from '../src/app/lane-curves.ts';
import { phoneLanesName, phoneLanesWords } from '../src/app/liq-words.ts';
import { createLevelsControl, levelsMap, pressLane, pressLanesApart, type LevelsModel } from '../src/app/levels-control.ts';
import { stripeLanesOf } from '../src/app/panes/heat-pane.ts';
import { initialState, type AppState } from '../src/app/store.ts';
import { View } from '../src/app/view.ts';
import { setPlusTiersForTests } from '../src/app/plus/config.ts';
import type { FakeElement } from './fake-dom.mts';
import { asPhone } from './as-phone.mts';

setPlusTiersForTests(false);

const said = (blocks: readonly (readonly LiqView[])[]): string => blocks.map(b => b.map(v => `${curveOf(v)}${v.takes && curveOf(v) !== 'takes' ? '+tp' : ''}:${v.group}`).join(' ')).join(' | ');
const of = (m: Partial<PhoneLanes>): PhoneLanes => ({ liq: [], stops: [], takes: [], ...m });
const page = (liq: Partial<LiqLevelSettings>): AppState => { const s = initialState(); return { ...s, liqLevels: readLiqLevels({ liq: true, ...liq }) }; };

test('until they are chosen on their own the lanes are the page\'s groups and kinds, each group\'s take profits over its own levels', () => {
  assert.equal(said(phoneLaneViews(phoneLanesOf(readLiqLevels({ liq: true, takes: true, split: 'pnl' })))), 'liq+tp:profitable | liq+tp:losing', 'never everyone\'s beside two groups');
  assert.equal(said(phoneLaneViews(phoneLanesOf(readLiqLevels({ liq: true, stops: true, takes: true, split: 'cohorts', apart: true })))), 'both+tp:all | both+tp:profitable | both+tp:losing', 'added up, as the Liq tab\'s columns are');
  assert.equal(said(phoneLaneViews(phoneLanesOf(readLiqLevels({ liq: true, stops: true, takes: true, split: 'kinds', group: 'losing' })))), 'liq+tp:losing stops:losing', 'over the first of the two');
  assert.equal(said(phoneLaneViews(phoneLanesOf(readLiqLevels({ liq: false, takes: true, split: 'pnl' })))), 'takes:profitable | takes:losing', 'take profits alone: a lane a group');
  assert.equal(said(phoneLaneViews(phoneLanesOf(readLiqLevels({ liq: true })))), 'liq:all');
});

test('a box changes its own lane and no other, every one of the nine can be reached, and the last lane stays', () => {
  const base = readLiqLevels({ liq: true, takes: true, split: 'pnl' });
  // The one asked for: the levels of both groups, the take profits of one.
  const one = pressLane(base, 'takes', 'profitable'); assert.ok(typeof one === 'object');
  assert.deepEqual(one.change, { phoneLanes: { liq: ['profitable', 'losing'], stops: [], takes: ['losing'] } });
  for (const part of LIQ_PARTS) for (const group of LIQ_GROUPS) {
    const p = pressLane(base, part, group); assert.ok(typeof p === 'object', `${part} ${group}`);
    const before = phoneLanesOf(base), after = phoneLanesOf({ ...base, ...p.change });
    for (const q of LIQ_PARTS) for (const g of LIQ_GROUPS) assert.equal(after[q].includes(g), q === part && g === group ? !before[q].includes(g) : before[q].includes(g), `${part} ${group}: ${q} ${g}`);
    // The same box again: as it was, and with the Liq tab once more.
    assert.deepEqual(pressLane({ ...base, ...p.change }, part, group), { change: { phoneLanes: undefined } });
    // Nothing the Liq tab or a computer shows is written.
    assert.deepEqual(Object.keys(p.change), ['phoneLanes']);
  }
  assert.equal(pressLane({ ...base, phoneLanes: of({ takes: ['losing'] }) }, 'takes', 'losing'), 'last');
  assert.deepEqual(pressLanesApart({ ...base, phoneLanes: of({ liq: ['all'], stops: ['all'] }) }, true), { change: { phoneLanes: { liq: ['all'], stops: ['all'], takes: [], apart: true } } });
});

test('saved lanes are read back in order, each once; anything else is as if none were saved', () => {
  const own = { liq: ['losing', 'profitable', 'losing'], stops: [], takes: ['all'], apart: true };
  assert.deepEqual(readLiqLevels({ liq: true, phoneLanes: own }).phoneLanes, { liq: ['profitable', 'losing'], stops: [], takes: ['all'], apart: true });
  assert.deepEqual(readLiqLevels(JSON.parse(JSON.stringify(readLiqLevels({ liq: true, phoneLanes: own })))).phoneLanes, { liq: ['profitable', 'losing'], stops: [], takes: ['all'], apart: true });
  for (const bad of ['all', null, {}, { liq: ['all'] }, { liq: [], stops: [], takes: [] }, { liq: ['whales'], stops: [], takes: [] }, { liq: 'all', stops: [], takes: [] }]) assert.ok(!('phoneLanes' in readLiqLevels({ liq: true, phoneLanes: bad })), JSON.stringify(bad));
});

/** Every set of lanes there is with these kinds and groups, side by side and added up. */
const every = function* (): Generator<PhoneLanes> {
  const sets = Array.from({ length: 8 }, (_, bits) => LIQ_GROUPS.filter((_g, i) => bits & 1 << i));
  for (const liq of sets) for (const stops of sets) for (const takes of sets) if (liq.length + stops.length + takes.length) for (const apart of [false, true]) yield { liq, stops, takes, ...(apart ? { apart: true as const } : {}) };
};

test('whatever is chosen and however wide the stripe is, each lane drawn has its room, in order, inside the stripe; a lane of take profits is the thinner one', () => {
  for (const m of every()) for (const w of [9, 14, 24, 31, 48, 92, 124, 180, 300]) {
    const blocks = fitLanes(phoneLaneViews(m), w), lanes = blockLanes(200, 200 + w, blocks), views = blocks.flat(), name = `${said(phoneLaneViews(m))} on ${w} px`;
    assert.ok(views.length > 0 && lanes.length === views.length, name);
    lanes.forEach((l, i) => { assert.ok(l.x1 - l.x0 >= LANE_MIN_W && l.x0 >= 200 && l.x1 <= 200 + w && (i === 0 || l.x0 > lanes[i - 1]!.x1), `${name}: ${JSON.stringify(lanes)}`); });
    assert.equal(lanes.at(-1)!.x1, 200 + w, `${name}: against the right edge`);
    const wide = (takes: boolean): number[] => lanes.flatMap((l, i) => (curveOf(views[i]!) === 'takes') === takes ? [l.x1 - l.x0] : []), levels = wide(false), takes = wide(true);
    if (levels.length && takes.length && w >= 48) assert.ok(Math.max(...takes) < Math.max(...levels), `${name}: ${JSON.stringify(lanes)}`);
  }
  // With room every lane asked for is there; with less the take profits go first, then everyone's levels beside the two groups they are made of.
  const three = phoneLaneViews(of({ liq: LIQ_GROUPS, takes: LIQ_GROUPS }));
  assert.equal(said(fitLanes(three, 124)), 'liq+tp:all | liq+tp:profitable | liq+tp:losing'); assert.equal(said(fitLanes(three, 24)), 'liq+tp:all | liq+tp:profitable | liq+tp:losing');
  assert.equal(said(fitLanes(three, 11)), 'liq+tp:profitable | liq+tp:losing'); assert.equal(said(fitLanes(three, 0)), 'liq+tp:all');
});

test('the room right of the newest candle: a lane with the take profits over it asks for more, two groups with theirs stay under a third of the map, all three a little over', () => {
  const two = lanesRoom(phoneLaneViews(of({ liq: ['profitable', 'losing'], takes: ['profitable', 'losing'] }))), three = lanesRoom(phoneLaneViews(of({ liq: LIQ_GROUPS, takes: LIQ_GROUPS })));
  for (const plotW of [286, 316, 356]) {
    assert.ok(liveShare(two, plotW, true) <= 1 / 3 && liveShare(three, plotW, true) <= 0.36 && liveShare(three, plotW, true) > liveShare(two, plotW, true));
    const w = Math.round(plotW * liveShare(two, plotW, true)), lanes = blockLanes(0, w, phoneLaneViews(of({ liq: ['profitable', 'losing'], takes: ['profitable', 'losing'] })));
    assert.ok(lanes.length === 2 && lanes.every(l => l.x1 - l.x0 >= 40), `${plotW} px: ${lanes.map(l => l.x1 - l.x0)}`);
    // One group's own: enough for its lines to be told apart, and without the take profits as narrow as ever.
    const one = (takes: LiqGroup[]): number => liveShare(lanesRoom(phoneLaneViews(of({ liq: ['all'], takes }))), plotW, true) * plotW;
    assert.ok(one(['all']) >= CIRCLES_FROM + 4 && one(['all']) <= 46 && one([]) <= 0.081 * plotW, `${plotW} px: ${one(['all'])}`);
  }
});

test('every lane says what it is and whose where several groups stand; one group\'s as they always were', () => {
  const words = (m: Partial<PhoneLanes>): string[] => groupedPlan(phoneLaneViews(of(m))).lanes.map(l => l.caption);
  assert.deepEqual(words({ liq: ['profitable', 'losing'], takes: ['profitable', 'losing'] }), ['Liquidations · +PnL', 'Liquidations · −PnL']);
  assert.deepEqual(words({ liq: ['losing'], takes: ['profitable'] }), ['TP · +PnL', 'Liq · −PnL']);
  assert.deepEqual(words({ liq: ['profitable', 'losing'] }), ['Liquidations · +PnL', 'Liquidations · −PnL']);
  assert.deepEqual(words({ liq: LIQ_GROUPS }), ['Everyone', '+PnL', '−PnL']);
  assert.deepEqual(words({ liq: ['all'], takes: ['all'] }), ['']); assert.deepEqual(words({ liq: ['all'] }), ['']);
  assert.deepEqual(words({ liq: ['losing'], stops: ['losing'], apart: true }), ['Liquidations · −PnL', 'Stops · −PnL']);
  assert.deepEqual(groupedPlan(phoneLaneViews(of({ liq: ['losing'], takes: ['profitable'] }))).lanes.map(l => l.whose), ['+PnL', '−PnL']);
  assert.equal(phoneLanesName(of({ liq: ['profitable', 'losing'], takes: ['losing'] })), 'Liq + TP · +PnL | −PnL'); assert.equal(phoneLanesName(of({ liq: LIQ_GROUPS })), 'Liq levels · All three');
  assert.deepEqual(phoneLanesWords(of({ liq: LIQ_GROUPS, stops: LIQ_GROUPS, takes: LIQ_GROUPS })), ['Liq + stops + ', 'TP · All three'], 'cut where the button draws the dashes');
  assert.equal(phoneLanesName(of({ takes: ['losing'] })), 'Take profits · −PnL'); assert.equal(phoneLanesName(of({ liq: ['all'], stops: ['all'], apart: true })), 'Liq | Stops · Everyone');
});

test('the map asks for the files of every lane it draws, and only on a phone', () => {
  const s = readLiqLevels({ liq: true, phoneLanes: { liq: ['losing'], stops: [], takes: ['profitable'] } }), want = phoneLaneViews(phoneLanesOf(s)).flat().map(viewKey);
  const asked = (): string[] => { const a = liveAsk(s); return [a.view, ...(a.right ? [a.right] : []), ...a.also].map(viewKey); };
  asPhone(() => { for (const key of want) assert.ok(asked().includes(key), key); });
  assert.deepEqual(asked(), [viewKey(liveView(s))]);
});

test('a phone\'s map draws its own lanes, the page\'s choice untouched by them; a computer\'s are as chosen there', () => {
  const s = page({ takes: true, split: 'pnl', phoneLanes: { liq: ['losing'], stops: [], takes: ['profitable'] } }), view = liveView(s.liqLevels);
  asPhone(() => { const { plan } = stripeLanesOf(s, view, 110, true); assert.equal(said(planBlocks(plan)), 'takes:profitable | liq:losing'); });
  assert.deepEqual(stripeLanesOf(s, view, 300).plan.lanes.map(l => l.view!.group), ['profitable', 'losing']);
});

test('on a wide map each group\'s take profits stand beside its levels too, where they have a lane and it fits', () => {
  for (const split of LIQ_SPLITS.filter(traderSplit)) for (const apart of [false, true]) {
    const pair = splitPair(readLiqLevels({ liq: true, stops: true, takes: true, split, apart }), true)!, with3 = stripePlan(pair, 900, { ownTakes: true });
    for (const block of planBlocks(with3)) { assert.equal(curveOf(block[0]!), 'takes'); assert.ok(block.length > 1 && block.every(v => v.group === block[0]!.group), said(planBlocks(with3))); }
    assert.equal(with3.takes, null); assert.equal(stripePlan(pair, 900).blocks, undefined, 'their curve in the column: no lane of them');
    assert.equal(stripePlan(pair, 24, { ownTakes: true }).blocks, undefined, 'no room');
  }
  assert.equal(stripePlan(splitPair(readLiqLevels({ liq: true, stops: true, takes: true, split: 'kinds' }), true), 900, { ownTakes: true }).blocks, undefined, 'one group: as it was');
});

/** A set of one large row a side, `usd` dollars: longs' levels below 100, shorts' above; take profits the other way round. */
function setOf(v: LiqView, usd: number): LiqSet {
  const kind = curveOf(v), takes = kind === 'takes', long = takes ? [0, usd] : [usd, 0], short = takes ? [usd, 0] : [0, usd], none = [0, 0];
  const levels = { kind, step: 10, asOf: 0, k: takes ? [6, 14] : [9, 11], longIso: none, longCross: long, shortIso: none, shortCross: short, longWallets: [1, 1], shortWallets: [1, 1], longTop: long, shortTop: short };
  return { view: v, state: 'ready', levels, taken: () => null, standing: () => null, key: () => viewKey(v), outOfDate: () => false } as unknown as LiqSet;
}

test('painted on a wide map: each lane from its own group\'s set, take profits dashed with buys below; on one strength the levels share theirs and the take profits theirs', () => {
  const amounts: Record<string, number> = { 'takes|profitable': 2e5, 'liq|profitable': 1e6, 'takes|losing': 1e6, 'liq|losing': 1e7 };
  const src = { view: { liq: true, stops: false, takes: false, group: 'all' }, right: null, takesState: 'off', takes: null, setOf: (v: LiqView) => setOf(v, amounts[`${curveOf(v)}|${v.group}`]!) } as unknown as LiqLevelsSource;
  const view = (group: LiqGroup, takes: boolean): LiqView => ({ liq: !takes, stops: false, takes, group });
  const plan = groupedPlan((['profitable', 'losing'] as const).map(group => [view(group, true), view(group, false)]));
  const paint = (shared: boolean) => {
    const dashed: number[][] = []; let dash: number[] = [], path: number[] = [];
    const own: Record<string | symbol, unknown> = { setLineDash: (d: number[]) => { dash = d; }, restore: () => { dash = []; }, beginPath: () => { path = []; }, moveTo: (x: number) => { path.push(x); }, lineTo: (x: number) => { path.push(x); }, stroke: () => { if (dash.length) dashed.push([Math.min(...path), Math.max(...path)]); }, measureText: (s: string) => ({ width: s.length * 6 }), getLineDash: () => dash };
    const ctx = new Proxy(own, { get: (o, k) => k in o ? o[k] : () => {}, set: (o, k, v) => { o[k] = v; return true; } }) as unknown as CanvasRenderingContext2D;
    return { painted: paintStripe(ctx, { src, plan, x0: 200, pw: 300, ph: 1100, view: new View({ t0: 0, t1: 1, p0: 50, p1: 160 }), colors: { candleUp: 'up', candleDown: 'down', text: 't', muted: 'm', bg: 'b' }, held: noStripeHeld(), shared })!, dashed };
  };
  const { painted, dashed } = paint(true), lanes = painted.lanes;
  assert.deepEqual(lanes.map(l => `${curveOf(l.set.view)}|${l.set.view.group}`), ['takes|profitable', 'liq|profitable', 'takes|losing', 'liq|losing']); assert.equal(painted.takes, null, 'no lane of everyone\'s');
  for (const [x0, x1] of dashed) assert.ok(lanes.some((l, i) => i % 2 === 0 && x0! >= l.lane.x0 - 1 && x1! <= l.lane.x1 + 1), 'only the take profits are dashed');
  assert.ok(dashed.length >= 4, 'both groups\'');
  assert.deepEqual(painted.captions!.map(c => [c.words, c.dashed, c.kind, c.group]), [['TP · +PnL', true, 'TP', '+PnL'], ['Liq · +PnL', false, 'Liq', '+PnL'], ['TP · −PnL', true, 'TP', '−PnL'], ['Liq · −PnL', false, 'Liq', '−PnL']]);
  const heat = (all: typeof lanes, i: number, usd: number): number => all[i]!.drawn.heat(usd, all[i]!.drawn.rows[0]!, 'long');
  assert.equal(heat(lanes, 1, 1e6), heat(lanes, 3, 1e6), 'the same dollars, the same colour in both lanes of levels'); assert.equal(heat(lanes, 0, 1e6), heat(lanes, 2, 1e6));
  assert.ok(heat(lanes, 2, 1e6) > heat(lanes, 3, 1e6), 'the take profits on a strength of their own');
  const each = paint(false).painted.lanes; assert.equal(heat(each, 1, 1e6), heat(each, 3, 1e7), 'each lane its own: its largest at full strength');
});

function model(choice: LiqLevelSettings, o: { member?: boolean; locked?: boolean } = {}): LevelsModel & { now: () => LiqLevelSettings } {
  let c = choice; const listeners = new Set<() => void>();
  return { now: () => c, get: () => c, set: change => { c = readLiqLevels({ ...c, ...change }); for (const l of listeners) l(); }, subscribe: l => { listeners.add(l); return () => { listeners.delete(l); }; }, member: () => o.member ?? true, compareLocked: () => o.locked ?? false };
}
const onPhone = (run: () => void): void => asPhone(() => { levelsMap.compact = true; try { run(); } finally { levelsMap.compact = false; } });
const inSight = (root: FakeElement, selector: string): FakeElement[] => root.querySelectorAll(selector).filter(e => { for (let n: FakeElement | null = e; n; n = n.parentElement) if (n.hidden) return false; return true; });

test('the sheet of a phone\'s map: nine boxes and what goes with them, nothing of the Liq tab\'s; that tab\'s own sheet stays as it was', () => onPhone(() => {
  const m = model(readLiqLevels({ liq: true, takes: true, split: 'pnl' })), c = createLevelsControl(m, { locked: () => { throw new Error('nothing is locked for a member'); }, map: true }), root = c.root as unknown as FakeElement;
  const box = (part: string, group: string): FakeElement => root.querySelector(`.lv-lanes [data-part="${part}"][data-group="${group}"]`)!, lit = (): string[] => inSight(root, '.lv-lanes .lv-cell').filter(b => b.getAttribute('aria-checked') === 'true').map(b => `${b.dataset.part}:${b.dataset.group}`);
  assert.equal(root.querySelector('h3')!.textContent, 'Levels on the map'); assert.equal(inSight(root, '.lv-lanes .lv-cell').length, 9);
  assert.deepEqual(lit(), ['liq:profitable', 'liq:losing', 'takes:profitable', 'takes:losing']); assert.equal(inSight(root, '.lv-as-tab').length, 0, 'as the Liq tab shows: no way back needed');
  for (const gone of ['.lv-who', '.lv-view', '.lv-row', '[data-scale="one"]']) assert.equal(inSight(root, gone).length, 0, gone);
  box('takes', 'profitable').click();
  assert.deepEqual(lit(), ['liq:profitable', 'liq:losing', 'takes:losing']); assert.deepEqual([m.now().split, m.now().takes, m.now().liq], ['pnl', true, true], 'the Liq tab shows what it did');
  assert.equal(root.querySelector('.lv-sum')!.textContent, '2 map lanes', 'the take profits are drawn over a lane, not beside it'); assert.equal(inSight(root, '.lv-as-tab').length, 1);
  assert.equal(inSight(root, '[data-side="apart"]').length, 0, 'no stops: nothing to set side by side'); box('stops', 'losing').click(); assert.equal(inSight(root, '[data-side="apart"]').length, 1);
  root.querySelector('[data-side="apart"]')!.click(); assert.equal(m.now().phoneLanes!.apart, true); assert.equal(m.now().apart, false); assert.equal(root.querySelector('.lv-sum')!.textContent, '3 map lanes');
  root.querySelector('.lv-as-tab')!.click(); assert.equal(m.now().phoneLanes, undefined); assert.deepEqual(lit(), ['liq:profitable', 'liq:losing', 'takes:profitable', 'takes:losing']);
  c.destroy();
  const t = createLevelsControl(m, { locked: () => {} }), tab = t.root as unknown as FakeElement;
  assert.equal(inSight(tab, '.lv-lanes .lv-cell').length, 0); assert.equal(inSight(tab, '.lv-who .lv-radio').length, 3); assert.equal(tab.querySelector('h3')!.textContent, 'Levels');
  t.destroy();
}));

test('without the membership that compares groups the sheet and the map are as they were: one group for both, the lanes chosen kept', () => onPhone(() => {
  const own: PhoneLanes = { liq: ['profitable', 'losing'], stops: [], takes: ['losing'] };
  for (const o of [{ locked: true }, { member: false }]) {
    let asked = 0; const m = model(readLiqLevels({ liq: true, phoneLanes: own }), o), c = createLevelsControl(m, { locked: () => { asked++; }, map: true }), root = c.root as unknown as FakeElement;
    assert.equal(inSight(root, '.lv-lanes .lv-cell').length, 0); assert.equal(root.querySelector('h3')!.textContent, 'Levels'); assert.equal(inSight(root, '.lv-who .lv-radio').length, 3);
    root.querySelector('[data-view="pnl"]')!.click(); assert.equal(asked, 1); assert.deepEqual(m.now().phoneLanes, own);
    c.destroy();
  }
  assert.equal(said(phoneLaneViews(livePhoneLanes(readLiqLevels({ liq: true, phoneLanes: own })))), 'liq:profitable | liq+tp:losing', 'a member\'s are drawn');
}));
