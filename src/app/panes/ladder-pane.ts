import { venueLabel } from '../venues.ts';
import { activeIds, emptyScopeMessage, kindOf } from '../scope.ts';
import { el, setHidden } from '../dom.ts';
import { setTip } from '../tip.ts';
import { HELP, helpButton } from '../help.ts';
import { PaneHead, byDefault, rowOf, type Reading, type Row, type Tone } from '../pane-head.ts';
import { depthAnswer, depthNarrow, depthWidest, leading } from '../pane-answers.ts';
import { button, checkRow, heading, selectRow, switchRow, togglePanel, type Panel } from '../ui.ts';
import type { Kernels } from '../kernels.ts';
import { PALETTES, textOn, paletteOf } from '../theme.ts';
import { niceStep } from '../view.ts';
import { price as fmtPrice } from '../format.ts';
import { amount, figure, inCoins, signedFigure, unitName } from '../units.ts';
import { LADDER_CURVES, type Store, type AppState } from '../store.ts';
import type { Hub } from '../hub.ts';
import { RANK_MS } from '../cvd/settings.ts';
import { CurveRanking, curveColors, curveLines, nearestCurve, rankCurveVenues, reachRows, reachText, venueCumulative, CURVE_HIT_PX, CURVE_MIN_ROWS, type CurveVenue } from './ladder-curves.ts';
import { curveScale, keySpans, paintCurveDot, paintCurveKey, paintCurveTicks, paintCurves, type Curve, type CurveScale } from './ladder-curves-paint.ts';
import { beyondCover, coverage, cumulative, groupLevels, groupSpan, type Cover, type Cumulative, type Grouped } from './levels-data.ts';
import { GROUPS, ROW_PX, ZOOM_STEPS, WheelZoom, bookFrame, groupsFor, holdsMark, offsetHolding, priceAtY as priceAtHeight, rowAtY, scaleRange, stepForScale } from './ladder-zoom.ts';
import { CELL_FIGURE, CELL_MARKED, EDGE, GUT_W, ZONE, distanceDigits, distanceStep, driftOf, dueToRoll, lanesAt, layLanes, rollStep, scaleEvery, type Lanes } from './ladder-lanes.ts';
import { WALL, pickWalls, type Wall } from './ladder-walls.ts';
import { askAt, binAt, heightOf, lowOf, rowBox, sideBox, type View } from './ladder-view.ts';
import { CLEAR, FONT, WINDOW_H, fill, leadFont, paintPart, paintPointed, paintTape, paintTicks, paintTotal, paintWindow, say, sayOver, sayWrapped, widthOf, type Rect, type TotalRow } from './ladder-paint.ts';
import { currentCoin } from '../coin.ts';
import { GestureRecognizer, axisPinchScale, bindTouch, type GestureHandlers, type Pt } from '../touch.ts';
import { dimOutside, mirrorStats, paintBand, type MirrorStats } from '../mirror.ts';
import type { InfoLine } from '../infobox.ts';
import { agoText, byPublication, distancePct, gutterLines, latestRowChange, venueCellLines, type ChangeFact, type HeatFact, type LevelFacts } from './ladder-info.ts';
import { BookSides, type FaceEnv } from './book-sides.ts';
import { BookSummary, SUMMARY_STRETCHES } from './book-summary.ts';
import { ViewPicker, type Miniature } from './book-picker.ts';
import { VenueStrip } from './book-strip.ts';
import { bookPlace, offeredViews, viewName, type BookView } from './book-view.ts';
import { BLOCK_FROM, BLOCK_H, BLOCK_LOW, paintFacts, paintReadout, paintStretches, shareText, type ReadSide, type Readout } from './book-head.ts';
import { byExchange, stretches, within, type BookSource } from './book-data.ts';
import { DEFAULT_REACH, LEAD_SHARE, REACHES, STRETCHES, middle, readReach, stepReach } from './book-steps.ts';
import { distanceWeights, readLadderLength } from './ladder-weight.ts';
import { isPhone, onLayoutMode } from '../device.ts';
import { openMenu } from '../menu.ts';
import { CueLayer } from './ladder-cue-layer.ts';
import { meanwhile, tradedInRow, type Cell, type CueBoard } from './ladder-cues.ts';
import { heatTone, paintStrip } from './ladder-cue-paint.ts';
import type { CueLookSetting, HeatKind, Sense } from './ladder-cue-settings.ts';
import { barPieces, pieceAt, rankVenues, venueCode, type BarPiece } from './ladder-pieces.ts';
import { drawVenueMark } from '../venue-marks.ts';
import { PullHistory, pullBase, readPullWindow, type PullRows } from './pull-stack.ts';
import { lineSide } from '../price-line.ts';
import { t, tn } from '../i18n.ts';
import { downLength, paintDown, textRunsDown } from '../vertical-text.ts';
import { replaying } from '../replay/clock.ts';
import { FitGrid } from '../ui/fit-grid.ts';
import { pixelRatio, sharpens } from '../pixel-ratio.ts';
import { candleTone } from '../candle-colours.ts';
import { HAND_MS, paneFrames, type PaneJob } from './pane-frames.ts';

/** A row's height at rest (a step just chosen); a zoom draws taller rows until it regroups (ladder-zoom.ts). */
const ROW_H = ROW_PX;
/**
 * The canvas's own head: the answer (a phone says it in the panel's row), under it both sides by stretch or what is read (book-head.ts), and the line over
 * the lanes that says what each holds; that line is taller where the exchanges' columns are too narrow for a mark and carry their names upright.
 */
const ANSWER_H = 25, LANES_H = 20, NAMES_H = 16, BLOCK_GAP = 4;
/** How long the pointer still finds a change at a row, so a cell that went quiet reads "a minute ago" and not nothing. */
const CHANGE_HOVER_MS = 120_000;
/** A window as the popup says it: "15 s", "1 min". */
const windowText = (s: number): string => s < 60 ? t('{n} s', { n: s }) : t('{n} min', { n: s / 60 });
/** Dragging the scale zooms on a desktop: how far to drag to double it (a step is 2 to 2.5 times). */
const DRAG_PX_PER_DOUBLE = 90;
/** The longest step one wheel frame takes: a frame after the page was hidden moves the book no further than a frame at 20 fps would. */
const WHEEL_DT_MAX_MS = 50;
/** Single: the least width of one exchange's book beside the others. */
const BOOK_MIN_W = 250;
/** A pane narrower than this draws no book (it is hidden: it has no size), and lights nothing. */
const MIN_BOOK_W = 80;
/** A step as the Group list writes it: as it is, or in decimals once it is small enough that it would read "2e-9". */
const stepText = (step: number): string => step >= 1e-4 ? String(step) : fmtPrice(step, step);

/** A usual row's bar and a wall's: the walls are what stands out of the book. A pale colour on a light ground needs more of itself. */
const quietOf = (p: { dark: boolean }): number => p.dark ? 0.42 : 0.5, STRONG = 1;
/** The rows whose size is written: the walls, the row read, and the largest quarter; one that is written stays until it is clearly out of it. */
const FIGURED = 0.75, FIGURED_HOLD = 0.88;
/** The wheel's way (px) and a pinch's (times) from one reach to the next in Both sides, and the least time between two of the wheel's. */
const REACH_WHEEL_PX = 90, REACH_PINCH = 1.4, REACH_REST_MS = 140;
/** How far a mouse may move in a press that is one, and not a drag. */
const CLICK_PX = 4;
/** The room above and below a row's bar: 2 px at rest, a little more as a zoom makes the rows taller, so the bars stay bars. */
const barInset = (rh: number): number => rh < 12 ? 1 : Math.max(2, Math.round(rh * 0.12));
/** A Compact bar's piece narrower than this joins the smaller venues' piece at the end of the bar. */
const PIECE_MIN_PX = 3;
/** How long the Compact bar keeps its venue order while the venues stay the same (it is made again when they change). */
const ORDER_HOLD_MS = 300_000;
/** The bars' scale and the totals' hold until the largest falls under this share of it, so the lanes do not breathe with the largest order. */
const SCALE_HOLD = 0.8;
/** The venue a book belongs to, as a popup names it: "Binance BTCUSDT". */
const bookName = (id: string): string => `${venueLabel(id)} ${id.split(':').slice(1).join(':')}`;
/** A distance from the price without its sign, as the readout says it: "0.83%", "1.2%", "12%". */
const farWords = (share: number): string => { const pct = Math.abs(share) * 100; return `${pct < 1 ? pct.toFixed(2) : pct < 10 ? pct.toFixed(1) : Math.round(pct)}%`; };
/** The pull/stack's changes (it keeps dollars) in the page's units: in coins each row's change over the price in the row's middle, as the rows are (units.ts). */
function pullInUnits(rows: PullRows, g: Pick<Grouped, 'bin0' | 'step'>): PullRows {
  if (!inCoins()) return rows;
  const toCoins = (side: Float64Array): Float64Array => side.map((v, i) => v / ((g.bin0 + i + 0.5) * g.step));
  return { bid: toCoins(rows.bid), ask: toCoins(rows.ask), touched: rows.touched };
}

export { venueLabel };

/** The flow column's ranking window, as the popup says it. */
const rankText = (rank: AppState['cvd']['rank']): string => rank === '15m' ? t('{n} min', { n: 15 }) : t('{n} h', { n: rank === '1h' ? 1 : 24 });

/** What a zoom holds still: the live price where its window is (`onMark`; the price as it is at each moment, not the one at the start), or `price` at height `y`. */
interface Anchor { onMark: boolean; price: number; y: number }
/** A pointer drag in progress: the book moving with the pointer, or the scale zooming about its anchor from where it started. */
type Drag = { kind: 'pan'; y: number; offset: number } | { kind: 'zoom'; from: number; scale: number; anchor: Anchor };

/**
 * One book as it is drawn: the whole of the venues chosen, or one exchange's in Single mode. The bars, the walls and the totals are laid out from the
 * dollars (`usd`), so the picture is the same in either units; every figure and box says the page's units (`said`; units.ts).
 */
interface Book {
  /** Its left edge on the canvas and its width, its place among the books, and its lanes on the canvas. */
  x: number; w: number; column: number; lanes: Lanes;
  /** The one exchange it shows (Single). */
  id: string | null;
  usd: Grouped; said: Grouped; cum: Cumulative; cumSaid: Cumulative;
  /** The books its rows are made of. */
  ids: readonly string[];
  /** Compact: the exchanges' order over the book, as places in the grouping, and in its bars: the same, but one held alight comes first, so its orders stand in a row from the scale. */
  order: readonly number[] | null;
  stack: readonly number[] | null;
  curves: readonly Curve[];
  cover: Cover | null;
  /** Whether the grouping holds the rows between the view and the price, so there are running totals. */
  totals: boolean;
}
/** What the drawing of a book worked out and the pointer asks about. */
interface Laid {
  /** What a bar as long as the lane is wide would hold on a row. */
  fullAt(bin: number): number;
  walls: ReadonlyMap<number, Wall>;
  pull: PullRows | null; pullSaid: PullRows | null;
  scale: CurveScale | null;
  keys: readonly { x0: number; x1: number }[];
}
/** A book's head on the canvas: where its block begins, that block's height, and whether the book is low (one line instead of three). */
interface HeadBox { top: number; h: number; low: boolean }
/** A thing under the pointer: the box around it, and what is said of it; without lines of its own its whole row is read, `first` naming the exchange it belongs to. */
interface Pointed { lines: InfoLine[] | null; box: Rect | null; first?: string }

/**
 * The order book: its head and its settings, and what is under them, which is one of four views (book-view.ts). By price and By exchange are drawn here:
 * a scale of prices with the orders on its left and the totals on its right, the exchanges' columns beside them (`aggregated`), or a book for each
 * exchange (`single`). Both sides and Summary are drawn by book-sides.ts and book-summary.ts.
 */
export class LadderPane {
  readonly root = document.createElement('section');
  readonly controls = document.createElement('div');
  #scroller = document.createElement('div');
  /**
   * Two canvases laid over each other: the material (the bars, cells, running-total area, the scale's ground and what lies under the bars) below, and
   * the ink (every word, mark, line and box, and the pointer) above. A cue lights the material and the words stay clear above it: a wash laid over the
   * words would have washed them too (Sol, 2026-10-22), and repainting only a cell's material under still ink costs a fraction of a repaint of
   * both. Stacked, they look exactly as one canvas drew them: the pointer and the touch handlers are the ink's.
   */
  #matCanvas = document.createElement('canvas');
  #canvas = document.createElement('canvas');
  #mat: CanvasRenderingContext2D;
  #ctx: CanvasRenderingContext2D;
  /** What lights when a venue's displayed depth changes, the heat under each cell, and the gutter's marks (panes/ladder-cue-layer.ts). */
  #cues: CueLayer;
  /** The one key of its settings (a phone has them behind the panel's own key), and the panel it opens. */
  #gear = el('button', { type: 'button', class: 'icon-btn book-gear', ariaLabel: `${t('Settings')}: ${t('Order Book')}`, tip: t('Settings') });
  #panel: Panel | null = null;
  #w = 0; #h = 0; #dpr = 1;
  /** Where the rows stand: how many rows the price's bin is off the middle line (positive: lower). It may be a fraction while a hand or a zoom moves the book. */
  #offsetRows = 0;
  /**
   * Whether the book follows the price: the rows stand still while it moves among them and roll back under it once it is `ZONE` rows from the middle
   * (`ladder-lanes.ts`). Off once a hand has taken the book away from the price, until it is put back.
   */
  #follow = true;
  /** The step and the price's bin the rows were last laid out for (`#hold`). */
  #at = { step: 0, bin: 0 };
  /** The scale rolling to a place: its frame, where to, and when the last roll began. */
  #rollFrame = 0; #rollEnd = 0; #rolledAt = -Infinity;
  #palette = PALETTES.light!;
  #idsKey = '';
  /** The Compact bar's venue order, the venues it was made for and when (see `#venueOrder`). */
  #order: { key: string; order: string[]; at: number } | null = null;
  /**
   * The one exchange whose book is shown and counted, chosen by its key or in the settings, or null for all of them (in memory only: a reload shows the
   * whole book); and the one whose parts are alight while its key is pointed at.
   */
  #only: string | null = null;
  #lit: string | null = null;
  #sides = new BookSides();
  #summary = new BookSummary();
  #picker!: ViewPicker;
  #strip!: VenueStrip;
  /** Back to the price, over the rows while a hand has taken the book away from it. */
  #back!: HTMLButtonElement;
  #reachSelect!: HTMLSelectElement;
  /** The whole pane's height (the exchanges' keys take some of it: whether they stand there is judged on this, never on what they leave). */
  #tall = 0;
  /** The rows whose size is written, by book, side and index (`FIGURED`). */
  #figures = { step: 0, held: new Set<string>() };
  /** What the wheel has gathered toward the next reach, and when the last one was taken; the reach a pinch started at. */
  #reachWheel = { sum: 0, at: -Infinity };
  #reachPinch: number | null = null;
  /** The rows that are walls, by book, side and the row's own index, so that a wall stays one until it clearly is none; and the scales held (`SCALE_HOLD`). */
  #walls = { step: 0, held: new Set<string>() };
  #fulls = new Map<string, number>();
  #hover: { x: number; y: number } | null = null;
  /**
   * Where a mouse pointer is over the book, in the window's pixels (null when it is not): its row's price is shared with the map (`#shareRow`),
   * found against the canvas where it is now (a Single book scrolled sideways under a resting pointer).
   */
  #mouse: { x: number; y: number } | null = null;
  /** The wheel's goal for the scale and the frames that follow it (see WheelZoom), with what the zoom holds still. */
  #wheel = new WheelZoom();
  #wheelFrame = 0; #wheelAt = 0;
  #wheelAnchor: Anchor | null = null;
  /**
   * How tall the rows of `step` are drawn: `ROW_H` once a step is chosen (the Group list, Auto, a reset, a layout), taller as a zoom swells them
   * towards the next step. Kept in memory only (a reload draws the saved step at `ROW_H`), and let go as soon as the book's step is another.
   * `auto`: the zoom was made from Auto's step and has not regrouped, so the book stays at that step while the price moves (Auto judged again on a
   * tick would let the zoom go, even with the rows back at `ROW_H`); a zoom made under a chosen step never stands in for Auto.
   */
  #zoom = { step: 0, rowH: ROW_H, auto: false };
  /** What a press keeps read: a price, wherever its row goes, or a place in the head (`price` null). */
  #pin: { x: number; y: number; price: number | null } | null = null;
  #pinch: { scale: number; anchor: Anchor } | null = null;
  #fling = 0;
  /**
   * What the last frame drew, which gestures are read against (step 0 until a frame has data): the step and its rows' height (a zoom moves both
   * at once, before the next frame), the rows (`top`: the bin of row 0, which starts at `y0`), the middle line (`yc`), the live price's height
   * (`ym`) and where the rows end (`yEnd`).
   */
  #layout = { step: 0, rowH: ROW_H, rows: 0, head: 0, colW: 0, mark: 0, top: 0, y0: 0, yc: 0, ym: 0, yEnd: 0 };
  /** The lanes of a book (from its own left edge), where the live price is parked when it is out of the rows, as last drawn. */
  #lanes: Lanes | null = null;
  #parked: 'top' | 'bottom' | null = null;
  /** The steps the book groups by: BTC's, or BTC's moved to the price of the coin on screen. A saved step not on the list is Auto. */
  readonly #groups: readonly number[] = currentCoin().coin === 'BTC' ? GROUPS : groupsFor(currentCoin().price);
  /** The steps a zoom groups by: those and the ones between them (`ZOOM_STEPS`). */
  readonly #steps: readonly number[] = currentCoin().coin === 'BTC' ? ZOOM_STEPS : groupsFor(currentCoin().price, ZOOM_STEPS);
  #drag: Drag | null = null;
  #autoOption: HTMLOptionElement | null = null;
  /** Mirror-hover comparison for the book under the pointer, or null (read by tests, drawn on the canvas). */
  mirror: MirrorStats | null = null;
  /** The book's snapshots for pull/stack (taken only while it is on and the book is drawn). */
  #pull = new PullHistory();
  /** Which venues the Compact book's lines are drawn for, held a minute at a time (see ladder-curves.ts). */
  #curveRank = new CurveRanking();
  /** The books the ranking put among the lines whose reach was too short to draw one (named in the key's popup). */
  #curvesLeftOut: CurveVenue[] = [];
  /** The venue line under the pointer in the last frame (its place in the ranking), read by tests. */
  hoveredCurve: number | null = null;
  /** The line that was under the pointer in the frame before this one (`hoveredCurve` is cleared as a frame starts): its dashes are drawn, so they answer the pointer. */
  #heldCurve: number | null = null;
  /** The phone's row, settings and reading (pane-head.ts). */
  #phone: PaneHead | null = null;
  /** What each side holds by stretch, and exchange by exchange, as last drawn: the phone's reading. */
  #reading: (() => Reading) | null = null;

  constructor(host: HTMLElement, private store: Store, private kernels: Kernels, private hub: Pick<Hub, 'flow' | 'ensureFlow' | 'tape'> | null = null) {
    this.root.className = 'pane ladder';
    this.controls.className = 'pane-head';
    this.#scroller.className = 'ladder-scroll';
    this.#canvas.className = 'ink';
    this.#scroller.append(this.#matCanvas, this.#canvas);
    this.root.append(this.controls, this.#scroller);
    host.append(this.root);
    this.#mat = this.#matCanvas.getContext('2d')!;
    this.#ctx = this.#canvas.getContext('2d')!;
    this.#cues = new CueLayer({ mat: this.#mat, canvas: this.#matCanvas, dpr: () => this.#dpr, palette: () => this.#palette, shown: () => this.#cueShown(),
      view: () => ({ x0: this.#scroller.scrollLeft, x1: this.#scroller.scrollLeft + this.#w }) });
    this.#cues.setLook(this.store.state.ladderCues.look); this.#cues.setSense(this.store.state.ladderCues.sense);
    new ResizeObserver(() => this.#resize()).observe(this.#scroller);
    sharpens({ resize: () => this.#resize(), paint: () => { if (this.#suspended || this.root.hidden) return; this.#rowsDrawn = false; this.#render(); } });
    this.#bindInput();
    this.#buildControls();
  }

  /** The view that is on where the book stands now, and whether it is one of the two that are drawn elsewhere. */
  get view(): BookView { return this.store.state.bookViews[bookPlace()]; }
  get #face(): 'sides' | 'summary' | null { const view = this.view; return view === 'sides' || view === 'summary' ? view : null; }
  /** How the scale of prices is drawn: By price, or By exchange with its columns or its books. */
  #mode(): 'compact' | 'aggregated' | 'single' { return this.view !== 'venues' ? 'compact' : this.store.state.ladderMode === 'single' ? 'single' : 'aggregated'; }
  /** Both sides' rows as last drawn, and the Summary (read by tests and probes). */
  get faces(): { sides: BookSides; summary: BookSummary } { return { sides: this.#sides, summary: this.#summary }; }
  /** Show a view here; one opened from the Summary keeps what it opens at. */
  choose(view: BookView, at?: { price: number; ask: boolean }): void {
    const s = this.store.state, far = at && s.mark.price > 0 ? Math.abs(at.price / s.mark.price - 1) * 100 : 0;
    this.#unread(); if (at) this.#sides.open(at.price, at.ask);
    if (view === 'venues') this.#only = null;
    this.store.set({ bookViews: { ...s.bookViews, [bookPlace()]: view }, ...(far > s.bookReach ? { bookReach: REACHES.find(r => r >= far) ?? REACHES.at(-1)! } : {}) });
  }
  /** Header (grip target) for layout code. */
  get header(): HTMLElement { return this.controls; }
  /** The price step per row drawn by the last frame (the automatic one included); 0 before the first frame with data. */
  get step(): number { return this.#layout.step; }
  /** The zoom as it is now: pixels per unit of price, the rows' height, the offset and the price at a height, continuous (read by probes). */
  get zoom(): { scale: number; rowH: number; offset: number; follow: boolean; at: (y: number) => number } { return { scale: this.#scale(), rowH: this.#layout.rowH, offset: this.#offsetRows, follow: this.#follow, at: y => this.#priceAtHeight(y) }; }
  /** The price at the middle of the row at canvas height `y` as the book is laid out (the last frame, or the next one while a zoom waits for it), or null before one (read by tests). */
  priceAtY(y: number): number | null { return this.#layout.step > 0 ? this.#priceAt(this.#rowAt(y)) : null; }
  setPalette(name: string): void { this.#palette = paletteOf(name); this.invalidate(); }
  /** Put the book back on the price, at the scale it has. */
  recenter(): void { this.#stopWheel(); this.#stopFling(); this.#follow = true; this.#rollTo(0); this.invalidate(); }

  /**
   * The wheel zooms smoothly (the scale follows the wheel over a few frames, about the current price, or about the pointer with Alt or once the book
   * is scrolled), dragging the book moves it, dragging the scale of prices zooms the same way as the hand moves, and a double-click puts both back. A
   * press without a drag keeps a row read. In Both sides the wheel changes how far the book reaches.
   */
  #bindInput(): void {
    const c = this.#canvas;
    const local = (e: MouseEvent) => { const r = c.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; };
    c.tabIndex = 0; c.setAttribute('role', 'application'); c.ariaLabel = t('Order Book');
    c.addEventListener('wheel', e => {
      if (e.shiftKey) return; // Shift+wheel scrolls Single mode's books sideways
      const lines = e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? this.#h : 1, pinch = e.ctrlKey ? 8 : 1;
      if (this.#face) { e.preventDefault(); if (this.#face === 'sides') this.#wheelReach(e.deltaY * lines * pinch); return; }
      e.preventDefault();
      if (!(this.#layout.step > 0)) return;
      this.#stopRoll();
      const range = scaleRange(this.#steps);
      // Zooming holds the current price where it is, so the book swells and shrinks around it instead of sliding past; once the book has been
      // scrolled off the price (or with Alt held) it zooms about the pointer instead.
      this.#wheelAnchor = this.#anchor(local(e).y, e.altKey);
      this.#wheel.add(e.deltaY * lines * pinch, Math.log(this.#scale()), Math.log(range.min), Math.log(range.max));
      this.#followWheel();
    }, { passive: false });
    let from: Pt | null = null;
    c.addEventListener('pointerdown', e => {
      if (e.pointerType === 'touch' || e.button !== 0) return;
      const { x, y } = local(e); from = { x, y };
      if (this.#face || !(this.#layout.step > 0) || y < this.#layout.head || this.#onParked(x, y)) return;
      this.#stopWheel(); this.#stopRoll(); this.#stopFling();
      this.#drag = this.#onScale(x) ? { kind: 'zoom', from: y, scale: this.#scale(), anchor: this.#anchor(y, e.altKey) } : { kind: 'pan', y, offset: this.#offsetRows };
      c.setPointerCapture(e.pointerId);
    });
    c.addEventListener('pointermove', e => {
      if (e.pointerType === 'touch') return;
      const { x, y } = local(e), drag = this.#drag;
      this.#mouse = { x: e.clientX, y: e.clientY };
      // A press that has not moved is not a drag yet: the row under it stays read.
      const still = from !== null && Math.hypot(x - from.x, y - from.y) < CLICK_PX;
      if (drag && still) return;
      if (drag) { from = null; this.#pin = null; this.#hover = null; this.#shareRow(null); }
      if (drag?.kind === 'zoom') this.#zoomDrag(drag, y); // up zooms in, down out
      else if (drag?.kind === 'pan') this.#pan(drag, y);
      else { this.#point({ x, y }); this.#shareRow(this.#mouse); }
      this.#cursor(x, y); if (!this.#face) this.invalidate();
    });
    const release = (e: PointerEvent, pressed: boolean) => {
      if (e.pointerType === 'touch') return;
      const was = this.#drag, { x, y } = local(e); this.#drag = null;
      if (c.hasPointerCapture(e.pointerId)) c.releasePointerCapture(e.pointerId);
      if (pressed && from) this.#pressAt(x, y); else if (was) this.#letGo(was.kind === 'pan');
      from = null; this.#cursor(x, y); this.invalidate();
    };
    c.addEventListener('pointerup', e => release(e, true)); c.addEventListener('pointercancel', e => release(e, false));
    c.addEventListener('pointerleave', e => { if (e.pointerType === 'touch') return; this.#mouse = null; this.#point(null); this.#shareRow(null); });
    c.addEventListener('dblclick', e => { if (this.#face === 'sides') { this.#unread(); this.#reachTo(DEFAULT_REACH); } else if (!this.#face && local(e).y >= this.#layout.head) { this.#unread(); this.#reset(); } });
    c.addEventListener('keydown', e => { if (!e.ctrlKey && !e.metaKey && !e.altKey && this.#byKey(e.key)) { e.preventDefault(); e.stopPropagation(); } });
    this.#scroller.addEventListener('scroll', () => this.#shareRow(this.#mouse), { passive: true });
    bindTouch(c, new GestureRecognizer(this.#touchHandlers()));
    // The hand on the book, however it acts (a mouse, a pen or a finger): its drawings go first in the turns for a moment (`#job`).
    const hand = (): void => { this.#handAt = performance.now(); };
    for (const type of ['pointerdown', 'pointermove', 'pointerup', 'pointerleave', 'wheel', 'dblclick', 'keydown'] as const) c.addEventListener(type, hand, { passive: true });
    this.#scroller.addEventListener('scroll', hand, { passive: true });
  }

  /** Put the book back on the price at the automatic grouping, its rows at their height at rest. */
  #reset(): void { this.#zoom = { step: 0, rowH: ROW_H, auto: false }; this.recenter(); this.store.set({ grouping: 'auto' }); this.invalidate(); }

  /* What is read, in whichever view is on: under the pointer or a finger (`#point`), or kept by a press (`#pressAt`). */

  /** The pointer or a finger is at `at`, or gone (null). What a press keeps read stays under a mouse; a finger that moves reads what it is on. */
  #point(at: Pt | null, finger = false): void {
    const face = this.#face;
    if (face === 'summary') { if (this.#summary.point(at)) this.invalidate(); return; }
    if (face === 'sides') { if (finger && at && this.#sides.pinned) this.#sides.letGo(); if (this.#sides.point(at, finger)) this.invalidate(); return; }
    if (this.#pin) { if (!finger || !at) return; this.#pin = null; }
    this.#hover = at; this.invalidate();
  }
  /** A press or a tap: the live price waiting at the edge brings the book back to it, a row stays read, and the same row or the figures let it go. */
  #pressAt(x: number, y: number): void {
    const face = this.#face;
    if (face === 'summary') { const q = this.#summary.at(x, y); if (q) this.choose('sides', q); return; }
    if (face === 'sides') { if (this.#sides.tap(x, y)) { this.#shareRow(this.#mouse); this.invalidate(); } return; }
    const l = this.#layout, was = this.#pin; if (!(l.step > 0)) return;
    if (this.#onParked(x, y)) { this.#unread(); this.recenter(); return; }
    const price = y >= l.head && y < l.yEnd ? this.#priceAt(this.#rowAt(y)) : null;
    if (was && (price === null || (was.price !== null && Math.floor(was.price / l.step + 1e-6) === Math.floor(price / l.step + 1e-6) && Math.abs(was.x - x) < l.colW / 2))) { this.#unread(); return; }
    this.#pin = { x, y, price }; this.#hover = { x, y }; this.invalidate();
  }
  /** Nothing is read any more. */
  #unread(): void { this.#pin = null; this.#hover = null; this.#sides.letGo(); this.#summary.point(null); this.invalidate(); }
  /** The keyboard, with the book in focus: the arrows go from row to row (and side to side), + and − zoom, Escape lets go, Home puts the book back. True where the key did something. */
  #byKey(key: string): boolean {
    const face = this.#face, up = key === 'ArrowUp' ? -1 : key === 'ArrowDown' ? 1 : 0, over = key === 'ArrowLeft' ? -1 : key === 'ArrowRight' ? 1 : 0, zoom = key === '+' || key === '=' ? -1 : key === '-' ? 1 : 0;
    if (key === 'Escape') { if (!this.#pin && !this.#hover && !this.#sides.pinned && !this.#summary.chosen) return false; this.#unread(); return true; }
    if (face === 'summary') {
      if (up || over) this.#summary.move(up || over); else if (key === 'Enter' || key === ' ') { const q = this.#summary.chosen; if (!q) return false; this.choose('sides', q); } else return false;
    } else if (face === 'sides') {
      if (up || over) this.#sides.move(up, over); else if (zoom) this.#reachTo(stepReach(this.store.state.bookReach, zoom)); else if (key === 'Home') { this.#unread(); this.#reachTo(DEFAULT_REACH); } else return false;
    } else {
      const l = this.#layout, orders = this.#lanes?.orders; if (!(l.step > 0) || !orders) return false;
      if (up) { const price = (Math.floor((this.#pin?.price ?? l.mark) / l.step + 1e-6) + 0.5 - up) * l.step; this.#pin = { x: this.#pin?.x ?? orders.x + orders.w / 2, y: 0, price }; }
      else if (zoom) { this.#zoomScale(this.#scale() * 2 ** (-zoom / 2), this.#anchor(l.yc, false)); this.#letGo(false); }
      else if (key === 'Home') { this.#unread(); this.#reset(); } else return false;
    }
    this.invalidate(); return true;
  }
  /** Both sides: how far from the price the book is shown. */
  #reachTo(reach: AppState['bookReach']): void { if (reach !== this.store.state.bookReach) this.store.set({ bookReach: reach }); }
  #wheelReach(delta: number): void {
    const w = this.#reachWheel, now = performance.now();
    if (Math.sign(delta) !== Math.sign(w.sum) || now - w.at > 1_000) w.sum = 0;
    w.sum += delta; if (Math.abs(w.sum) < REACH_WHEEL_PX || now - w.at < REACH_REST_MS) return;
    w.at = now; const by = w.sum > 0 ? 1 : -1; w.sum = 0; this.#reachTo(stepReach(this.store.state.bookReach, by));
  }

  /**
   * A finger: a tap keeps a row read (tap it again to let it go), held or, in Both sides, moved over the rows it reads the one it is on, dragging moves
   * the scale of prices and it keeps going after the lift, pinching zooms as the wheel does, and a double tap puts the book back.
   */
  #touchHandlers(): GestureHandlers {
    const read = (p: Pt): void => this.#point(p, true), gone = (): void => { if (this.#pin === null && !this.#sides.pinned) this.#point(null, true); };
    return {
      down: () => { this.#stopFling(); this.#stopWheel(); this.#stopRoll(); },
      tap: p => this.#pressAt(p.x, p.y),
      doubleTap: p => { if (this.#face === 'summary') return; if (!this.#face && p.y < this.#layout.head) return; this.#unread(); if (this.#face) this.#reachTo(DEFAULT_REACH); else this.#reset(); },
      // A hold reads on from a pinned row, which is pinned again should it turn out to have been a tap.
      hold: p => { const pin = this.#pin, back = this.#sides.keep(); read(p); return () => { this.#pin = pin; back(); this.invalidate(); }; }, holdMove: read, holdEnd: gone,
      panStart: p => { if (this.#face) { read(p); return; } this.#unread(); if (this.#layout.step > 0) this.#drag = { kind: 'pan', y: p.y, offset: this.#offsetRows }; },
      pan: (_d, p) => { if (this.#face) read(p); else if (this.#drag?.kind === 'pan') this.#pan(this.#drag, p.y); },
      panEnd: v => {
        if (this.#face) { gone(); return; }
        const was = this.#drag; this.#drag = null; this.invalidate();
        if (was?.kind !== 'pan') return;
        if (v && !this.#still() && Math.abs(v.y) > 0.08) this.#startFling(v.y); else this.#letGo(true);
      },
      pinchStart: info => {
        this.#unread(); this.#stopFling(); this.#stopWheel(); this.#stopRoll(); this.#drag = null;
        if (this.#face) { this.#reachPinch = this.#face === 'sides' ? REACHES.indexOf(this.store.state.bookReach) : null; return; }
        if (!(this.#layout.step > 0)) return;
        this.#pinch = { scale: this.#scale(), anchor: this.#anchor(info.mid.y, false) };
      },
      pinch: info => {
        // Fingers spreading apart is zooming in: the scale follows their separation.
        const by = axisPinchScale(info.start.dy, info.now.dy);
        if (this.#reachPinch !== null) { this.#reachTo(REACHES[Math.max(0, Math.min(REACHES.length - 1, this.#reachPinch - Math.round(Math.log(by) / Math.log(REACH_PINCH))))]!); return; }
        const z = this.#pinch; if (z) this.#zoomScale(z.scale * by, z.anchor);
      },
      pinchEnd: () => { if (this.#pinch) this.#letGo(false); this.#pinch = null; this.#reachPinch = null; },
      cancel: () => { this.#drag = null; this.#pinch = null; this.#reachPinch = null; gone(); },
    };
  }
  /** A drag moving the book: the rows go with the hand. */
  #pan(drag: Extract<Drag, { kind: 'pan' }>, y: number): void { this.#offsetRows = drag.offset + (y - drag.y) / this.#layout.rowH; this.invalidate(); }
  /**
   * The hand lets the book go: it goes on following the price where that is still near the middle, and stays at its prices otherwise. After a move the
   * rows settle on whole ones, so none is cut at the head.
   */
  #letGo(moved: boolean): void {
    const l = this.#layout; if (!(l.step > 0)) return;
    const to = moved ? Math.round(this.#offsetRows) : this.#offsetRows;
    this.#follow = Math.abs(driftOf(l.mark, l.step, to)) <= ZONE;
    if (moved) this.#rollTo(to);
  }
  #startFling(vy: number): void {
    this.#stopFling();
    const rowH = this.#layout.rowH;
    let v = Math.max(-4, Math.min(4, vy)) / rowH, last = performance.now();
    const step = (now: number): void => {
      const dt = Math.min(48, now - last); last = now;
      this.#offsetRows += v * dt; this.invalidate();
      v *= Math.exp(-dt / 260);
      if (Math.abs(v) * rowH < 0.04 || document.hidden) { this.#fling = 0; this.#letGo(true); return; }
      this.#fling = requestAnimationFrame(step);
    };
    this.#fling = requestAnimationFrame(step);
  }
  #stopFling(): void { if (this.#fling) { cancelAnimationFrame(this.#fling); this.#fling = 0; } }

  /** Whether the page is asked to keep still. */
  #still(): boolean { return typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches; }
  /** Roll the scale until the price's row is `to` rows off the middle, over a few frames; at once where motion is unwanted, the page is hidden or the way is longer than half the rows. */
  #rollTo(to: number): void {
    this.#stopRoll();
    if (Math.abs(to - this.#offsetRows) < 1e-9) return;
    this.#rolledAt = performance.now();
    if (this.#still() || document.hidden || Math.abs(to - this.#offsetRows) > this.#layout.rows / 2) { this.#offsetRows = to; this.invalidate(); return; }
    this.#rollEnd = to;
    let last = this.#rolledAt;
    const tick = (now: number): void => {
      this.#offsetRows = rollStep(this.#offsetRows, this.#rollEnd, Math.min(48, now - last)); last = now;
      this.#rollFrame = this.#offsetRows === this.#rollEnd ? 0 : requestAnimationFrame(tick);
      this.invalidate();
    };
    this.#rollFrame = requestAnimationFrame(tick);
  }
  #stopRoll(): void { if (this.#rollFrame) { cancelAnimationFrame(this.#rollFrame); this.#rollFrame = 0; } }
  /** Whether a hand or its momentum moves the book now. */
  #held(): boolean { return this.#drag !== null || this.#pinch !== null || this.#fling !== 0 || this.#wheel.active; }
  /**
   * The rows stand still while the price moves among them: its bin moving by a row moves the offset the other way. Another step puts the price back in
   * the middle, or, where the book was taken away from it, keeps the prices in the middle there.
   */
  #hold(step: number, mark: number): void {
    const bin = Math.floor(mark / step), was = this.#at;
    if (was.step === step) {
      const by = was.bin - bin;
      if (by) { this.#offsetRows += by; if (this.#drag?.kind === 'pan') this.#drag.offset += by; if (!this.#follow) this.#rollEnd += by; }
    } else if (was.step > 0) {
      this.#stopRoll();
      this.#offsetRows = this.#follow ? 0 : Math.round((was.bin + 0.5 + this.#offsetRows) * was.step / step - (bin + 0.5));
    }
    this.#at = { step, bin };
  }

  /** Whether canvas column `x` is on the scale of a book (the zoom handle). */
  #onScale(x: number): boolean { const { colW } = this.#layout, s = this.#lanes?.scale; if (!s || !(colW > 0)) return false; const at = x % colW; return at >= s.x && at < s.x + s.w; }
  /** Whether the pointer is on the live price waiting at the edge of the rows. */
  #onParked(x: number, y: number): boolean { const l = this.#layout; return this.#parked !== null && this.#onScale(x) && (this.#parked === 'top' ? y >= l.head && y < l.head + 30 : y >= l.yEnd - 30 && y < l.yEnd); }
  #cursor(x: number, y: number): void {
    const face = this.#face;
    this.#canvas.style.cursor = face ? (face === 'summary' ? this.#summary.at(x, y) !== null : this.#sides.reads(x, y)) ? 'pointer' : 'default'
      : this.#drag ? (this.#drag.kind === 'pan' ? 'grabbing' : 'ns-resize') : this.#onParked(x, y) ? 'pointer' : y < this.#layout.head ? 'default' : this.#onScale(x) ? 'ns-resize' : 'grab';
  }
  /** The row under canvas height `y`, clamped to the rows drawn (the middle row for a point over the header). */
  #rowAt(y: number): number {
    const { rows, head, y0, rowH, yc, yEnd } = this.#layout;
    // Inside the rows drawn: a last row starting a fraction above the foot rounds out of view (`yEnd - 1` is the last pixel of a row).
    return Math.max(0, Math.min(rows - 1, rowAtY(Math.min(yEnd - 1, y < head ? yc : y), y0, rowH)));
  }
  /** The price in the middle of row `row` of the last frame. */
  #priceAt(row: number): number { const l = this.#layout; return (l.top - row + 0.5) * l.step; }
  /** The price at height `y` as the book is laid out now (continuous, within the rows: the price a zoom about the pointer holds there). */
  #priceAtHeight(y: number): number {
    const l = this.#layout;
    return priceAtHeight({ mark: l.mark, step: l.step, rowH: l.rowH, offset: this.#offsetRows, yc: l.yc, y: Math.max(l.head, Math.min(l.yEnd, y)) });
  }
  /** Pixels per unit of price: the zoom, as the book is now (a zoom changes it at once, before the next frame). */
  #scale(): number { const l = this.#layout; return l.rowH / l.step; }
  /** What a zoom started at height `y` holds still (see `holdsMark`): the live price where its window is, or the price at that height. */
  #anchor(y: number, alt: boolean): Anchor {
    const l = this.#layout;
    if (holdsMark({ follow: this.#follow, alt, mark: l.mark })) return { onMark: true, price: l.mark, y: l.ym };
    const at = Math.max(l.head, Math.min(l.yEnd, y));
    return { onMark: false, price: this.#priceAtHeight(at), y: at };
  }
  /** The scale a drag of the prices has reached at pointer height `y`: doubled for each `DRAG_PX_PER_DOUBLE` up, halved for each down. */
  #zoomDrag(drag: Extract<Drag, { kind: 'zoom' }>, y: number): void { this.#zoomScale(drag.scale * 2 ** ((drag.from - y) / DRAG_PX_PER_DOUBLE), drag.anchor); }
  /**
   * Zoom to `scale` (pixels per unit of price, within the list's range), holding `anchor` still: the live price in its window (as it is now: it moves
   * while the hand does), or a price at a height. The step follows the scale (`stepForScale`); the grouping is saved only when it changes to a
   * step of the list (the automatic one, off the list, stays Auto while the zoom keeps it).
   */
  #zoomScale(scale: number, anchor: Anchor): void {
    const l = this.#layout;
    if (!(l.step > 0) || !(scale > 0)) return;
    const range = scaleRange(this.#steps), s = Math.max(range.min, Math.min(range.max, scale));
    const step = stepForScale(s, l.step, this.#steps), rowH = step * s, mark = this.store.state.mark.price > 0 ? this.store.state.mark.price : l.mark;
    this.#offsetRows = offsetHolding({ mark, step, rowH, price: anchor.onMark ? mark : anchor.price, y: anchor.y, yc: l.yc });
    this.#at = { step, bin: Math.floor(mark / step) };
    this.#zoom = { step, rowH, auto: step === l.step && this.store.state.grouping === 'auto' && (this.#zoom.auto || this.#zoom.step === step) };
    const regrouped = step !== l.step;
    // Later events in the same frame build on this one, and the pointer reads the rows as the next frame draws them (the row under it is shared
    // with the map before that frame comes: a regroup left the last frame's top bin beside the new step, a row half the price away).
    const f = bookFrame({ mark, step, rowH, offset: this.#offsetRows, head: l.head, h: this.#h });
    l.step = step; l.rowH = rowH; l.mark = mark; l.top = f.top; l.rows = f.rows; l.y0 = f.y0; l.yc = f.yc; l.yEnd = f.yEnd; l.ym = f.yc + driftOf(mark, step, this.#offsetRows) * rowH;
    // A regroup shares no row until the frame of the new step is drawn.
    if (regrouped) this.#rowsDrawn = false;
    if (regrouped && this.#steps.includes(step) && this.store.state.grouping !== step) this.store.set({ grouping: step });
    this.invalidate();
  }
  /** The wheel's frames: the scale follows the wheel's goal until it is there (WheelZoom); nothing runs while the page is hidden. */
  #followWheel(): void {
    if (this.#wheelFrame || !this.#wheel.active) return;
    this.#wheelAt = performance.now();
    const tick = (now: number): void => {
      this.#wheelFrame = 0;
      // A frame that comes late (the page was hidden, the machine busy) moves the book as one frame would, never the whole rest of the zoom at once.
      const dt = Math.min(WHEEL_DT_MAX_MS, now - this.#wheelAt); this.#wheelAt = now;
      const next = this.#wheel.advance(Math.log(this.#scale()), dt), anchor = this.#wheelAnchor;
      if (next === null || !anchor) return;
      this.#zoomScale(Math.exp(next), anchor);
      if (this.#wheel.active) this.#wheelFrame = requestAnimationFrame(tick); else this.#letGo(false);
    };
    this.#wheelFrame = requestAnimationFrame(tick);
  }
  #stopWheel(): void { this.#wheel.stop(); if (this.#wheelFrame) { cancelAnimationFrame(this.#wheelFrame); this.#wheelFrame = 0; } }
  invalidate(): void { if (this.#suspended) { this.#owed = true; return; } paneFrames.request(this.#job); }
  /**
   * Its drawing in the turns it shares with the map and the panes (pane-frames.ts): after the map, where the frame still has room (a levels frame
   * redraws both, 7 to 11 ms each), and first for `HAND_MS` after the hand moved on it (a hover, a drag, the wheel).
   */
  readonly #job: PaneJob = {
    first: () => performance.now() - this.#handAt < HAND_MS,
    run: () => { this.#rowsDrawn = false; this.#render(); this.#shareRow(this.#mouse); },
  };
  #handAt = -Infinity;

  /** Whether the last frame drew the book's rows (`#layout` is theirs): not while it waits for a book, in a replay, or with no venue on. */
  #rowsDrawn = false;
  /**
   * Share the book's row under the pointer at `client` (the window's pixels; null: none) with the page (`bookHover`), as the map shares its pointer's
   * moment: the map and the flow column's price strip draw its price, in the colour of the side the book has there (in the price's own row, the asks
   * above the price and the bids below it). Only over rows drawn and while nothing is dragged; the store is told only when the row, its grouping or
   * its side changed. Looked at again after every frame, since the book moves under a pointer resting on it as the price moves.
   */
  #shareRow(client: { x: number; y: number } | null): void {
    const box = client ? this.#canvas.getBoundingClientRect() : null, at = client && box ? { x: client.x - box.left, y: client.y - box.top } : null;
    const l = this.#layout, row = at === null || !this.#rowsDrawn || this.#drag || !(l.step > 0) || at.y < l.head || at.y >= l.yEnd ? -1 : rowAtY(at.y, l.y0, l.rowH);
    let next: AppState['bookHover'] = this.#face === 'sides' ? this.#sides.shared : null;
    if (at && !this.#face && row >= 0 && row < l.rows) {
      const bin = l.top - row, ask = askAt({ top: l.top, y0: l.y0, rowH: l.rowH, markBin: Math.floor(l.mark / l.step), ym: l.ym }, bin, at.y);
      next = { lo: bin * l.step, step: l.step, side: ask ? 'ask' : 'bid' };
    }
    const cur = this.store.state.bookHover;
    if (next === cur || (next && cur && Math.abs(next.lo - cur.lo) < next.step * 1e-6 && next.step === cur.step && next.side === cur.side)) return;
    this.store.set({ bookHover: next });
  }
  /** Covered by a view of its own (the phone's Candle tab): nothing is drawn until it shows again (pull/stack still takes its snapshots as the frames arrive). */
  #suspended = false; #owed = false;
  /**
   * Covered (the phone's Tape tab) or not. A covered book lights nothing and what was lit is let go; it is drawn again when it shows, whether or not
   * data came meanwhile, so no cue is left painted on the canvas for the first look at it (it may have been covered with cells lit).
   */
  setSuspended(on: boolean): void { if (on === this.#suspended) return; this.#suspended = on; if (on) this.#cues.stop(); else { this.#owed = false; this.invalidate(); } }
  /** Whether the book is on screen and live: the page is visible, the pane is not covered, hidden (switched off, or by the phone's tabs: it has no size then) or in replay. */
  #cueShown(): boolean { return this.#face === null && !document.hidden && !this.#suspended && !this.root.hidden && this.#w >= MIN_BOOK_W && !replaying(); }
  /** The cue settings changed (or another coin's book begins): the layer takes the look, and the book is drawn with or without the gutter and the strips. */
  cuesChanged(): void { this.#cues.setLook(this.store.state.ladderCues.look); this.#cues.setSense(this.store.state.ladderCues.sense); this.syncControls(); this.invalidate(); }
  /**
   * The book was away: the socket closed or opened again, or the pane was switched off. What was seen before is not compared with what comes
   * after (a reconnect is a new book, not a burst of changes, and a pane switched on again is not shown what happened while it was off).
   */
  interrupted(): void { this.#cues.reset(); }
  /** Market orders arrived (the trade tape): the large ones ripple on the venues' cells they reached, without the book being drawn again. */
  tapeArrived(): void {
    const state = this.store.state, cues = state.ladderCues;
    // Not reading the tape (contacts off, the pane away): the next reading starts where the tape stands, not at the orders that came meanwhile.
    if (!cues.contact || cues.look === 'off' || !state.show.book || !(state.mark.price > 0) || !this.#cueShown()) { this.#cues.forgetTape(); return; }
    const ids = new Set(this.#mode() === 'single' ? this.#singleIds(state) : activeIds(state));
    if (this.#cues.readContacts(this.hub?.tape ?? null, ids) > 0) this.#cues.lightNow();
  }
  /**
   * What the cues are doing now (read by tests and from the console): cues running, of which showing light (`bright`), marks held, changes waiting,
   * the area they cost at their peak (`used`) and the area showing now (`light`), and what the tracker has counted.
   */
  cueState(): { lit: number; bright: number; light: number; marks: number; waiting: number; used: number; maxArea: number; board: CueBoard['stats']; tracker: CueLayer['tracker']['stats'] } {
    const c = this.#cues, now = performance.now();
    return { lit: c.board.active.length, bright: c.board.brightCount(now), light: c.board.litArea(now), marks: c.board.marks.size, waiting: c.board.waiting, used: c.board.used, maxArea: c.board.maxArea, board: { ...c.board.stats, strengths: [...c.board.stats.strengths] }, tracker: { ...c.tracker.stats } };
  }
  /**
   * A new levels frame: the cues' tracker sees it (whatever pull/stack is doing: the two are separate), and pull/stack takes its snapshot here
   * when one is due, not when the book is drawn. A hidden or covered window draws nothing (the browser stops animation frames) while the
   * frames keep coming, and the first draw after more than `GAP_MS` started the window again, so a book looked at after a while away always
   * said "Loading…" (Karl, 2026-10-15).
   */
  levelsArrived(): void {
    const state = this.store.state, frame = state.levels, mark = state.mark.price, windowS = state.pullStack;
    // Both sides and the Summary light nothing and have no column for changes.
    if (this.#face) { this.#cues.reset(); this.#pull.clear(); return; }
    if (replaying() || !(mark > 0)) this.#cues.reset();
    else this.#cues.feed(frame, this.#mode() === 'single' ? this.#singleIds(state) : activeIds(state), state.ladderCues.heat !== 'off');
    if (!windowS) { this.#pull.clear(); return; }
    if (!frame || !(mark > 0) || replaying()) return;
    const base = pullBase(this.#groups[0] ?? 0.1);
    this.#pull.noteMark(mark);
    this.#pull.step(this.kernels, frame, mark, Date.now(), windowS, base, `${state.marketId}|${base}|${windowS}`);
  }
  /** The price moved: pull/stack notes it between snapshots (a row the price crossed and left between two frames is still marked touched). */
  markMoved(): void { const state = this.store.state; if (state.pullStack && !this.#face && !replaying()) this.#pull.noteMark(state.mark.price); }
  /** The saved grouping when it is one of this coin's steps (it may have been chosen on another coin), else Auto. */
  #grouping(saved: AppState['grouping']): AppState['grouping'] { return saved !== 'auto' && this.#steps.includes(saved) ? saved : 'auto'; }

  /* ---- the controls -------------------------------------------------------------------------------------------------------------------------- */

  #groupSelect!: HTMLSelectElement;
  #betweenOption: HTMLOptionElement | null = null;
  #groupCell!: HTMLElement; #reachCell!: HTMLElement; #recenterKey!: HTMLElement;
  #buildControls(): void {
    const title = el('strong', { textContent: t('Order Book') });
    const group = el('label', { class: 'ctl' }, el('span', { class: 'cap', textContent: t('Group') })), select = this.#groupSelect = document.createElement('select');
    // Its caption goes where the header is one line only without it (ui/fit-grid.ts); the list keeps the name for a screen reader.
    group.dataset.fitBare = ''; select.ariaLabel = t('Group');
    for (const [value, text] of [['auto', t('Auto')], ...this.#groups.map(g => [String(g), stepText(g)])] as [string, string][]) select.append(new Option(text, value));
    select.value = String(this.#grouping(this.store.state.grouping));
    select.onchange = () => { this.#stopWheel(); this.#zoom = { step: 0, rowH: ROW_H, auto: false }; this.store.set({ grouping: select.value === 'auto' ? 'auto' : Number(select.value) }); this.invalidate(); };
    group.append(select);
    setTip(group, t('Price step per row. Scroll over the book, or drag its scale of prices up and down, to zoom; drag the book to move it; double-click to reset.'));
    this.#autoOption = select.querySelector('option[value="auto"]');
    const reach = this.#reachCell = el('label', { class: 'ctl' }, el('span', { class: 'cap', textContent: t('Reach') })), far = this.#reachSelect = document.createElement('select');
    reach.dataset.fitBare = ''; far.ariaLabel = t('Reach');
    for (const r of REACHES) far.append(new Option(shareText(r / 100), String(r)));
    far.onchange = () => this.#reachTo(readReach(Number(far.value))); reach.append(far);
    setTip(reach, t('How far from the price the book is shown. Scroll over the book to change it. Double-click to go back to 5%.'));
    this.#groupCell = group;
    this.#picker = new ViewPicker({ now: () => this.view, offered: () => offeredViews(bookPlace(), this.#w, this.view), miniature: () => this.#miniature(), palette: () => this.#palette, choose: view => this.choose(view) });
    // The header is one line: its name, the view that is on, what a row is (or how far the rows reach), and two keys, recentre and the settings, where the rest is.
    const recenter = this.#recenterKey = el('button', { type: 'button', class: 'recenter-btn head-key', ariaLabel: t('Recenter'), onclick: () => this.recenter() });
    setTip(recenter, t('Recenter'));
    this.#gear.onclick = () => this.openSettings();
    for (const key of [recenter, this.#gear]) key.dataset.fit = 'key';
    const view = el('div', { class: 'book-view-cell' }); view.dataset.fit = 'lead';
    const cells = el('div', {}, view, group, reach);
    this.controls.append(title, helpButton('orderBook'), cells, recenter, this.#gear);
    new FitGrid(this.controls, cells, this.root);
    this.#phone = this.#phoneHead();
    // One key, in the panel's row on a phone and in the header on a computer.
    const seat = (): void => { if (isPhone()) this.#phone!.seat(this.#picker.key); else view.append(this.#picker.key); };
    seat();
    onLayoutMode(() => { this.#panel?.close(); seat(); this.#unread(); this.syncControls(); this.invalidate(); });
    this.#strip = new VenueStrip({ choose: id => this.#alone(id), point: id => { if (id !== this.#lit) { this.#lit = id; this.invalidate(); } } });
    this.#back = el('button', { type: 'button', class: 'book-back', hidden: true, onclick: () => this.recenter() }, el('i', { ariaHidden: 'true' }), el('span', { textContent: t('Recenter') }));
    this.#scroller.before(this.#strip.root); this.root.append(this.#back);
    this.syncControls(); this.syncVenues();
  }

  /** One exchange's book alone, or all of them (null). */
  #alone(id: string | null): void { this.#only = id; this.#lit = null; this.#unread(); this.#panel?.render((_tools, body) => this.#buildSettings(body)); this.#phone?.sync(); }
  /** The exchanges, one of them or all, from the settings. */
  #openAlone(at: HTMLElement): void {
    openMenu(at, [{ id: '', label: t('All exchanges') }, ...activeIds(this.store.state).map(id => ({ id, label: bookName(id) }))], this.#only ?? '', { onPreview: () => {}, onSelect: id => this.#alone(id || null) }, 'right', { title: t('Exchange'), keepPanel: true });
  }

  /** On a phone: the answer in the panel's own row, the view beside it, and every setting behind the row's key (pane-head.ts). */
  #phoneHead(): PaneHead {
    const D = byDefault(), set = (patch: Partial<AppState>): void => this.store.set(patch);
    return new PaneHead(this.root, this.controls, {
      name: t('Order Book'), help: 'orderBook', key: this.#picker.key, keyWords: () => (['sides', 'price', 'summary', 'venues'] as const).map(viewName),
      rows: (): (Row | null)[] => {
        const s = this.store.state, cues = s.ladderCues, view = this.view, scaled = view === 'price' || view === 'venues', single = this.#mode() === 'single';
        return [
          view === 'venues' ? { kind: 'choice', label: t('Mode'), tip: this.#modeSays(), options: this.#modes().map(([value, label]) => ({ value, label })), value: this.#mode(), set: v => set({ ladderMode: v as AppState['ladderMode'] }) }
            : { kind: 'key', label: t('Exchange'), text: this.#only ? venueLabel(this.#only) : t('All'), more: true, press: at => this.#openAlone(at) },
          view === 'sides' ? { kind: 'choice', label: t('Reach'), tip: t('How far from the price the book is shown. Pinch the book to change it. Double-tap to go back to 5%.'), options: REACHES.map(r => ({ value: String(r), label: shareText(r / 100) })), value: String(s.bookReach), base: String(D.bookReach), set: v => this.#reachTo(readReach(Number(v))) } : null,
          single ? { kind: 'key', label: t('Order books'), text: String(this.#singleIds(s).length), more: true, press: at => { this.#openBooks(at); } } : null,
          ...(!scaled ? [] : [
            rowOf(this.#groupSelect, t('Group'), 'auto', 0),
            { kind: 'choice', label: t('Show'), options: this.#shows().map(([value, label]) => ({ value, label })), value: s.ladderShow, base: D.ladderShow, set: v => set({ ladderShow: v as AppState['ladderShow'] }) },
            view === 'price' ? { kind: 'choice', label: t('Venue lines'), tip: this.#linesTip(), options: this.#lines().map(([value, label]) => ({ value, label })), value: String(s.ladderCurves), base: String(D.ladderCurves), set: v => set({ ladderCurves: Number(v) as AppState['ladderCurves'] }) } : null,
            { kind: 'choice', label: t('Bar length'), tip: t('By distance: a row is measured against what is usual that far from the price, so walls show when you zoom out. By size: one scale for all rows. The figures are the true sizes either way.'),
              options: [{ value: 'distance', label: t('By distance') }, { value: 'size', label: t('By size') }], value: s.ladderLength, base: readLadderLength(undefined), set: v => set({ ladderLength: readLadderLength(v) }) },
            { kind: 'choice', label: t('Pull/stack'), tip: this.#pullTip(), options: this.#pulls().map(([value, label]) => ({ value, label })), value: String(s.pullStack), base: String(D.pullStack), set: v => set({ pullStack: readPullWindow(Number(v)) }) },
            { kind: 'choice', label: t('Flash'), tip: t('What lights when a venue\'s displayed depth at a price changes.'), options: this.#flashes().map(([value, label]) => ({ value, label })), value: cues.look, base: D.ladderCues.look, set: v => this.#setCues({ look: v as CueLookSetting }) },
            { kind: 'choice', label: t('Sensitivity'), tip: t('How large a change must be to light a cell.'), options: this.#senses().map(([value, label]) => ({ value, label })), value: cues.sense, base: D.ladderCues.sense, set: v => this.#setCues({ sense: v as Sense }) },
            { kind: 'lever', label: t('Trade contact'), tip: t('A quick ripple on a venue\'s cell when a large market order reaches it.'), on: cues.contact, base: D.ladderCues.contact, set: on => this.#setCues({ contact: on }) },
            { kind: 'choice', label: t('Heat'), tip: t('A strip under each venue\'s part of a level.'), options: this.#heats().map(([value, label]) => ({ value, label })), value: cues.heat, base: D.ladderCues.heat, set: v => this.#setCues({ heat: v as HeatKind }) },
            { kind: 'lever', label: t('Mirror'), tip: HELP.mirror.tip, on: s.show.mirror, base: D.show.mirror, set: on => set({ show: { ...this.store.state.show, mirror: on } }) },
          ] satisfies (Row | null)[]),
        ];
      },
      reading: () => this.#reading?.() ?? null,
      widest: () => depthWidest(false), narrow: () => depthNarrow(false),
    });
  }

  /* The choices, as the panel and the phone's settings list them. */
  #modes(): [AppState['ladderMode'], string][] { return [['aggregated', t('Aggregated')], ['single', t('Single')]]; }
  #shows(): [AppState['ladderShow'], string][] { return [['both', t('Orders and totals')], ['levels', t('Orders')], ['cumulative', t('Totals')]]; }
  #lines(): [string, string][] { return LADDER_CURVES.map(n => [String(n), n === 0 ? t('Off') : t('top {n}', { n })]); }
  #pulls(): [string, string][] { return [['0', t('Off')], ...[15, 60, 300].map((s): [string, string] => [String(s), windowText(s)])]; }
  #flashes(): [CueLookSetting, string][] { return [['off', t('Off')], ['wash', t('Wash')], ['rim', t('Rim')], ['deposit', t('Deposit')], ['marks', t('Signs')]]; }
  #senses(): [Sense, string][] { return [['calm', t('Calm')], ['normal', t('Normal')], ['lively', t('Lively')]]; }
  #heats(): [HeatKind, string][] { return [['off', t('Off')], ['added', t('Recent adds')], ['activity', t('Activity')]]; }
  /** What the mode chosen draws. */
  #modeSays(): string { return this.#mode() === 'aggregated' ? t('A column for each exchange.') : t('A book for each exchange, side by side.'); }
  #linesTip(): string { return t('By price: a running-total line for each of the largest venues, ranked by traded volume over the flow column\'s ranking window. Point at a line to see it on its own.'); }
  #pullTip(): string { return t('How much resting liquidity each price gained (+, stacked) or lost (−, pulled) over this window. Grey: the price traded there in the window, where a fill takes liquidity away just as a pull does.'); }

  /** Its settings, as its key opens them; a phone's Settings sheet opens them too. */
  openSettings(): void {
    if (isPhone()) { this.#phone?.open('settings'); return; }
    this.#panel = togglePanel(this.#gear, { title: t('Order Book'), width: 380, align: 'right', onClose: () => { this.#panel = null; } }, (_tools, body) => this.#buildSettings(body));
  }
  #setCues(patch: Partial<AppState['ladderCues']>): void { this.store.set({ ladderCues: { ...this.store.state.ladderCues, ...patch } }); }
  /** The rows say in a few words what they set; pointed at, a row says the rest (`more`). */
  #buildSettings(body: HTMLElement): void {
    const s = this.store.state, cues = s.ladderCues, set = (patch: Partial<AppState>): void => this.store.set(patch);
    const more = (row: HTMLElement, text: string): HTMLElement => { setTip(row, text); return row; };
    const view = this.view, single = this.#mode() === 'single';
    if (view === 'venues') body.append(selectRow(t('Mode'), this.#modeSays(), this.#modes(), this.#mode(), v => set({ ladderMode: v as AppState['ladderMode'] })));
    else body.append(selectRow(t('Exchange'), t('One exchange\'s book alone, or all of them together.'), [['', t('All exchanges')], ...activeIds(s).map((id): [string, string] => [id, bookName(id)])], this.#only ?? '', v => this.#alone(v || null)));
    if (view === 'sides') body.append(more(selectRow(t('Reach'), t('How far from the price the book is shown.'), REACHES.map((r): [string, string] => [String(r), shareText(r / 100)]), String(s.bookReach), v => this.#reachTo(readReach(Number(v)))), t('How far from the price the book is shown. Scroll over the book to change it. Double-click to go back to 5%.')));
    if (view === 'sides' || view === 'summary') return;
    body.append(
      selectRow(t('Show'), '', this.#shows(), s.ladderShow, v => set({ ladderShow: v as AppState['ladderShow'] })),
      ...(view === 'price' ? [more(selectRow(t('Venue lines'), t('The running totals of the largest exchanges.'), this.#lines(), String(s.ladderCurves), v => set({ ladderCurves: Number(v) as AppState['ladderCurves'] })), this.#linesTip())] : []),
      more(selectRow(t('Pull/stack'), t('How much was added or removed at each price in this time.'), this.#pulls(), String(s.pullStack), v => set({ pullStack: readPullWindow(Number(v)) })), this.#pullTip()),
      // Mirror's switch (`show.mirror`, its stored name since it was a toolbar switch; Karl, 2026-11-12: out of the Panels deck, where clicking
      // it showed nothing). It works on this book, the map's profile column and the liquidation column alike, as its help says.
      more(switchRow(t('Mirror'), t('Point at a price to compare both sides that far out.'), s.show.mirror, on => set({ show: { ...this.store.state.show, mirror: on } })), HELP.mirror.tip),
    );
    if (single) this.#buildBooks(body);
    body.append(heading(t('Order book cues')),
      more(selectRow(t('Flash'), t('What lights when a venue\'s displayed depth at a price changes.'), this.#flashes(), cues.look, v => this.#setCues({ look: v as CueLookSetting })),
        t('Wash lights the venue\'s cell and runs a front through it: outward when depth was added, back inward when it was removed. Rim lights only the cell\'s outer edge. Deposit shows the layer an addition made. Signs lights nothing and leaves a small mark beside each row for a few seconds. Light is limited so that a busy book stays readable: a change that gets none still leaves its mark.')),
      selectRow(t('Sensitivity'), t('How large a change must be to light a cell.'), this.#senses(), cues.sense, v => this.#setCues({ sense: v as Sense })),
      more(switchRow(t('Trade contact'), t('A quick ripple on a venue\'s cell when a large market order reaches it.'), cues.contact, on => this.#setCues({ contact: on })),
        t('A ripple says an order met the depth at that price. It does not say the depth changed: a change has its own light.')),
      more(selectRow(t('Heat'), t('A strip under each venue\'s part of a level.'), this.#heats(), cues.heat, v => this.#setCues({ heat: v as HeatKind })),
        t('Recent adds: the share of the cell that is estimated recent net increase, fading over 45 seconds. Activity: how much it changed lately, additions and removals, against its size. Neither is the age of an order: the exchanges do not send one.')),
    );
  }

  /** What the settings show, for `syncControls`: an open panel is built again only when one of them changed. */
  #panelKey = '';
  /** Reflect state changed elsewhere (persistence, other controls) in the header and in the settings that are open, without disturbing an open list. */
  syncControls(): void {
    // A step a zoom stopped at between the list's own is an entry of its own while the book is at it, so the select says the step there is.
    const s = this.store.state, step = this.#grouping(s.grouping), select = this.#groupSelect, between = step !== 'auto' && !this.#groups.includes(step);
    if (between ? this.#betweenOption?.value !== String(step) : this.#betweenOption !== null) {
      this.#betweenOption?.remove(); this.#betweenOption = null;
      if (between) { const at = this.#groups.findIndex(g => g > step); select.insertBefore(this.#betweenOption = new Option(stepText(step), String(step)), at < 0 ? null : select.options[at + 1] ?? null); }
    }
    if (select.value !== String(step)) select.value = String(step);
    if (this.#reachSelect.value !== String(s.bookReach)) this.#reachSelect.value = String(s.bookReach);
    const face = this.#face; setHidden(this.#groupCell, face !== null); setHidden(this.#reachCell, face !== 'sides'); setHidden(this.#recenterKey, face !== null);
    this.#picker.sync();
    const key = JSON.stringify([this.view, s.bookReach, s.ladderMode, s.ladderShow, s.ladderCurves, s.pullStack, s.ladderCues, s.show.mirror, s.ladderVenues]);
    if (key !== this.#panelKey) { this.#panelKey = key; this.#panel?.render((_tools, body) => this.#buildSettings(body)); this.#phone?.sync(); }
    this.syncVenues();
  }

  /** The books shown in Single mode: the user's choice, or every enabled venue. */
  #singleIds(state: AppState): string[] {
    const available = activeIds(state);
    const chosen = state.ladderVenues.filter(id => available.includes(id));
    return chosen.length ? chosen : available;
  }
  /** Keep the list of books in open settings current (at every levels frame: only a change of the books builds it again). */
  syncVenues(): void {
    const key = (this.store.state.levels?.books ?? []).map(b => b.id).join(',');
    if (key === this.#idsKey) return;
    this.#idsKey = key;
    if (this.#mode() === 'single' || this.#panel) this.#panel?.render((_tools, body) => this.#buildSettings(body));
  }
  /** Single mode's books, in a panel of their own from a phone's settings. */
  #openBooks(at: HTMLElement): void { togglePanel(at, { title: t('Order books'), width: 340, align: 'right' }, (_tools, body) => this.#buildBooks(body, false)); }
  /** Which exchanges have a book of their own in Single mode. */
  #buildBooks(body: HTMLElement, titled = true): void {
    const state = this.store.state, ids = (state.levels?.books ?? []).map(book => book.id), shown = new Set(this.#singleIds(state));
    const choose = (wanted: string[]): void => this.store.set({ ladderVenues: wanted });
    if (titled) body.append(heading(t('Order books')));
    body.append(el('div', { class: 'book-picks' }, button(t('All'), () => choose([]), t('Every enabled venue gets a book')),
      button(t('Spot'), () => choose(ids.filter(id => kindOf(state.markets, id) === 'spot')), t('Only spot venues')),
      button(t('Perp'), () => choose(ids.filter(id => kindOf(state.markets, id) === 'perp')), t('Only perpetual venues')),
      el('span', { class: 'muted', textContent: t('{shown} of {total} shown', { shown: shown.size, total: ids.length }) })));
    for (const id of ids) {
      const kind = kindOf(state.markets, id);
      body.append(checkRow(venueLabel(id), `${id.split(':').slice(1).join(':')}${kind ? ` · ${kind === 'spot' ? 'spot' : 'perpetual'}` : ''}`, shown.has(id), on => {
        const next = new Set(this.#singleIds(this.store.state)); if (on) next.add(id); else next.delete(id);
        choose(ids.filter(x => next.has(x)));
      }));
    }
  }

  #resize(): void {
    const r = this.#scroller.getBoundingClientRect();
    this.#w = Math.max(1, Math.floor(r.width)); this.#h = Math.max(1, Math.floor(r.height)); this.#dpr = pixelRatio(); this.#tall = this.root.clientHeight;
    this.invalidate();
  }
  #setCanvas(width: number): void {
    for (const c of [this.#matCanvas, this.#canvas]) {
      if (c.width !== Math.round(width * this.#dpr) || c.height !== Math.round(this.#h * this.#dpr)) { c.width = Math.round(width * this.#dpr); c.height = Math.round(this.#h * this.#dpr); }
      c.style.width = `${width}px`; c.style.height = `${this.#h}px`;
    }
    // Single mode puts several books side by side: a sideways swipe scrolls them (the browser's job), up and down stays ours.
    const touchAction = width > this.#w + 1 ? 'pan-x' : 'none';
    if (this.#canvas.style.touchAction !== touchAction) this.#canvas.style.touchAction = touchAction;
  }

  /* ---- the drawing ---------------------------------------------------------------------------------------------------------------------------- */

  /** Nothing to draw, and why. */
  #sayNothing(text: string): void {
    sayWrapped(this.#ctx, text, 12, 20, this.#w - 24, this.#palette.muted, 'left');
    this.#cues.stop(); this.#phone?.nothing(); this.#reading = null; this.#lanes = null; this.#strip.show(null, null, 0, false); setHidden(this.#back, true); this.#sides.forget();
  }
  #render(): void {
    const state = this.store.state, p = this.#palette, phone = isPhone();
    this.mirror = null; this.#heldCurve = this.hoveredCurve; this.hoveredCurve = null;
    const frame = state.levels, mark = state.mark.price, mode = this.#mode(), single = mode === 'single', face = this.#face;
    const books = single ? this.#singleIds(state) : [], columns = Math.max(1, books.length), width = single ? Math.max(this.#w, columns * BOOK_MIN_W) : this.#w;
    this.#setCanvas(width);
    const ctx = this.#ctx, mat = this.#mat, h = this.#h;
    for (const c of [mat, ctx]) { c.setTransform(this.#dpr, 0, 0, this.#dpr, 0, 0); c.clearRect(0, 0, width, h); }
    if (!frame || !(mark > 0) || width < MIN_BOOK_W) { this.#sayNothing(t('Waiting for order book…')); return; }
    // Replay: the books are recorded a minute at a time (the map's columns), not as a ladder; this one is the live book, which would mislead.
    if (replaying()) { this.#sayNothing(t('Replay: the order book is live only.')); return; }
    // Pull/stack: its snapshots are taken as the frames arrive (`levelsArrived`); here only the price between them is noted.
    if (state.pullStack) this.#pull.noteMark(mark); else this.#pull.clear();
    const active = single ? books : activeIds(state);
    // The one exchange chosen, while it is switched on.
    if (this.#only && !active.includes(this.#only)) this.#only = null;
    const only = mode === 'compact' ? this.#only : null, ids = only ? [only] : active;
    // With every venue switched off (or the Spot / Perp filter leaving none) there is nothing to list: say so, not a column of bare prices.
    if (!ids.length) { this.#sayNothing(emptyScopeMessage(state) ?? (frame.books.length ? t('No venues are enabled.') : t('Waiting for order book…'))); return; }
    const source: BookSource = { kernels: this.kernels, frame, ids, mark }, lead = within(source, LEAD_SHARE);
    // The page's own words after the drawing: a canvas asks for its font's style, and with words just changed the browser would work out the page's styles in the middle of it.
    const words = (): void => { this.#keysOf(state, active === ids ? source : { ...source, ids: active }, only); if (phone) this.#answer(source, lead, only); };
    if (!phone && !single) this.#paintAnswer(lead, only);
    if (face) {
      this.#cues.stop(); this.#lanes = null; this.#rowsDrawn = false; setHidden(this.#back, true);
      const env: FaceEnv = { ...source, mat, ctx, p, w: this.#w, h, top: phone ? 0 : ANSWER_H, phone, reach: state.bookReach / 100, tone: this.#toneOf(state), walls: state.highlight.on };
      if (face === 'sides') this.#sides.draw(env); else this.#summary.draw(env, this.#sides);
      words(); return;
    }
    const colW = Math.floor(width / columns), cellCount = mode === 'aggregated' && ids.length > 1 ? ids.length : 0;
    // The head: the answer (a phone's row says it; one exchange's book has its name there), both sides by stretch or what is read, and the lanes' line.
    const low = h < BLOCK_FROM, top = single || !phone ? ANSWER_H : 0, blockH = low ? BLOCK_LOW : BLOCK_H, foot = top + (top ? 0 : BLOCK_GAP) + blockH + BLOCK_GAP;
    // Auto's step is judged on the rows a book at rest holds, so a zoom that keeps it does not move it.
    const wholeRows = Math.max(6, Math.floor((h - foot - LANES_H) / ROW_H));
    const grouping = this.#grouping(state.grouping), auto = grouping === 'auto' ? niceStep(mark * 0.012, wholeRows / 2) : 0;
    // A zoom that kept Auto's step keeps it while the price moves: Auto judged again on a tick would let the zoom go (another coin's step, far off, does).
    const zoomed = this.#zoom.auto && this.#zoom.step > 0 && auto / this.#zoom.step > 0.2 && auto / this.#zoom.step < 5;
    const step = grouping === 'auto' ? (zoomed ? this.#zoom.step : auto) : grouping;
    // The rows are as tall as a zoom left them while the book is still at that zoom's step, at their height at rest otherwise.
    if (this.#zoom.step !== step || this.#zoom.auto !== (grouping === 'auto')) this.#zoom = { step, rowH: ROW_H, auto: false };
    const rowH = this.#zoom.rowH;
    const priceText = fmtPrice(mark), widest = fmtPrice((Math.floor(mark / step) + wholeRows) * step, step);
    const lanes = this.#lanes = layLanes({ w: colW, label: widthOf(ctx, FONT.strong, widest), price: widthOf(ctx, FONT.window, priceText), show: state.ladderShow, pull: state.pullStack > 0, cells: cellCount });
    // Columns too narrow for a mark carry the exchanges' names upright, over a taller head.
    const head = foot + LANES_H + (lanes.cells && lanes.cells.cw < CELL_MARKED ? NAMES_H : 0);
    // The rows stand still while the price moves among them; once it is away from the middle the scale rolls back under it.
    this.#hold(step, mark);
    if (this.#follow && !this.#held() && !this.#rollFrame && dueToRoll({ drift: driftOf(mark, step, this.#offsetRows), rows: wholeRows, sinceMs: performance.now() - this.#rolledAt })) this.#rollTo(0);
    const f = bookFrame({ mark, step, rowH, offset: this.#offsetRows, head, h }), ym = f.yc + driftOf(mark, step, this.#offsetRows) * rowH;
    this.#layout = { step, rowH, rows: f.rows, head, colW, mark, top: f.top, y0: f.y0, yc: f.yc, ym, yEnd: f.yEnd }; this.#rowsDrawn = true;
    this.#parked = ym < head + WINDOW_H / 2 ? 'top' : ym > f.yEnd - WINDOW_H / 2 ? 'bottom' : null;
    setHidden(this.#back, this.#follow || this.#parked !== null);
    // What a press keeps read goes with its price; out of the rows it is let go.
    const pin = this.#pin;
    if (pin && pin.price !== null) { const y = f.y0 + (f.top - Math.floor(pin.price / step + 1e-6) + 0.5) * rowH; if (y < head || y >= f.yEnd) { this.#pin = null; this.#hover = null; } else this.#hover = { x: pin.x, y }; }
    if (this.#autoOption) { const text = grouping === 'auto' ? `${t('Auto')} · ${stepText(step)}` : t('Auto'); if (this.#autoOption.text !== text) this.#autoOption.text = text; }
    // The running totals walk out from the mark, so a view scrolled away from it also groups the rows between: grouped from its own edge, a
    // total there started at nothing (a Codex review, 2026-10-16, saw one go 60 → 50 → 0 as the book was dragged). The same distance on the other
    // side of the mark too, so what compares the two sides at a distance has both, and a few rows past the view, so that a row at its edge is judged
    // a wall with its neighbours. Scrolled further than one grouping holds, the view alone, and no running totals: they would start at its edge.
    const p0 = (f.top - f.rows + 1 - WALL.near) * step, p1 = (f.top + 1 + WALL.near) * step, span = groupSpan(p0, p1, mark, step), totals = span !== null;
    const g = groupLevels(this.kernels, frame, ids, step, span?.lo ?? p0, span?.hi ?? p1, inCoins());
    const topBin = f.top - g.bin0;
    const v: View = { step, mark, bin0: g.bin0, nBins: g.nBins, markBin: Math.floor(mark / step) - g.bin0, top: topBin, rows: f.rows, lo: Math.max(0, topBin - f.rows + 1), hi: Math.min(g.nBins - 1, topBin), head, yEnd: f.yEnd, y0: f.y0, rowH, ym };
    if (this.#walls.step !== step) this.#walls = { step, held: new Set() };
    this.#cues.begin({ top: f.top, rows: f.rows, head: f.y0, rowH, step, perVenue: single, clip: { y0: head, y1: f.yEnd } });
    if (this.#figures.step !== step) this.#figures = { step, held: new Set() };
    this.#curvesLeftOut = [];
    const bookOf = (usd: Grouped, o: Pick<Book, 'x' | 'column' | 'id' | 'ids' | 'order' | 'curves' | 'cover'>): Book => {
      const said = usd.coins ?? usd, cum = cumulative(usd, mark), lit = this.#lit === null || mode !== 'compact' || usd.ids.length < 2 ? -1 : usd.ids.indexOf(this.#lit);
      return { ...o, stack: o.order && lit >= 0 ? [lit, ...o.order.filter(i => i !== lit)] : o.order, w: colW, lanes: lanesAt(lanes, o.x), usd, said, cum, cumSaid: said === usd ? cum : cumulative(said, mark), totals };
    };
    if (single) {
      ids.forEach((id, k) => {
        const at = g.ids.indexOf(id); if (at < 0) return;
        this.#drawBook(state, bookOf(this.#own(g, at), { x: k * colW, column: k, id, ids: [id], order: null, curves: [], cover: coverage(frame.books.find(b => b.id === id), mark) }), v, { top, h: blockH, low });
        if (k > 0) fill(ctx, k * colW, 0, 1, h, p.line);
      });
    } else {
      const order = mode === 'compact' && g.ids.length > 1 ? this.#venueOrder(g, v.lo, v.hi).map(id => g.ids.indexOf(id)) : null;
      const curves = totals && lanes.totals && mode === 'compact' && state.ladderCurves > 0 ? this.#curves(state, g, frame, v) : [];
      this.#drawBook(state, bookOf(g, { x: 0, column: 0, id: null, ids: g.ids, order, curves, cover: only ? coverage(frame.books.find(b => b.id === only), mark) : null }), v, { top, h: blockH, low });
    }
    // The cues go over what was just drawn (the resting material is copied for them, the lit cells are laid over it, and a frame loop runs only while any is lit).
    this.#cues.end(); words();
  }
  /** The colour of the live price: the last candle's, as the map's price line has it. */
  #toneOf(state: AppState): string { const side = lineSide(state.candles, state.seriesInstrument, state.marketId); return side ? candleTone(state.candleColors, side, this.#palette) : this.#palette.text; }

  /** The exchanges as keys: at rest in By price, where the book is tall enough to spare their line, and in any view while one of them is chosen. */
  #keysOf(state: AppState, all: BookSource, only: string | null): void {
    const rest = this.view === 'price' && state.ladderShow !== 'cumulative' && this.#tall >= BLOCK_FROM && all.ids.length > 1;
    if (!rest && !only) { this.#strip.show(null, null, 0, false); return; }
    const list = byExchange(all, LEAD_SHARE), sum = list.reduce((s, q) => s + q.bid + q.ask, 0);
    this.#strip.show(sum > 0 ? list.map(q => ({ id: q.id, share: (q.bid + q.ask) / sum })) : all.ids.map(id => ({ id, share: 0 })), only, this.#w, isPhone());
  }
  /** What the views' pictures are drawn from: the reader's own book as it is now. */
  #miniature(): Miniature | null {
    const state = this.store.state, frame = state.levels, mark = state.mark.price, ids = activeIds(state); if (!frame || !(mark > 0) || !ids.length || replaying()) return null;
    const source: BookSource = { kernels: this.kernels, frame, ids, mark }, l = new BookSides().layOut({ ...source, mat: this.#mat, ctx: this.#ctx, p: this.#palette, w: 390, h: 560, top: 0, phone: true, reach: DEFAULT_REACH / 100, tone: '', walls: true }), n = l.steps.even;
    const per = (rows: typeof l.bid): number[] => rows.slice(0, n).map(r => r.per), walls = (rows: typeof l.bid): number[] => rows.slice(0, n).flatMap((r, i) => r.wall ? [i] : []);
    return { bid: per(l.bid), ask: per(l.ask), walls: { bid: walls(l.bid), ask: walls(l.ask) }, stretches: stretches(source, SUMMARY_STRETCHES), venues: byExchange(source, LEAD_SHARE) };
  }

  /** The computer's head: which side holds more within 1 % of the price and by how much, in its colour, then what each holds; one exchange's mark stands before it while it is alone. */
  #paintAnswer(lead: { bid: number; ask: number }, only: string | null): void {
    if (!(lead.bid + lead.ask > 0)) return;
    const c = this.#ctx, p = this.#palette, a = depthAnswer(lead.bid, lead.ask, false), y = Math.round(ANSWER_H / 2) + 1, x0 = 8 + (only ? 18 : 0), x1 = this.#w - 8;
    if (only) drawVenueMark(c, only, 15, y, 13);
    const reach = `±${shareText(LEAD_SHARE)}`, rest = `${figure(lead.bid)} / ${figure(lead.ask)} ${unitName()}`, rw = widthOf(c, FONT.figure, reach), tone = a.lead.tone === 'bid' ? p.bid : a.lead.tone === 'ask' ? p.ask : p.text;
    const text = [a.lead.text, a.lead.less ?? a.lead.text].find(words => widthOf(c, leadFont(14), words) + rw + 12 <= x1 - x0) ?? a.lead.less ?? a.lead.text, w = widthOf(c, leadFont(14), text);
    say(c, text, x0, y, leadFont(14), tone); say(c, reach, x1, y, FONT.figure, p.muted, 'right');
    if (w + widthOf(c, FONT.figure, rest) + rw + 30 <= x1 - x0) say(c, rest, x1 - rw - 10, y, FONT.figure, p.text, 'right', 0.85);
  }
  /** The phone's row: which side holds more within 1 % of the price and by how much, the figures behind it, and the reading that opens from it. */
  #answer(source: BookSource, lead: { bid: number; ask: number }, only: string | null): void {
    if (!(lead.bid + lead.ask > 0)) { this.#phone?.nothing(); this.#reading = null; return; }
    const a = depthAnswer(lead.bid, lead.ask, false);
    this.#phone?.say({ lead: a.lead, rest: [...(only ? [{ text: venueLabel(only) }] : []), ...(a.rest ?? []), { text: `±${shareText(LEAD_SHARE)}` }], opens: true });
    this.#reading = () => this.#readingOf(source, lead);
  }
  #readingOf(source: BookSource, lead: { bid: number; ask: number }): Reading {
    const times = (bid: number, ask: number): { text: string; tone?: Tone } => { const r = leading(bid, ask); return !r ? { text: '–', tone: 'muted' } : r.lead ? { text: r.text, tone: r.lead > 0 ? 'bid' : 'ask' } : { text: r.text }; };
    const cells = (bid: number, ask: number) => [{ text: figure(bid), tone: 'bid' as Tone }, { text: figure(ask), tone: 'ask' as Tone }, times(bid, ask)], rows: Reading['rows'][number][] = [];
    // Everything from the price out to each distance, then each exchange's part of the one the answer compares.
    let bid = 0, ask = 0;
    for (const s of stretches(source, SUMMARY_STRETCHES)) { bid += s.bid; ask += s.ask; rows.push({ name: `±${shareText(s.to)}`, cells: s.to === LEAD_SHARE ? cells(lead.bid, lead.ask) : cells(bid, ask), strong: s.to === LEAD_SHARE }); }
    byExchange(source, LEAD_SHARE).forEach((q, i) => rows.push({ name: bookName(q.id), cells: cells(q.bid, q.ask), rule: i === 0 }));
    return { when: fmtPrice(source.mark), cols: [t('Bids'), t('Asks'), '×'], rows };
  }

  /** One book's grouping for Single mode (its own rows as the totals), made once for a grouping so the running totals made from it are shared too. */
  #owns = new WeakMap<Grouped, Grouped[]>();
  #own(g: Grouped, index: number): Grouped {
    let list = this.#owns.get(g);
    if (!list) { list = []; this.#owns.set(g, list); }
    return list[index] ??= { ...g, totalBid: g.bid[index]!, totalAsk: g.ask[index]!, ...(g.coins ? { coins: this.#own(g.coins, index) } : {}) };
  }

  /** The window (whole seconds) the venue lines' ranking last read the volumes over: a line's box says its volume over that same window. */
  #rankWindow = { from: 0, to: -1 };
  /**
   * The Compact book's venue lines: the books ranked as the flow column ranks exchanges (traded volume over its ranking window, a book with
   * no trades held by its liquidity in view), held a minute at a time; each with its running total, its reach and its colour.
   */
  #curves(state: AppState, g: Grouped, frame: NonNullable<AppState['levels']>, v: View): Curve[] {
    const now = Date.now(), windowMs = RANK_MS[state.cvd.rank], n = state.ladderCurves;
    const venues = this.#curveRank.apply(now, g.ids, n, () => {
      // The volumes the column would count (one request when the flow book lacks them; nothing while it holds them).
      void this.hub?.ensureFlow(g.ids, now - windowMs);
      const nowSec = Math.floor(now / 1000), from = nowSec - Math.round(windowMs / 1000) + 1;
      this.#rankWindow = { from, to: nowSec };
      const volume = (id: string): number | null => { const s = this.hub?.flow.get(id); return s && !s.empty ? s.gross(from, nowSec) : null; };
      // Judged once a ranking, not each frame, so the set of lines does not flicker as a reach moves about the threshold.
      const drawable = (id: string): boolean => reachRows(coverage(frame.books.find(b => b.id === id), v.mark), v.mark, g.step) >= CURVE_MIN_ROWS;
      return rankCurveVenues(g.ids, volume, id => this.#inView(g, g.ids.indexOf(id), v.lo, v.hi), n, drawable);
    }, `${state.cvd.rank}|${g.step}`); // another Group step judges the reach again
    this.#curvesLeftOut = venues.filter(q => q.shallow);
    const drawn = venues.filter(q => !q.shallow), colors = curveColors(this.#palette, drawn.length);
    return drawn.flatMap((venue, k) => {
      const index = g.ids.indexOf(venue.id); if (index < 0) return [];
      return [{ venue, index, cum: venueCumulative(g.coins ?? g, index, v.markBin), cover: coverage(frame.books.find(b => b.id === venue.id), v.mark), color: colors[k]! }];
    });
  }
  /** What an exchange holds on the rows from `lo` to `hi`, both sides. */
  #inView(g: Grouped, i: number, lo: number, hi: number): number {
    let sum = 0;
    for (let b = Math.max(0, lo); b <= Math.min(g.nBins - 1, hi); b++) sum += (g.bid[i]?.[b] ?? 0) + (g.ask[i]?.[b] ?? 0);
    return sum;
  }
  /**
   * The order the Compact bar keeps its venues in: the most liquidity on the rows in view first. It is held while the same venues are on the
   * book (for `ORDER_HOLD_MS`), so a venue keeps its place on every row and from one frame to the next.
   */
  #venueOrder(g: Grouped, loBin: number, hiBin: number): string[] {
    const key = [...g.ids].sort().join(','), now = Date.now(), held = this.#order;
    if (held && held.key === key && now - held.at < ORDER_HOLD_MS) return held.order;
    const order = rankVenues(g.ids, id => this.#inView(g, g.ids.indexOf(id), loBin, hiBin));
    this.#order = { key, order, at: now };
    return order;
  }

  /** What each side holds within `rows` rows of the price, in the page's units. */
  #within(b: Book, v: View, rows: number): { bid: number; ask: number } { return { bid: b.cumSaid.bid[Math.max(0, v.markBin - rows)] ?? 0, ask: b.cumSaid.ask[Math.min(v.nBins - 1, v.markBin + rows)] ?? 0 }; }
  /** A scale that grows at once and shrinks only when the largest is clearly smaller, so the bars and the totals do not breathe with every order. */
  #full(key: string, largest: number): number {
    if (this.#fulls.size > 64) this.#fulls.clear();
    const held = this.#fulls.get(key) ?? 0, full = largest > held || largest < held * SCALE_HOLD ? largest : held;
    this.#fulls.set(key, full);
    return full;
  }

  #drawBook(state: AppState, b: Book, v: View, top: HeadBox): void {
    const p = this.#palette, mat = this.#mat, ctx = this.#ctx, { lanes, usd: g, said } = b, { orders, scale, totals } = lanes, phone = isPhone(), quiet = quietOf(p);
    const heatKind = state.ladderCues.heat, tone = heatKind === 'off' ? '' : heatTone(p), wall = Date.now(), cues = this.#cues, lens = this.#lit === null || g.ids.length < 2 ? -1 : g.ids.indexOf(this.#lit);
    const beyond = (bin: number): boolean => b.cover !== null && beyondCover(b.cover, lowOf(v, bin), v.step);
    const pull = lanes.pull ? this.#pull.view([...b.ids], v.step, v.bin0, v.nBins, state.pullStack) : null;
    // What a full bar holds: the largest order in view (by distance, on a phone: each row's own, from what is usual as far from the price as it is).
    let most = 1;
    for (let bin = v.lo; bin <= v.hi; bin++) most = Math.max(most, bin >= v.markBin ? g.totalAsk[bin]! : 0, bin <= v.markBin ? g.totalBid[bin]! : 0);
    most = this.#full(`bar|${b.id ?? ''}|${v.step}`, most);
    const byDistance = phone && state.ladderLength === 'distance';
    const valueAt = (bin: number): number => bin > v.markBin ? g.totalAsk[bin]! : bin < v.markBin ? g.totalBid[bin]! : Math.max(g.totalAsk[bin]!, g.totalBid[bin]!);
    const from = Math.min(v.lo, Math.max(0, v.markBin)), weights = byDistance ? distanceWeights({ value: valueAt, near: v.markBin, lo: from, hi: Math.max(v.hi, Math.min(v.nBins - 1, v.markBin)) }) : null;
    let longest = 1;
    if (weights) for (let bin = v.lo; bin <= v.hi; bin++) longest = Math.max(longest, valueAt(bin) * weights[bin - from]!);
    const fullAt = (bin: number): number => weights ? longest / weights[bin - from]! : most;
    const walls = state.highlight.on ? this.#wallsOf(b, v) : new Map<number, Wall>(), figured = this.#figuredOf(b, v, walls, bin => valueAt(bin) / fullAt(bin));

    for (const c of [mat, ctx]) { c.save(); c.beginPath(); c.rect(b.x, v.head, b.w, v.yEnd - v.head); c.clip(); }
    paintTape(mat, p, scale.x, scale.w, v.head, v.yEnd);
    // Beyond what this venue's feed reaches: the rows are shaded instead of showing a misleading empty book.
    if (b.cover) for (let r = 0; r < v.rows; r++) { const bin = v.top - r; if (bin >= 0 && bin < v.nBins && beyond(bin)) { const { y, h } = rowBox(v, bin); fill(mat, b.x, y, orders.x + orders.w - b.x, h, p.line, 0.5); if (totals) fill(mat, totals.x, y, totals.w, h, p.line, 0.5); } }
    const laidScale = totals && b.curves.length ? curveScale(b.curves, v, totals) : null;
    if (totals && b.totals && !laidScale) this.#paintTotals(state, b, v, walls);

    // The orders at each price, from the scale to the left.
    const right = orders.x + orders.w - 2, lane = orders.w - 2, bars = state.ladderShow !== 'cumulative', order = b.stack;
    if (cues.gutter) cues.addGutter(b.id, scale.x + 1, GUT_W);
    const share = (q: { fresh: number; activity: number }): number => heatKind === 'added' ? q.fresh : q.activity;
    // Each venue's part of a row is placed for the cues (where it is, so a cue can light it) and gets its heat strip. A row cut by the head or the foot
    // is placed where it shows, so its light stays inside the rows; the price's own row is placed on the side that holds more there.
    const place = (id: string, bin: number, ask: boolean, whole: Cell): void => {
      if (bin === v.markBin && ask !== g.totalAsk[bin]! > g.totalBid[bin]!) return;
      const y0 = Math.max(v.head, whole.y), y1 = Math.min(v.yEnd, whole.y + whole.h);
      if (!(y1 > y0)) return;
      const cell = y0 === whole.y && y1 === whole.y + whole.h ? whole : { ...whole, y: y0, h: y1 - y0 };
      cues.cells.set(id, v.top - bin, ask ? 1 : 0, cell.x, cell.y, cell.w, cell.h, cell.usd);
      if (heatKind === 'off') return;
      const q = cues.tracker.heat(id, ask ? 'ask' : 'bid', lowOf(v, bin), lowOf(v, bin) + v.step, wall);
      if (q) paintStrip(mat, cell, share(q), tone);
    };
    const drawPart = (bin: number, ask: boolean): void => {
      const value = (ask ? g.totalAsk : g.totalBid)[bin]!; if (!(value > 0)) return;
      const box = sideBox(v, bin, ask), own = bin === v.markBin, { y, h } = barBox(v, bin, ask), color = ask ? p.ask : p.bid;
      const isWall = walls.has(bin), full = fullAt(bin), strong = isWall && lens < 0, strength = strong ? STRONG : quiet, parts = ask ? g.ask : g.bid;
      // The size where it says something (`FIGURED`): the whole row's, or the one exchange's that is alight. At the bar's inner end, beside the price,
      // where the bar holds it; past the bar's far end where it does not, never half on it.
      const saidValue = lens < 0 ? (ask ? said.totalAsk : said.totalBid)[bin]! : (ask ? said.ask : said.bid)[lens]?.[bin] ?? 0, text = saidValue > 0 && box.h >= 12 && (!bars || figured.has(bin)) ? figure(saidValue) : '';
      const font = strong ? FONT.strong : FONT.figure, tw = text ? widthOf(ctx, font, text) : 0, mid = Math.round(box.y + box.h / 2), length = bars ? Math.max(1, Math.round(value / full * lane)) : 0;
      let end = right, inside = !bars || ((lens < 0 || !order) && tw + 9 <= length);
      if (bars) {
        const len = length;
        end = right - len;
        if (order) {
          // The whole bar thinly under its parts, so the hair between two of them is a seam in the bar and not a cut through it.
          const under = lens < 0 ? quiet / 2 : 0;
          fill(mat, end, y, len, h, color, under);
          for (const piece of this.#pieces(b, order, bin, ask, full, lane)) {
            const rect = pieceRect(piece, right, y, h, inside && tw ? right - 5 - tw - 3 : right);
            const alight = piece.id !== null && g.ids.indexOf(piece.id) === lens, lit = lens < 0 ? strength : alight ? STRONG : 0.14;
            if (alight) inside = tw + 9 <= right - rect.x && rect.x + rect.w >= right - 1;
            fill(mat, rect.x, rect.y, rect.w, rect.h, color, 1 - (1 - lit * (piece.id === null ? 0.8 : 1)) / (1 - under));
            if (piece.id) { place(piece.id, bin, ask, { ...rect, usd: piece.usd }); continue; }
            // The smaller venues' piece is one block of material that none of them owns: a change of one of them lights nothing there (it leaves its
            // mark and its hover), and the piece's strip is theirs added up (by size).
            if (heatKind === 'off') continue;
            let fresh = 0, sum = 0;
            for (const m of piece.merged) { const q = cues.tracker.heat(m.id, ask ? 'ask' : 'bid', lowOf(v, bin), lowOf(v, bin) + v.step, wall); if (q) fresh += share(q) * m.usd; sum += m.usd; }
            if (sum > 0) paintStrip(mat, { ...rect, usd: sum }, fresh / sum, tone);
          }
        } else {
          const cell: Cell = { x: right - len, y, w: len, h, usd: value };
          fill(mat, cell.x, cell.y, cell.w, cell.h, color, strength);
          if (!lanes.cells) place(b.id ?? b.ids[0] ?? '', bin, ask, cell);
        }
      }
      if (lanes.cells) for (let k = 0; k < g.ids.length; k++) {
        const part = parts[k]?.[bin] ?? 0; if (!(part > 0)) continue;
        const cell: Cell = { ...cellRect(lanes, k, y, h), usd: part }, alpha = Math.min(1, 0.16 + 0.84 * Math.sqrt(part / full));
        fill(mat, cell.x, cell.y, cell.w, cell.h, color, alpha); place(g.ids[k]!, bin, ask, cell);
        if (lanes.cells.cw >= CELL_FIGURE && box.h >= 12) say(ctx, figure((ask ? said.ask : said.bid)[k]?.[bin] ?? 0), cell.x + cell.w - 3, mid, FONT.small, textOn(color, alpha, p), 'right', 0.9);
      }
      // On a full colour the size is written in the ink that reads there.
      if (!inside && end - 4 - tw < orders.x) inside = true;
      const onBar = inside && bars && (strong || lens >= 0);
      if (text) say(ctx, text, inside ? right - 5 : end - 4, mid, font, onBar ? textOn(color, STRONG, p) : p.text, 'right', strong || lens >= 0 ? 1 : 0.88);
      if (strong && bars && order) this.#paintWallMarks(ctx, b, order, bin, ask, full, lane, right, mid, inside ? right - 5 - tw - 4 : right, inside ? right - 5 - tw - 4 : end - 4 - tw - 2);
      if (pull?.kind === 'rows' && lanes.pull) {
        const row = pull.rows, change = (ask ? row.ask : row.bid)[bin]!, touched = row.touched[bin] === 1;
        if (change === change && Math.abs(change) >= 1 && (!own || ask === g.totalAsk[bin]! > g.totalBid[bin]!))
          say(ctx, signedFigure((ask ? pullSaid!.ask : pullSaid!.bid)[bin]!), lanes.pull.x + lanes.pull.w - 6, mid, FONT.figure, touched ? p.muted : color, 'right', touched ? 0.85 : Math.min(1, 0.45 + 0.55 * Math.sqrt(Math.abs(change) / maxPull)));
      }
    };
    // The largest change the price did not reach, so the numbers fade with their size (judged on the dollars, said in the page's units).
    const pullRows = pull?.kind === 'rows' ? pull.rows : null, pullSaid = pullRows && said !== g ? pullInUnits(pullRows, g) : pullRows;
    let maxPull = 1;
    if (pullRows) for (let bin = v.lo; bin <= v.hi; bin++) if (!pullRows.touched[bin]) for (const x of [pullRows.bid[bin]!, pullRows.ask[bin]!]) if (x === x) maxPull = Math.max(maxPull, Math.abs(x));
    for (let bin = v.hi; bin >= v.lo; bin--) { if (beyond(bin)) continue; if (bin >= v.markBin) drawPart(bin, true); if (bin <= v.markBin) drawPart(bin, false); }
    // What the usual row in view holds, over the bars: what the long ones are long beside. Measured by distance, it is the usual one that far out, whatever its size.
    let usual: { x: number; text: string } | null = null;
    if (bars && !lanes.cells) {
      const lengths: number[] = [], sizes: number[] = [];
      for (let bin = v.lo; bin <= v.hi; bin++) if (bin !== v.markBin && !beyond(bin) && valueAt(bin) > 0) { lengths.push(valueAt(bin) / fullAt(bin)); sizes.push(bin > v.markBin ? said.totalAsk[bin]! : said.totalBid[bin]!); }
      const at = middle(lengths);
      if (lengths.length >= 6 && at > 0) {
        const x = right - Math.round(at * lane) + 0.5; usual = { x, text: weights ? t('usual') : figure(middle(sizes)) };
        ctx.save(); ctx.strokeStyle = p.text; ctx.globalAlpha = 0.42; ctx.setLineDash([2, 3]); ctx.beginPath(); ctx.moveTo(x, v.head); ctx.lineTo(x, v.yEnd); ctx.stroke(); ctx.restore();
      }
    }
    if (lanes.far) for (const bin of walls.keys()) { const { y, h } = rowBox(v, bin); say(ctx, distancePct(lowOf(v, bin) + v.step / 2, v.mark), lanes.far.x, Math.round(y + h / 2), FONT.small, p.text, 'left', 0.9); }
    if (pull?.kind === 'filling' && lanes.pull) this.#paintPullFilling(ctx, pull.share, pull.waitS, lanes.pull.x, v);

    // The scale: a tick a row, a price every few of them and at each wall, and the live price in its window.
    this.#paintScale(state, b, v, walls);
    // The venue lines, and which one the pointer is on: near a line across its row, or on its entry in the key.
    const keyed = laidScale && totals ? this.#paintLines(b, v, laidScale) : { keys: [], hit: null };
    // What is written in the lane stands over the lines, never under them.
    if (totals && laidScale) { paintCurveTicks(mat, ctx, p, v, totals, laidScale.full); if (b.totals) this.#paintDistances(b, v, walls, false); }
    for (const c of [mat, ctx]) c.restore();
    const y = top.top + (top.top ? 0 : BLOCK_GAP), zone: Rect = { x: b.x + 8, y, w: b.w - 16, h: top.low ? v.head - y - 1 : top.h };
    const laid: Laid = { fullAt, walls, pull: pullRows, pullSaid, scale: laidScale, keys: keyed.keys };
    const read = this.#paintPointer(state, b, v, laid, keyed.hit, zone);
    this.#paintHead(state, b, v, top, zone, read, pull, laidScale, keyed.keys, usual);
  }

  /** A row's pieces in the Compact bar, their places measured outward from the scale. */
  #pieces(b: Book, order: readonly number[], bin: number, ask: boolean, full: number, lane: number): BarPiece[] {
    const side = ask ? b.usd.ask : b.usd.bid;
    return barPieces(order.map(i => b.usd.ids[i]!), order.map(i => side[i]?.[bin] ?? 0), full, 0, lane, PIECE_MIN_PX);
  }

  /** The rows whose size is written: the walls, the largest quarter of the bars in view, and the row read with the one across from it. */
  #figuredOf(b: Book, v: View, walls: ReadonlyMap<number, Wall>, length: (bin: number) => number): Set<number> {
    const held = this.#figures.held, name = (bin: number): string => `${b.id ?? ''}|${v.bin0 + bin}`, out = new Set<number>(walls.keys()), all: number[] = [];
    for (let bin = v.lo; bin <= v.hi; bin++) { const l = length(bin); if (l > 0) all.push(l); }
    const least = all.sort((x, y) => x - y)[Math.floor(all.length * FIGURED)] ?? Infinity;
    for (let bin = v.lo; bin <= v.hi; bin++) { const l = length(bin), key = name(bin); if (l >= (held.has(key) ? least * FIGURED_HOLD : least)) { out.add(bin); held.add(key); } else held.delete(key); }
    if (held.size > 2_000) held.clear();
    const hv = this.#hover; if (hv && !this.#drag && hv.x >= b.x && hv.x < b.x + b.w && hv.y >= v.head && hv.y < v.yEnd) { const bin = binAt(v, hv.y); out.add(bin); out.add(2 * v.markBin - bin); }
    return out;
  }
  /** The walls of a book: the few rows of each side that hold far more than the rows around them; one that was a wall at the last frame stays one until it clearly is none. */
  #wallsOf(b: Book, v: View): Map<number, Wall> {
    const out = new Map<number, Wall>(), held = this.#walls.held;
    // One exchange's book is judged within its reach: the empty rows past its end are not the neighbourhood of its last orders.
    const lo = b.cover ? Math.max(0, Math.floor(b.cover.lo / v.step) - v.bin0) : 0, hi = b.cover ? Math.min(v.nBins - 1, Math.floor(b.cover.hi / v.step) - v.bin0) : v.nBins - 1;
    for (const ask of [true, false]) {
      const key = `${b.id ?? ''}|${ask ? 'a' : 'b'}|`, values = ask ? b.usd.totalAsk : b.usd.totalBid;
      const from = ask ? Math.max(v.lo, v.markBin + 1) : Math.max(v.lo, lo), to = ask ? Math.min(v.hi, hi) : Math.min(v.hi, v.markBin - 1), rows = to - from + 1;
      const found = pickWalls(values, { from, to, lo: ask ? v.markBin + 1 : lo, hi: ask ? hi : v.markBin - 1, held: bin => held.has(`${key}${v.bin0 + bin}`), most: rows < 8 ? 1 : rows < 14 ? 2 : WALL.most });
      for (const k of held) if (k.startsWith(key)) held.delete(k);
      for (const w of found) { out.set(w.bin, w); held.add(`${key}${v.bin0 + w.bin}`); }
    }
    return out;
  }

  /** Whose a wall is: the marks of the exchanges on their parts of it as far as the size leaves them room (`free`), with the part's own size where that fits too; the largest one's past the end of a short bar (`beyond` it and its size). */
  #paintWallMarks(c: CanvasRenderingContext2D, b: Book, order: readonly number[], bin: number, ask: boolean, full: number, lane: number, right: number, mid: number, free: number, beyond: number): void {
    let marked = false, first: BarPiece | null = null, end = right;
    for (const piece of this.#pieces(b, order, bin, ask, full, lane)) {
      const x1 = Math.min(free, right - Math.round(piece.x)), x0 = right - Math.round(piece.x + piece.w); end = x0;
      if (!piece.id) continue;
      if (!first || piece.usd > first.usd) first = piece;
      if (x1 - x0 < 17) continue;
      const i = b.usd.ids.indexOf(piece.id), text = figure((ask ? b.said.ask : b.said.bid)[i]?.[bin] ?? 0), sw = widthOf(c, FONT.small, text) + 4, sized = x1 - x0 >= 12 + sw + 8, x = Math.round((x0 + x1 - (sized ? sw : 0)) / 2);
      drawVenueMark(c, piece.id, x, mid, 12); marked = true;
      if (sized) say(c, text, x + 9, mid, FONT.small, textOn(ask ? this.#palette.ask : this.#palette.bid, STRONG, this.#palette), 'left', 0.9);
    }
    const past = Math.min(end, beyond);
    if (!marked && first?.id && past - 18 >= b.lanes.orders.x) drawVenueMark(c, first.id, past - 10, mid, 12);
  }

  /** The running totals from the price outward, each side's against the other's at the same distance, read at round distances and at the walls. */
  #paintTotals(state: AppState, b: Book, v: View, walls: ReadonlyMap<number, Wall>): void {
    const lane = b.lanes.totals!, p = this.#palette, mat = this.#mat, ctx = this.#ctx, { cum } = b, compare = state.highlight.on;
    const other = (bin: number, ask: boolean): number => (ask ? cum.bid : cum.ask)[Math.max(0, Math.min(v.nBins - 1, 2 * v.markBin - bin))]!;
    const rowsOf = (ask: boolean): number[] => { const out: number[] = []; for (let bin = ask ? Math.max(v.lo, v.markBin) : Math.min(v.hi, v.markBin); ask ? bin <= v.hi : bin >= v.lo; bin += ask ? 1 : -1) { if (b.cover && beyondCover(b.cover, lowOf(v, bin), v.step)) break; out.push(bin); } return out; };
    const sides = [true, false].map(ask => ({ ask, bins: rowsOf(ask) }));
    let most = 1;
    for (const { ask, bins } of sides) for (const bin of bins) most = Math.max(most, (ask ? cum.ask : cum.bid)[bin]!, compare ? other(bin, ask) : 0);
    most = this.#full(`sum|${b.id ?? ''}|${v.step}`, most);
    const x = (sum: number): number => lane.x + 1 + Math.round(Math.min(1, sum / most) * (lane.w - 2));
    for (const { ask, bins } of sides) paintTotal(mat, ctx, bins.map((bin): TotalRow => { const { y, h } = sideBox(v, bin, ask); return { near: ask ? y + h : y, far: ask ? y : y + h, own: x((ask ? cum.ask : cum.bid)[bin]!), other: x(other(bin, ask)) }; }), lane.x + 1, ask ? p.ask : p.bid, ask ? p.bid : p.ask, compare);
    // The exchange held alight: its own part of the totals.
    const lit = this.#lit === null || b.usd.ids.length < 2 ? -1 : b.usd.ids.indexOf(this.#lit);
    if (lit >= 0 && !b.id) { const own = venueCumulative(b.usd, lit, v.markBin); for (const { ask, bins } of sides) paintPart(ctx, bins.map((bin): TotalRow => { const { y, h } = sideBox(v, bin, ask), at = x((ask ? own.ask : own.bid)[bin]!); return { near: ask ? y + h : y, far: ask ? y : y + h, own: at, other: at }; }), p.text); }
    this.#paintDistances(b, v, walls, true);
  }
  /**
   * How far from the price, at the totals' lane's left edge: of each wall opposite its row, and at round distances, each a line across the lane with
   * the running total there over it (`figures`). The exchanges' lines have a scale of their own, so there no totals, and they lie close together at
   * the left edge, so the distances stand at the right one. A round distance beside a wall's gives way to it.
   */
  #paintDistances(b: Book, v: View, walls: ReadonlyMap<number, Wall>, figures: boolean): void {
    const lane = b.lanes.totals!, p = this.#palette, ctx = this.#ctx;
    const taken: number[] = [], ink = (text: string, y: number, alpha: number): void => { sayOver(ctx, text, figures ? lane.x + 4 : lane.x + lane.w - 3, y, FONT.small, p.text, p.panel, figures ? 'left' : 'right', alpha); };
    // A wall's distance has two decimals where the round ones have, so the two read as one column.
    const dist = distanceStep(v.mark / v.step * v.rowH), digits = distanceDigits(dist);
    for (const bin of walls.keys()) { const { y, h } = rowBox(v, bin), mid = Math.round(y + h / 2); taken.push(mid); ink(distancePct(lowOf(v, bin) + v.step / 2, v.mark, digits === 2 ? 2 : undefined), mid, 0.9); }
    if (!(dist > 0)) return;
    for (const ask of [true, false]) for (let k = 1; k < 60; k++) {
      const share = k * dist * (ask ? 1 : -1), y = Math.round(heightOf(v, v.mark * (1 + share)));
      if (y < v.head + 13 || y > v.yEnd - 2) { if (ask ? y < v.head : y > v.yEnd) break; continue; }
      const bin = binAt(v, y); if (bin < 0 || bin >= v.nBins || (b.cover && beyondCover(b.cover, lowOf(v, bin), v.step))) break;
      const text = figure((ask ? b.cumSaid.ask : b.cumSaid.bid)[bin]!), far = distancePct(v.mark * (1 + share), v.mark, digits);
      fill(ctx, lane.x, y, lane.w, 1, p.text, 0.2);
      if (figures) sayOver(ctx, text, lane.x + lane.w - 3, y - 7, FONT.strong, p.text, p.panel, 'right');
      // The bottom row has the values of the lines' scale.
      if (!figures && y > v.yEnd - 14) continue;
      if ((figures ? widthOf(ctx, FONT.strong, text) : 0) + widthOf(ctx, FONT.small, far) + 14 <= lane.w && !taken.some(at => Math.abs(at - (y - 7)) < 12)) ink(far, y - 7, 0.72);
    }
  }

  /** The scale of prices: a tick a row, a price every few rows and at every wall (bold), and the live price in its window, at its own height among them. */
  #paintScale(state: AppState, b: Book, v: View, walls: ReadonlyMap<number, Wall>): void {
    const { scale, orders, totals } = b.lanes, p = this.#palette, ctx = this.#ctx, every = scaleEvery(v.step, v.rowH), mids: number[] = [], long: boolean[] = [];
    const tone = this.#toneOf(state);
    const parked = this.#parked, y = parked === 'top' ? v.head + WINDOW_H / 2 + 6 : parked === 'bottom' ? v.yEnd - WINDOW_H / 2 - 6 : v.ym;
    for (let bin = v.hi; bin >= v.lo; bin--) {
      const box = rowBox(v, bin), mid = Math.round(box.y + box.h / 2), major = (v.bin0 + bin) % every === 0, isWall = walls.has(bin);
      mids.push(mid); long.push(major || isWall);
      if ((major || isWall) && Math.abs(mid - y) >= CLEAR && mid >= v.head + 5 && mid <= v.yEnd - 5) say(ctx, fmtPrice(lowOf(v, bin), v.step), scale.x + scale.w / 2, mid, isWall ? FONT.strong : FONT.figure, p.text, 'center', isWall ? 1 : 0.8);
    }
    paintTicks(this.#mat, p, scale.x, scale.w, mids, long);
    if (!parked) { const at = Math.round(v.ym); fill(this.#mat, orders.x, at, scale.x - orders.x, 1, tone, 0.5); if (totals) fill(this.#mat, totals.x, at, totals.w, 1, tone, 0.5); }
    paintWindow(ctx, p, { x: scale.x + 1, w: scale.w - 2, y, text: fmtPrice(v.mark), tone, left: true, right: totals !== null, edge: parked });
  }

  /** The venue lines in the totals' lane: which one the pointer is on (across its row, or on its entry in the key), and the lines drawn. */
  #paintLines(b: Book, v: View, scale: CurveScale): { keys: { x0: number; x1: number }[]; hit: { k: number; bin: number | null; ask: boolean } | null } {
    const lane = b.lanes.totals!, hv = this.#hover, keys = keySpans(b.curves.length, lane.x + 2, lane.w - 2);
    let hit: { k: number; bin: number | null; ask: boolean } | null = null;
    if (hv && !this.#drag) {
      if (hv.y >= v.head - LANES_H && hv.y < v.head) { const k = keys.findIndex(s => hv.x >= s.x0 && hv.x < s.x1); if (k >= 0) hit = { k, bin: null, ask: false }; }
      else if (hv.y >= v.head && hv.y < v.yEnd && hv.x >= lane.x && hv.x <= lane.x + lane.w + CURVE_HIT_PX) {
        const bin = binAt(v, hv.y), ask = askAt(v, bin, hv.y);
        // A dash that is not drawn is not there to point at: a carried row answers only for the line already under the pointer, or one drawn dashed alone.
        const k = nearestCurve(b.curves.map((c, j) => scale.carried(c, bin, ask) && scale.capped(c, ask) && j !== this.#heldCurve ? null : scale.x(c, bin, ask)), hv.x);
        if (k !== null) hit = { k, bin, ask };
      }
    }
    this.hoveredCurve = hit?.k ?? null;
    paintCurves(this.#ctx, b.curves, v, lane, scale, this.hoveredCurve);
    return { keys, hit };
  }

  /**
   * The canvas's head: whose the book is where each exchange has its own, both sides by stretch while nothing is read (`read`), and a line over the lanes:
   * the change's window, the unit of the sizes, what the usual row holds and what the totals are.
   */
  #paintHead(state: AppState, b: Book, v: View, top: HeadBox, zone: Rect, read: boolean, pull: ReturnType<PullHistory['view']> | null, scale: CurveScale | null, keys: readonly { x0: number; x1: number }[], usual: { x: number; text: string } | null): void {
    const p = this.#palette, ctx = this.#ctx, { orders, totals, cells } = b.lanes, source = this.#sourceOf(state, b, v);
    if (b.id) {
      const y = top.top / 2 + 1, x0 = b.x + 8, name = bookName(b.id), own = within(source, LEAD_SHARE, b.id), answer = own.bid + own.ask > 0 ? depthAnswer(own.bid, own.ask, false).lead : null, less = answer ? answer.less ?? answer.text : '';
      drawVenueMark(ctx, b.id, x0 + 7, y, 12); say(ctx, name, x0 + 18, y, FONT.name, p.text);
      if (less && widthOf(ctx, FONT.name, less) <= b.w - 16 - 18 - widthOf(ctx, FONT.name, name) - 10) say(ctx, less, b.x + b.w - 8, y, FONT.name, answer!.tone === 'bid' ? p.bid : answer!.tone === 'ask' ? p.ask : p.text, 'right');
    }
    if (!read) paintStretches(this.#mat, ctx, p, { ...zone, h: top.h }, stretches(source, STRETCHES, b.id ?? undefined), top.low);
    else if (top.low) return;
    const line = v.head - LANES_H / 2 - 1;
    if (pull && b.lanes.pull) say(ctx, pull.kind === 'filling' ? `Δ ${t('{n} s', { n: pull.waitS })}…` : pull.kind === 'fine' ? 'Δ –' : `Δ ${windowText(state.pullStack)}`, b.lanes.pull.x + b.lanes.pull.w - 6, line, FONT.word, p.muted, 'right');
    const right = orders.x + orders.w - 2, unit = unitName(), uw = widthOf(ctx, FONT.word, unit), said = uw + 6 <= orders.w;
    if (said) say(ctx, unit, right - 5, line, FONT.word, p.muted, 'right');
    if (usual) { const half = widthOf(ctx, FONT.word, usual.text) / 2, x = Math.max(orders.x + half, Math.min(usual.x, right - 5 - (said ? uw + 8 : 0) - half)); if (x - half >= orders.x) { say(ctx, usual.text, x, line, FONT.word, p.muted, 'center'); if (Math.abs(x - usual.x) < half + 6) fill(ctx, Math.floor(usual.x), v.head - 4, 1, 4, p.text, 0.5); } }
    if (cells) this.#paintCellHeads(ctx, b, v, line);
    if (!totals) return;
    if (!b.totals) { sayWrapped(ctx, t('Recenter for the running totals'), totals.x + totals.w / 2, (v.head + v.yEnd) / 2, totals.w - 8, p.muted); return; }
    if (scale) {
      const ends = [v.hi, v.lo], runs = (c: Curve): boolean => ends.some(bin => bin !== v.markBin && scale.carried(c, bin, bin > v.markBin)), alone = b.curves.some(c => ends.some(bin => bin !== v.markBin && scale.carried(c, bin, bin > v.markBin) && !scale.capped(c, bin > v.markBin)));
      paintCurveKey(ctx, p, b.curves, keys, totals.x + 2, line, totals.w - 2, this.hoveredCurve, alone || (this.hoveredCurve !== null && runs(b.curves[this.hoveredCurve]!)));
      return;
    }
    say(ctx, t('Total'), totals.x + 4, line, FONT.word, p.muted);
    // Lines asked for and none drawn: say why rather than leave them out unexplained.
    if (this.#mode() === 'compact' && state.ladderCurves > 0 && this.#curvesLeftOut.length) sayWrapped(ctx, t('No book reaches {n} rows at this step', { n: CURVE_MIN_ROWS }), totals.x + totals.w / 2, v.yEnd - 24, totals.w - 8, p.muted);
  }
  /** What the head's figures of a book are read from. */
  #sourceOf(state: AppState, b: Book, v: View): BookSource { return { kernels: this.kernels, frame: state.levels!, ids: b.id ? this.#singleIds(state) : [...b.ids], mark: v.mark }; }
  /** Aggregated: whose each column is, by its mark, and by its short name running upward where it is too narrow for one. */
  #paintCellHeads(ctx: CanvasRenderingContext2D, b: Book, v: View, line: number): void {
    const { cw } = b.lanes.cells!, p = this.#palette;
    b.usd.ids.forEach((id, k) => {
      const { x, w } = cellRect(b.lanes, k, 0, 0), mid = x + w / 2;
      if (cw >= CELL_MARKED) { drawVenueMark(ctx, id, Math.round(mid), line, Math.min(14, cw - 2)); return; }
      ctx.save(); ctx.translate(mid, v.head - 3); ctx.rotate(-Math.PI / 2); say(ctx, venueCode(id), 0, 0, FONT.small, p.muted); ctx.restore();
    });
  }

  /**
   * The pull/stack column while its window fills (nothing to compare until a snapshot one window old exists: 15 s, a minute or five): the
   * column shaded, a bar along its left edge rising with the share of the window held, and "Loading… 42 s" running up the column (down it where
   * the characters stand, vertical-text.ts), centred on the live price (the column is too narrow for the words across).
   */
  #paintPullFilling(ctx: CanvasRenderingContext2D, share: number, waitS: number, x: number, v: View): void {
    const p = this.#palette, top = v.head, h = v.yEnd - top, w = this.#lanes?.pull?.w ?? 0; if (!(h > 0)) return;
    ctx.save();
    fill(ctx, x, top, w - 8, h, p.line, 0.35); fill(ctx, x + 1, top + h * (1 - share), 3, h * share, p.ui, 0.9);
    const cy = Math.min(Math.max(v.ym >= top && v.ym < v.yEnd ? v.ym : top + h / 2, top + 60), top + h - 60);
    ctx.fillStyle = p.muted; ctx.font = FONT.wait; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const words = `${t('Loading…')} ${t('{n} s', { n: waitS })}`, mid = Math.round(x + (w - 8) / 2 + 2);
    if (textRunsDown()) paintDown(ctx, words, mid, Math.round(cy - downLength(ctx, words, 24) / 2), 24);
    else { ctx.translate(mid, cy); ctx.rotate(-Math.PI / 2); ctx.fillText(words, 0, 0); }
    ctx.restore();
  }

  /* ---- the pointer ------------------------------------------------------------------------------------------------------------------------------ */

  /** What the pointer is on, boxed where it is drawn and said in the head (`zone`), never over the rows; the Mirror comparison around it; and its row's price on the scale. True where something was said. */
  #paintPointer(state: AppState, b: Book, v: View, laid: Laid, hit: { k: number; bin: number | null; ask: boolean } | null, zone: Rect): boolean {
    const hv = this.#hover, p = this.#palette, ctx = this.#ctx;
    if (!hv || this.#drag || hv.x < b.x || hv.x >= b.x + b.w || hv.y >= v.yEnd) return false;
    const facts = (lines: readonly InfoLine[] | null): boolean => { if (lines) paintFacts(this.#mat, ctx, p, zone, lines); return lines !== null; };
    if (hit && laid.scale) return facts(this.#curveInfo(state, b, v, laid.scale, b.curves[hit.k]!, hit));
    if (hv.y < v.head) return facts(this.#headLines(state, b, v, hv));
    if (this.#onParked(hv.x, hv.y)) return false;
    const { scale } = b.lanes, bin = binAt(v, hv.y), on = this.#pointed(state, b, v, laid, hv), stats = this.#mirrorAt(b, v, bin);
    // Mirror: the rows from the price to the pointed one and as many on the other side, the rest dimmed.
    if (stats && state.show.mirror) {
      this.mirror = stats;
      const half = Math.abs(bin - v.markBin), top = rowBox(v, v.markBin + half).y, foot = rowBox(v, v.markBin - half);
      ctx.save(); ctx.beginPath(); ctx.rect(b.x, v.head, b.w, v.yEnd - v.head); ctx.clip();
      dimOutside(ctx, b.x, b.w, v.head, v.yEnd, top, foot.y + foot.h, p.bg, 0.55);
      paintBand(ctx, p, b.x, b.w, { y: top, color: p.ask, label: '' }, { y: foot.y + foot.h, color: p.bid, label: '' }, { y0: v.head, y1: v.yEnd });
      ctx.restore();
    }
    // The row's own price on the scale, beside the live price's window and never over it (that row has the window).
    if (bin !== v.markBin && bin >= 0 && bin < v.nBins) {
      const { y, h } = rowBox(v, bin), mid = Math.round(y + h / 2), at = this.#parked ? mid : bin > v.markBin ? Math.min(mid, Math.round(v.ym) - WINDOW_H / 2 - 8) : Math.max(mid, Math.round(v.ym) + WINDOW_H / 2 + 8);
      ctx.save(); ctx.beginPath(); ctx.rect(b.x, v.head, b.w, v.yEnd - v.head); ctx.clip(); paintPointed(ctx, p, scale.x, scale.w, at, fmtPrice(lowOf(v, bin), v.step)); ctx.restore();
    }
    if (on?.box) {
      // A row cut by the head or the foot is boxed where it shows; one wholly past them gets no box: it would be drawn outside.
      const y0 = Math.max(v.head, on.box.y), y1 = Math.min(v.yEnd, on.box.y + on.box.h);
      if (y1 - y0 >= 2) { ctx.save(); ctx.strokeStyle = p.text; ctx.lineWidth = 1; ctx.globalAlpha = 0.95; ctx.strokeRect(on.box.x + 0.5, y0 + 0.5, Math.max(1, on.box.w - 1), y1 - y0 - 1); ctx.restore(); }
    }
    if (on?.lines) return facts(on.lines);
    const row = this.#rowRead(b, v, laid, bin, on?.first ?? null, state); if (!row) return false;
    paintReadout(this.#mat, ctx, p, zone, row); return true;
  }
  /** The row read, and the one as far on the other side: what waits there, what adds up on the way to it, and whose it is (`first`: the exchange pointed at stands first). */
  #rowRead(b: Book, v: View, laid: Laid, bin: number, first: string | null, state: AppState): Readout | null {
    if (bin < 0 || bin >= v.nBins) return null;
    const { said } = b, on = askAt(v, bin, this.#hover!.y), off = Math.abs(bin - v.markBin);
    const sideAt = (ask: boolean): ReadSide | null => {
      const k = v.markBin + (ask ? off : -off); if (k < 0 || k >= v.nBins) return null;
      const low = lowOf(v, k); if (b.cover && beyondCover(b.cover, low, v.step)) return null;
      const parts = ask ? said.ask : said.bid, wall = laid.walls.get(k), note = ask === on ? this.#noteOf(b, v, laid, k, ask, state) : '';
      const venues = b.id ? [] : said.ids.map((id, i) => ({ id, size: parts[i]?.[k] ?? 0 })).filter(q => q.size > 0).sort((x, y) => (y.id === first ? 1 : 0) - (x.id === first ? 1 : 0) || y.size - x.size);
      return { prices: `${fmtPrice(low, v.step)} – ${fmtPrice(low + v.step, v.step)}`, size: (ask ? said.totalAsk : said.totalBid)[k]!, total: b.totals ? (ask ? b.cumSaid.ask : b.cumSaid.bid)[k]! : null, venues, ...(wall ? { wall: wall.times } : {}), ...(note ? { note } : {}) };
    };
    return { distance: farWords((lowOf(v, bin) + v.step / 2) / v.mark - 1), bid: sideAt(false), ask: sideAt(true), on: on ? 'ask' : 'bid', pinned: this.#pin !== null };
  }
  /** What changed at a row: over the change column's window while that is on, else the last change the cues saw there. */
  #noteOf(b: Book, v: View, laid: Laid, bin: number, ask: boolean, state: AppState): string {
    const change = laid.pull && laid.pullSaid ? (ask ? laid.pullSaid.ask : laid.pullSaid.bid)[bin]! : NaN;
    if (change === change) return `${signedFigure(change)} · ${windowText(state.pullStack)}`;
    const low = lowOf(v, bin), last = this.#changesAt(b.id ? [b.id] : b.usd.ids, ask, low, low + v.step, b.usd, bin)[0];
    return last ? `${signedFigure(last.usd)} · ${agoText(last.ageMs)}` : '';
  }
  /** Both sides from the price out to a row, the same distance each way; null in the price's own row and where there are no running totals. */
  #mirrorAt(b: Book, v: View, bin: number): MirrorStats | null {
    if (!b.totals || bin === v.markBin) return null;
    const other = 2 * v.markBin - bin, held = (i: number): boolean => i >= 0 && i < v.nBins, { bid, ask } = this.#within(b, v, Math.abs(bin - v.markBin));
    return mirrorStats(v.mark, v.mark + (bin - v.markBin) * v.step, ask, bid, !held(bin) || !held(other));
  }

  /** What the lanes' line says more of when it is pointed at: the change's column, an exchange's column, the totals. */
  #headLines(state: AppState, b: Book, v: View, hv: { x: number; y: number }): InfoLine[] | null {
    const { lanes } = b;
    if (hv.y < v.head - LANES_H - (lanes.cells && lanes.cells.cw < CELL_MARKED ? NAMES_H : 0)) return null;
    if (lanes.pull && hv.x < lanes.pull.x + lanes.pull.w) return [{ text: t('Pull/stack, {window}', { window: windowText(state.pullStack) }), bold: true }, { text: this.#pullTip(), wrap: true }];
    const id = lanes.cells && hv.x >= lanes.cells.x && hv.x < lanes.cells.x + lanes.cells.w ? b.usd.ids[columnAt(lanes, hv.x)] : undefined;
    if (id) {
      const source = this.#sourceOf(state, b, v), own = within(source, LEAD_SHARE, id), all = within(source, LEAD_SHARE), cover = coverage(state.levels?.books.find(q => q.id === id), v.mark);
      return [{ text: `${bookName(id)} · ±${shareText(LEAD_SHARE)}`, bold: true, mark: id }, { label: t('Bids'), text: figure(own.bid), color: 'below' }, { label: t('Asks'), text: figure(own.ask), color: 'above' },
        { label: t('Share of the depth shown'), text: `${Math.round((own.bid + own.ask) / Math.max(1e-9, all.bid + all.ask) * 100)}%` }, ...(cover ? [{ label: t('Its book reaches'), text: reachText(cover, v.mark) }] : [])];
    }
    if (lanes.totals && b.totals && hv.x >= lanes.totals.x) return [{ text: t('Total'), bold: true }, { text: t('Everything that waits from the live price out to each row.'), wrap: true }, ...(state.highlight.on ? [{ text: t('The stronger part shows how far a side is ahead at the same distance. The dashed line is the other side\'s total.'), wrap: true }] : [])];
    return null;
  }

  /**
   * What the pointer is directly on, if it is on something drawn: a mark beside the scale says the change that left it, an exchange's cell that exchange's
   * part of the row, and a piece of a bar whose it is. Everything else is its row. What is pointed at is found on the bars as they are laid out, from
   * the dollars; what is said is in the page's units.
   */
  #pointed(state: AppState, b: Book, v: View, laid: Laid, hv: { x: number; y: number }): Pointed | null {
    const { lanes, usd: g, said, stack: order } = b, { scale, orders, cells } = lanes, bin = binAt(v, hv.y);
    if (bin < 0 || bin >= v.nBins) return null;
    const low = lowOf(v, bin), step = v.step, title = b.id ? { title: bookName(b.id) } : {}, ids = b.id ? [b.id] : g.ids, row = rowBox(v, bin);
    if (b.cover && beyondCover(b.cover, low, step)) { const id = b.id ?? b.ids[0]!; return { lines: [{ text: bookName(id), bold: true, mark: id }, { label: t('Its book reaches'), text: reachText(b.cover, v.mark) }], box: null }; }
    const ask = askAt(v, bin, hv.y), saidAt = (i: number): number => (ask ? said.ask[i] : said.bid[i])?.[bin] ?? 0;
    // The scale's margin answers for a row whose level may have emptied (the mark of a cell that went to nothing has no bar to point at). The mark in
    // it is what is pointed at, and it says the side it was made on: the row may show the other side by now.
    if (this.#cues.gutter && hv.x >= scale.x && hv.x < scale.x + 1 + GUT_W) {
      const mark = this.#cues.board.markAt(v.bin0 + bin, b.id ?? '');
      if (mark) {
        const changes = this.#changesAt(ids, mark.side === 'ask', low, low + step, g, bin);
        if (changes.length) return { lines: gutterLines({ low, step, mark: v.mark, ask: mark.side === 'ask', changes, ...title }), box: { x: scale.x + 1, y: row.y, w: GUT_W, h: row.h } };
      }
    }
    const size = (ask ? g.totalAsk : g.totalBid)[bin]!; if (!(size > 0) || hv.x >= scale.x) return null;
    const { y, h } = barBox(v, bin, ask), right = orders.x + orders.w - 2, lane = orders.w - 2, full = laid.fullAt(bin);
    if (cells && hv.x >= cells.x && hv.x < cells.x + cells.w) {
      const k = columnAt(lanes, hv.x), id = g.ids[k]!; if (!(saidAt(k) > 0)) return null;
      // An exchange's part of the row says its own changes and its heat.
      const kind = state.ladderCues.heat, held = kind === 'off' ? null : this.#cues.tracker.heat(id, ask ? 'ask' : 'bid', low, low + step, Date.now()), heat: HeatFact | null = held && kind !== 'off' ? { kind, ...held } : null;
      const facts: LevelFacts = { low, step, mark: v.mark, ask, size: (ask ? said.totalAsk : said.totalBid)[bin]!, cumulative: b.totals ? (ask ? b.cumSaid.ask : b.cumSaid.bid)[bin]! : null, venues: [], changes: this.#changesAt([id], ask, low, low + step, g, bin), ...(heat ? { heat } : {}) };
      return { lines: venueCellLines(facts, { name: bookName(id), usd: saidAt(k), id }), box: cellRect(lanes, k, y, h) };
    }
    if (state.ladderShow === 'cumulative') return null;
    if (!order) { const len = Math.max(1, Math.round(size / full * lane)); return hv.x >= right - len ? { lines: null, box: { x: right - len, y, w: len, h } } : null; }
    const piece = pieceAt(this.#pieces(b, order, bin, ask, full, lane), right - hv.x);
    return piece ? { lines: null, box: pieceRect(piece, right, y, h, right), ...(piece.id ? { first: piece.id } : {}) } : null;
  }

  /**
   * The latest changes the cues saw at a price row, newest first: each of the books' `ids` own (the last two minutes), named as a popup names a book.
   * Each is the row's change as the light made it (`rowEvents` over the events of the newest publication that touched the row: shared over the row
   * and added up), so the figure the pointer reads is the one the cell was lit with, and a row of several bins that changed together says their sum.
   * The cues keep dollars; a change is said in the page's units (units.ts), in coins over the price in the row's middle.
   */
  #changesAt(ids: readonly string[], ask: boolean, lo: number, hi: number, g: Grouped, bin: number): ChangeFact[] {
    // The grouping's own step, never `hi - lo` (the difference of two products is not the step at a decimal one: 0.10000000000582077 for 0.1).
    const now = Date.now(), out: ChangeFact[] = [], step = g.step, scale = this.#cues.scale;
    // What a venue shows in the row now: a row is emptied only if it holds nothing (the change is the part of the row that it touched).
    const held = (id: string): number => { const i = g.ids.indexOf(id); return (ask ? g.ask[i] : g.bid[i])?.[bin] ?? 0; };
    for (const id of ids) {
      const events = this.#cues.tracker.recentEvents(id, ask ? 'ask' : 'bid', lo, hi);
      const r = events.length ? latestRowChange(byPublication(events), g.bin0 + bin, step, scale) : null;
      if (!r || now - r.wall > CHANGE_HOVER_MS) continue;
      const traded = this.#tradedMeanwhile(id, ask, lo, hi, r.prevWall, r.wall);
      out.push({ name: bookName(id), id, usd: inCoins() ? r.usd / ((g.bin0 + bin + 0.5) * step) : r.usd, ageMs: Math.max(0, now - r.wall), removed: r.removed && held(id) === 0, pair: r.pair, ...(traded !== null ? { traded } : {}) });
    }
    return out.sort((a, b) => a.ageMs - b.ageMs);
  }

  /** What traded on `id` at a row around a change seen between the snapshots at `prevWall` and `wall` (null: the tape does not say). Held a second, so a pointer moving over the row does not read the tape again for every draw. */
  #traded = new Map<string, { at: number; usd: number | null }>();
  #tradedMeanwhile(id: string, ask: boolean, lo: number, hi: number, prevWall: number, wall: number): number | null {
    const ring = this.hub?.tape; if (!ring) return null;
    const coins = inCoins(), key = `${id}|${ask ? 1 : 0}|${lo}|${hi}|${prevWall}|${wall}|${coins ? 'coins' : 'usd'}`, now = performance.now(), held = this.#traded.get(key);
    if (held && now - held.at < 1_000) return held.usd;
    if (this.#traded.size > 64) this.#traded.clear();
    const usd = tradedInRow(ring, { id, ask, lo, hi, ...meanwhile(prevWall, wall), now: Date.now(), coins });
    this.#traded.set(key, { at: now, usd });
    return usd;
  }

  /** A venue line under the pointer: a dot where it crosses the pointer's row, and what it says there; on the key, the venue, its volume and which books have no line. */
  #curveInfo(state: AppState, b: Book, v: View, scale: CurveScale, c: Curve, hit: { bin: number | null; ask: boolean }): InfoLine[] | null {
    const p = this.#palette, ctx = this.#ctx, window = rankText(state.cvd.rank), name = bookName(c.venue.id), volume = this.#volumeShown(c);
    if (hit.bin === null) {
      const out = this.#curvesLeftOut;
      return [{ text: name, bold: true, mark: c.venue.id }, volume !== null ? { label: t('Traded, last {window}', { window }), text: `${amount(volume)} · #${c.venue.rank}` } : { text: t('No trade data: ranked by its book') },
        ...(c.cover ? [{ label: t('Its book reaches'), text: reachText(c.cover, v.mark) }] : []), ...(out.length ? [{ label: t('Too short for a line'), text: out.map(q => venueLabel(q.id)).join(', ') }] : [])];
    }
    const { bin, ask } = hit, x = scale.x(c, bin, ask); if (x === null) return null;
    paintCurveDot(ctx, p, c, v, bin, ask, x);
    const reach = scale.carried(c, bin, ask) && c.cover ? (ask ? c.cover.hi : c.cover.lo) : null, side = ask ? 'ask' : 'bid';
    return curveLines({ id: c.venue.id, name, rank: c.venue.rank, low: lowOf(v, bin), step: v.step, ask, mark: v.mark,
      venueCum: c.cum[side][bin]!, totalCum: b.cumSaid[side][bin]!, venueLevel: b.said[side][c.index]?.[bin] ?? 0, volume, window, full: scale.full, reach });
  }

  /**
   * A venue line's traded volume as it is written: the ranking's dollars, or in coins the coins traded over the same window, each second's
   * dollars over its own price (units.ts; the ranking itself stays on the dollars).
   */
  #volumeShown(c: Curve): number | null {
    if (c.venue.volume === null || !inCoins()) return c.venue.volume;
    const coins = this.hub?.flow.coinsOf(c.venue.id), w = this.#rankWindow;
    return coins && !coins.empty ? coins.gross(w.from, w.to) : null;
  }
}

/** Where a side's bar stands in a bin's row: a little room above and below it, and a hair between the two parts of the price's own row. */
function barBox(v: View, bin: number, ask: boolean): { y: number; h: number } {
  const box = sideBox(v, bin, ask), own = bin === v.markBin, inset = barInset(box.h), top = own && !ask ? 1 : inset;
  return { y: box.y + top, h: Math.max(1, box.h - top - (own && ask ? 1 : inset)) };
}
/** A piece of a Compact bar on the canvas, measured outward from the scale (`right`): a hair of ground between it and the next one, except where the row's size is written over it (from `figureX` on). */
function pieceRect(piece: BarPiece, right: number, y: number, h: number, figureX: number): Rect {
  const x1 = right - Math.round(piece.x), x0 = right - Math.round(piece.x + piece.w), gap = x1 - x0 < 3 || x0 > figureX ? 0 : 1;
  return { x: x0 + gap, y, w: Math.max(1, x1 - x0 - gap), h };
}
/** Aggregated: exchange `k`'s column (the first one nearest the bar), and the column at `x`. */
function cellRect(lanes: Lanes, k: number, y: number, h: number): Rect { const c = lanes.cells!; return { x: c.x + c.w - (k + 1) * c.cw + (c.cw > 6 ? 2 : 1), y, w: Math.max(2, c.cw - (c.cw > 6 ? 2 : 1)), h }; }
const columnAt = (lanes: Lanes, x: number): number => Math.max(0, Math.min(lanes.cells!.n - 1, Math.floor((lanes.cells!.x + lanes.cells!.w - x - 1e-6) / lanes.cells!.cw)));
