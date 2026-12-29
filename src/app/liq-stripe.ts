/**
 * The liquidation stripe right of the live edge, apart from the pane that places it (panes/heat-pane.ts `#paintLiquidationLevels`): its lanes
 * painted from the source and, under a split, from the right set (`stripePlan`), each lane's rows kept from frame to frame by its set's key,
 * and what was painted, which is all the pane registers for its hover box and captions (`StripePainted`); and the words of the note under
 * the legend (`stripeNote`). The tests paint it on a recording context, so what they check is what the map draws.
 */
import type { LaneShading } from './liq-math.ts';
import { laneRows, lanesHeat, paintLiqStripe, stripeLanes, type Lane, type LaneHeat, type LaneRows, type LiqLevelsSource, type LiqSet, type LiqStanding } from './liq-levels.ts';
import { blockLanes, laneKind, planBlocks, splitLanes, type StripePlan } from './liq-split.ts';
import { curveOf, groupName, groupTitle, narrowView, viewKey, type LiqPair, type LiqView } from './liq-view.ts';
import { groupNoteParts, liqNote, liqWhy, ofGroup } from './liq-words.ts';
import { fitText } from './text-fit.ts';
import { PLATE_H } from './map-top.ts';
import { t } from './i18n.ts';
import type { View } from './view.ts';
import { CIRCLES_FROM, comesIn, paintLaneCurves, stripeStrength, type CurveCircle, type CurveLine } from './lane-curves.ts';

/** Each lane's rows as last painted (the lanes of levels left to right, the take profits'), kept while their keys hold (`laneRows`), and the strength they share. */
export interface StripeHeld { lanes: (LaneRows | null)[]; takes: LaneRows | null; shared?: { key: string; heat: LaneHeat; takes: LaneHeat | null } | null }
export const noStripeHeld = (): StripeHeld => ({ lanes: [], takes: null });
/** The colours the stripe is painted in (the pane's palette). */
export interface StripeColors { candleUp: string; candleDown: string; text: string; muted: string; bg: string }
/**
 * A caption over a lane: its words (none for a lane that only says it is out of date: the one lane of no split, which the column's button names),
 * the two parts of it where lanes of many groups stand side by side (`laneNames`: whose, and the kind's short name), whether its sample is dashed
 * (take profits), and whether what the lane draws is out of date (older than `OLD_MS`: a line under the words).
 */
export interface LaneCaption { lane: Lane; words: string; group: string; kind: string; dashed: boolean; old: boolean }
/**
 * What the stripe painted this frame: the lanes of levels, left to right, each with the set it was painted from (the source itself, or a view's
 * own), the rows drawn and the group its reading names; the take profits' lane; the captions; and the circles on the lanes' running totals.
 */
export interface StripePainted {
  lanes: { lane: Lane; set: LiqSet; drawn: LaneRows; whose: string | null }[];
  takes: { lane: Lane; drawn: LaneRows; whose: string | null } | null;
  captions: LaneCaption[] | null;
  circles: CurveCircle[];
  lines: CurveLine[];
}

/** A lane's set: the source itself for its own one series, its right column, else that view's own (the column's rule: heat-pane.ts `#splitColumns`). */
export function laneSet(src: LiqLevelsSource, view: LiqView | null): LiqSet {
  const key = view ? viewKey(view) : '', right = src.right;
  return !view || key === viewKey(src.view) ? src : right && key === viewKey(right.view) ? right : src.setOf(view);
}
const stood = (set: LiqSet): boolean => !!set.levels && set.state === 'ready';
/** Whether the stripe stands this frame: the first lane's set ready, or (a split of traders) any lane's. */
export function stripeStands(src: LiqLevelsSource, plan: StripePlan): boolean {
  return plan.lanes.some((lane, i) => (i === 0 || plan.standalone) && stood(laneSet(src, lane.view)));
}

/**
 * Paints the stripe from the live edge `x0` to the plot's right edge `pw` and says what it painted, or null where nothing stands or the live
 * edge leaves no room. The take profits are a lane of their own by the live edge, dashed, never added to the levels (they sit on the other side
 * of the price), except where the liquidation column draws their curve (`takesInColumn`: the lane is asked for then by its own switch,
 * `takesLane`); the lanes of levels follow (`stripePlan`), in the column's order, each on its own colour strength, or all on one (`shared`).
 * A lane whose set is not ready keeps its place, empty. `held` keeps each lane's rows from frame to frame (updated in place).
 * `curvesFrom`: the price from which each lane's running totals are drawn over it, on a phone's map (lane-curves.ts).
 */
export function paintStripe(ctx: CanvasRenderingContext2D, o: { src: LiqLevelsSource; plan: StripePlan; x0: number; pw: number; ph: number; view: View; colors: StripeColors; held: StripeHeld; takesInColumn?: boolean; shared?: boolean; shading?: LaneShading; curvesFrom?: number }): StripePainted | null {
  const { src, plan, x0, pw, ph, view: v, colors: p, held } = o;
  if (!stripeStands(src, plan) || x0 >= pw - 8) return null;
  const sets = plan.lanes.map(lane => laneSet(src, lane.view)), many = sets.length > 1;
  // No lane of take profits where the liquidation column draws their curve (`takesInColumn`, the pane's `#takesInColumn`; Karl, 2026-11-30).
  // It is always the source's own (everyone's under a split of traders: `stripePlan` captions it so).
  // Lanes group by group have each group's among them.
  const takes = !plan.blocks && !o.takesInColumn && stood(sets[0]!) && stood(src) && src.takesState === 'ready' ? src.takes : null;
  const one = many || plan.blocks ? null : stripeLanes(x0, pw, !!takes), at = plan.blocks ? { takes: null, lanes: blockLanes(x0, pw, planBlocks(plan)) } : one ? { takes: one.takes, lanes: [one.levels] } : splitLanes(x0, pw, !!takes, sets.length);
  const painted: StripePainted = { lanes: [], takes: null, captions: null, circles: [], lines: [] };
  // The take profits drawn over a lane of levels, where its view has them.
  const takesOver = (set: LiqSet): LiqStanding | null => src.takesStateOf(set.view) === 'ready' ? src.takesStandingOf(set.view) : null;
  // Each lane's rows, kept by its set's key, which names its view (its group) and the family of its orders, so a lane of one group never
  // shows another's rows.
  const drawn = sets.map((set, i) => {
    if (!at.lanes[i] || !set.levels || set.state !== 'ready') return null;
    const rowsOf = set === src ? src : { key: () => set.key(), takesKey: () => '', taken: () => set.taken(), takesTaken: () => null };
    return held.lanes[i] = laneRows(rowsOf, 'levels', set.levels, v, ph, held.lanes[i] ?? null, o.shading);
  });
  held.lanes.length = sets.length;
  // One strength for every lane (`shared`): the same dollars in the same colour whichever lane they are in.
  // Lanes of take profits beside them share one among themselves: they are a few times smaller, and on the levels' own most would not show.
  let heat: LaneHeat | null = null, takesHeat: LaneHeat | null = null;
  if (o.shared && many) {
    const key = drawn.map(d => d?.key ?? '').join('¦');
    // Under Local each lane's rows against its own neighbours, on the median of every lane (`lanesHeat`).
    const of = (takes: boolean): LaneRows[] => drawn.flatMap((d, i) => d && (!plan.blocks || (sets[i]!.levels?.kind === 'takes') === takes) ? [d] : []);
    if (held.shared?.key !== key) held.shared = { key, heat: lanesHeat(of(false), o.shading), takes: plan.blocks ? lanesHeat(of(true), o.shading) : null };
    heat = held.shared.heat; takesHeat = held.shared.takes;
  }
  drawn.forEach((rows, i) => {
    const set = sets[i]!, lane = at.lanes[i];
    if (!rows || !lane) return;
    // Take profits on alone are the levels: drawn as they are beside the others (dashed, buys below in the rising colour), the full width.
    const alone = set.levels?.kind === 'takes', own = alone && takesHeat ? takesHeat : heat, as = own ? { ...rows, heat: own } : rows;
    // Under the running totals the stripes stand back a little, and circles on the lines say what the diamonds said.
    const w = lane.x1 - lane.x0, over = o.curvesFrom !== undefined, dim = over ? stripeStrength(w, alone ? 'takes' : takesOver(set) ? 'both' : 'levels') : 1, circled = over && comesIn(w, CIRCLES_FROM) === 1;
    paintLiqStripe(ctx, v, lane.x0, lane.x1, ph, circled ? as.rows.map(r => ({ ...r, longOne: false, shortOne: false })) : as.rows, dim < 1 ? (usd, row, side) => as.heat(usd, row, side) * dim : as.heat, alone ? { long: p.candleUp, short: p.candleDown, text: p.text, muted: p.muted, bg: p.bg }
      : { long: p.candleDown, short: p.candleUp, text: p.text, muted: p.muted, bg: p.bg }, alone);
    painted.lanes.push({ lane, set, drawn: as, whose: plan.lanes[i]!.whose });
  });
  if (o.curvesFrom !== undefined) Object.assign(painted, paintLaneCurves(ctx, { lanes: painted.lanes.map(({ lane, set }) => ({ lane, levels: set.levels!, standing: set.standing(), takes: takesOver(set), breadth: src.takesBreadthOf(set.view) })), view: v, ph, price: o.curvesFrom, colors: p }));
  if (takes && at.takes) {
    const tk = held.takes = laneRows(src, 'takes', takes, v, ph, held.takes, o.shading);
    // By what the orders do: the take profits of shorts are buys (below the price, the rising colour), those of longs sells.
    paintLiqStripe(ctx, v, at.takes.x0, at.takes.x1, ph, tk.rows, tk.heat, { long: p.candleUp, short: p.candleDown, text: p.text, muted: p.muted, bg: p.bg }, true);
    painted.takes = { lane: at.takes, drawn: tk, whose: plan.takesWhose };
  }
  // Every lane painted says what it holds (`stripePlan`); one with nothing painted has no caption (the note under the legend says why), but
  // among three or more, where its neighbours' order would no longer say whose each is. Without a split the column's button names the levels'
  // lane, which says only that it is out of date where it is (Karl, 2026-11-24: the message belongs on the lanes, not only in the heading).
  const captions: LaneCaption[] = [...(painted.takes ? [{ lane: painted.takes.lane, words: plan.takes ?? t('Take profits'), group: plan.takesWhose ?? '', kind: t('TP'), dashed: true, old: src.takesOutOfDate() }] : [])];
  plan.lanes.forEach(({ view, caption }, i) => {
    const lane = at.lanes[i], old = !!drawn[i] && sets[i]!.outOfDate();
    if (lane && (drawn[i] ? caption || old : caption && sets.length > 2)) captions.push({ lane, words: caption, group: view ? groupName(view.group) : '', kind: view ? laneKind(curveOf(view)) : '', dashed: !!plan.blocks && !!view && curveOf(view) === 'takes', old });
  });
  if (captions.length) painted.captions = captions;
  return painted;
}

/**
 * The note under the legend while the levels are on (before the candles' warning): what they are, whose, when they stood and what is missing
 * (`liqNote`), or why nothing stands (`liqWhy`). Under a split of liquidations beside stops it says both, and when their orders stood.
 * Under lanes of several groups (Sol, review 2026-11-19) it is composed from every set drawn: the source's note, its "as of" and, where its
 * lane has nothing, its reason named by group; then each other group's own times and status (`groupNoteParts`), named too. Where the
 * groups' times agree and nothing is missing, it says what it said before.
 */
export function stripeNote(src: LiqLevelsSource, view: LiqView, pair: LiqPair | null, plan: StripePlan, short = false): string {
  if (plan.blocks) return blocksNote(src, planBlocks(plan), short);
  const levels = src.levels, both = pair?.split === 'kinds' ? narrowView(pair) : null, ready = !!levels && src.state === 'ready';
  const why = (): string => liqWhy(src, src.asOfs().liq) || t('Liquidation levels are loading.');
  if (plan.standalone) {
    // The lanes from sets of their own (every group but the source's own view): their own times and status too, each named by its group, once.
    const all = groupTitle(view.group), head = levels && ready ? liqNote(src, view, levels.asOf, all, short) : ofGroup(all, why());
    const times = ready ? src.asOfs() : { liq: null, orders: null };
    const parts = plan.lanes.flatMap(lane => { const set = laneSet(src, lane.view); return set === src ? [] : groupNoteParts(set, times); });
    return [head, ...new Set(parts)].join(' · ');
  }
  const said = both ? { ...src.setOf(both), takesState: src.takesState, attribution: () => src.attribution() } : src;
  return levels && ready ? liqNote(said, both ?? view, levels.asOf, undefined, short) : why();
}

/** The note of lanes group by group: the first group's, its take profits with it, then of each other group what differs, named. */
function blocksNote(src: LiqLevelsSource, blocks: readonly LiqView[][], short: boolean): string {
  const drawn = blocks.map(b => ({ liq: b.some(v => v.liq), stops: b.some(v => v.stops), takes: b.some(v => v.takes), group: b[0]!.group })), first = drawn[0];
  if (!first) return '';
  const set = laneSet(src, first), who = drawn.length > 1 ? groupTitle(first.group) : undefined, ready = !!set.levels && set.state === 'ready', at = ready ? set.asOfs() : { liq: null, orders: null };
  const why = liqWhy(set, set.asOfs().liq) || t('Liquidation levels are loading.');
  // The levels are dated by their own snapshot; the source says whose data they are.
  const head = ready ? liqNote(set === src ? src : { ...set, takesState: src.takesStateOf(first), attribution: () => src.attribution() }, first, set.levels!.asOf, who, short) : who ? ofGroup(who, why) : why;
  return [head, ...new Set(drawn.slice(1).flatMap(v => groupNoteParts(laneSet(src, v), at)))].join(' · ');
}

/**
 * The note's lines in `room` px (`measure` the width of words): whole parts (" · " between them) on each line as far as they go, then the
 * next line, at most `most` lines (the last holding the rest); a part wider than the room alone ends in "…". Two groups' times can need
 * more than the two lines the note used to have (the second line was cut short).
 */
export function noteLines(measure: (words: string) => number, note: string, room: number, most = 4): string[] {
  const lines: string[] = [];
  let line = '';
  for (const part of note.split(' · ')) {
    const next = line ? `${line} · ${part}` : part;
    if (!line || measure(next) <= room) line = next; else { lines.push(line); line = part; }
  }
  if (line) lines.push(line);
  if (lines.length > most) lines.splice(most - 1, lines.length, lines.slice(most - 1).join(' · '));
  return lines.map(l => fitText(measure, l, room));
}

/**
 * How many lines the note under the legend may take on a plot `ph` tall whose note starts at `under`: what leaves room below it for the
 * stripe's captions (three at most, `PLATE_H` + 2 px each), two at least (as the note always had) and four at most (Sol, review 2026-11-19: on
 * a 138 px phone map a four-line note pushed the last caption under the time axis). The "depth recorded from" note, which took a line here
 * until 2026-11-26, is the legend's last row, so `under` already counts it.
 */
export function noteMostLines(ph: number, under: number): number {
  return Math.max(2, Math.min(4, Math.floor((ph - under - 3 - 3 * (PLATE_H + 2)) / 13)));
}

/**
 * The note under the legend laid out in `room` px: its lines (`noteLines`, at most `noteMostLines`) and their top, `under` the legend. Never
 * down to `foot`, what stands at the map's foot (the volume strip's names, `stripNamesTop`, or the plot's bottom): there it takes fewer lines,
 * one at least (a phone held sideways, 844 x 207, 2026-11-19: on its 138 px plot the second line ran under "Binance 15m candles"). Lines are
 * 13 px apart and 12 px tall; where even the first reaches the foot, the strip leaves the name under it out (`StripDraw.clear`).
 */
export function layNote(measure: (words: string) => number, note: string, room: number, o: { ph: number; under: number; foot: number }): { lines: string[]; top: number } {
  const top = o.under, most = noteMostLines(o.ph, o.under), fit = Math.max(1, Math.floor((o.foot - top + 1) / 13));
  return { lines: noteLines(measure, note, room, Math.min(most, fit)), top };
}
