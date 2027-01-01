import { fillsArea, type Axis, type DockTab } from './dock.ts';
import type { TierLit } from './plus/tiers.ts';

/**
 * What a phone's Settings sheet holds on the tab on screen (toolbar.ts `#fillSheet`; Karl, 2026-12-10: on the Liq tab the Settings key
 * "opens the general settings ... It does not make sense"). The sheet keeps what holds wherever it is opened (the tools, the panels' switches,
 * the language and the theme), begins with the tab's own settings and what a member's plan switches (`plusSection`), and leaves out what
 * changes nothing on screen: the map's sections where a tab covers the map (a key to the Map tab stands in for them), the Range tool where
 * nothing can be selected, the Tape's rows off the Tape tab, and the screenshot on a phone in the hand (Karl: it "does not work on
 * mobile"; the phone's own screenshot does the job there, and the tool's bar covered a third of a 390 px screen; a tablet keeps it).
 *
 * A touch tablet that keeps the desktop's arrangement has the sheet as it always was: every section, its map always on screen.
 */
export interface SheetPlan {
  /**
   * The tab's own settings, first: the liquidation levels' control (`liq`), the Tape's rows (`tape`), a key that opens the pane's own settings
   * (`pane`: the Flow column's, the order book's), or nothing beyond the sheet itself (null: the map, and the panes under it, whose headers hold theirs).
   */
  readonly own: 'liq' | 'tape' | 'pane' | null;
  /** The map's sections, Chart and Heatmap: only where the map is on screen. */
  readonly map: boolean;
  /** A key to the Map tab, where the map's sections are, from a tab that covers the map. */
  readonly toMap: boolean;
  /** The Range tool's tile: where a drag can select (the map, the panes under it, the Flow tab's lines). */
  readonly range: boolean;
  /** The screenshot tool's tile. */
  readonly screenshot: boolean;
}

/**
 * Where the sheet is opened: the phone arrangement or not, a phone in the hand or not (`isHandheldPhone`, history-window.ts: a touch screen
 * whose shorter side is a phone's; a tablet held upright has the phone arrangement but is not one), the tab on screen and how it is held.
 */
export interface SheetWhere { readonly phone: boolean; readonly handheld: boolean; readonly tab: DockTab; readonly axis: Axis }

const OWN: Partial<Record<DockTab, SheetPlan['own']>> = { liq: 'liq', candle: 'tape', flow: 'pane', book: 'pane' };

export function sheetPlan({ phone, handheld, tab, axis }: SheetWhere): SheetPlan {
  if (!phone) return { own: null, map: true, toMap: false, range: true, screenshot: true };
  // Held sideways the Liq tab and the book sit beside the map, which keeps its sections; upright they cover it, as the Tape and the Flow always do.
  const covered = fillsArea(tab, axis);
  return {
    own: OWN[tab] ?? null,
    map: !covered,
    toMap: covered,
    range: !covered || tab === 'flow',
    // The venues stay on every tab, the Liq tab too, whose levels are Hyperliquid's alone: the tour's Settings step names the exchanges there,
    // and a phone can open on that tab.
    // A narrow window on a computer is the phone arrangement too, and so is a tablet held upright: their screenshots work as on any desktop,
    // and the tool's bar leaves them room.
    screenshot: !handheld,
  };
}

/** What a plan switches in Settings, in the order it stands there: what warns, then what is drawn on the map. */
export const PLUS_PARTS = ['argus', 'skiron', 'positions'] as const;
export type PlusPart = typeof PLUS_PARTS[number];
/**
 * The plan's own section of the sheet. `first`: before everything that holds on every tab, or just before the chart's features. No `parts`: one
 * row that says what there is and leads to it. `coming`: those of its parts that are not here yet and whose places are held.
 */
export interface PlusSection { readonly first: boolean; readonly parts: readonly PlusPart[]; readonly coming?: readonly PlusPart[] }

/**
 * Where the plan's section stands and what it holds (Karl, 2026-12-30: Skiron and the PnL positions stood "mixed in with the rest of the
 * buttons"; "I want them to have their own beautiful section, and that section should come before"). As on an instrument panel: what a member's
 * plan switches has one place, the first after the tab's own settings, and never moves for being on or off; Argus, which speaks over every
 * view, is there on every tab, what is drawn on the map only where the map is on screen. For whoever has no plan it switches nothing, so the
 * first screen stays with what does: one row further down, before the chart's features ("above the chart section for sure"). `has`: what this
 * browser has a control for (the PnL positions under the tiers alone, the other two with their plan, on Bitcoin); 'coming' while its code, which
 * a pass brings a moment after the page, is still on its way. Its place is held until then: a key that came in over the others would move them
 * under the thumb.
 */
export function plusSection(tier: TierLit, map: boolean, has: (part: PlusPart) => boolean | 'coming'): PlusSection | null {
  if (tier === 'none') return map && has('positions') ? { first: false, parts: [] } : null;
  const parts = PLUS_PARTS.filter(part => (map || part === 'argus') && has(part)), coming = parts.filter(part => has(part) === 'coming');
  return parts.length ? { first: true, parts, ...(coming.length ? { coming } : {}) } : null;
}
