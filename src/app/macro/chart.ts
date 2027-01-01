import { t } from '../i18n.ts';
import { el } from '../dom.ts';
import type { Palette } from '../theme.ts';
import { textOn } from '../theme.ts';
import { CandleBatch, type BatchInk, type CandleKind } from '../candle-paint.ts';
import { candleMinPx, candleShape, stickMinPx } from '../candle-shape.ts';
import { compactBar } from '../device.ts';
import { onceAwakeFor } from '../press.ts';
import { merged } from '../touch.ts';
import { deviceLength, pixelRatio, screenRatio, sharpens, unsharpen, type Sharpened } from '../pixel-ratio.ts';
import { paintWatermark } from '../watermark.ts';
import { TAG_H, paintKeyTags, placeKeyTags, type KeyTag } from '../keylevels/paint.ts';
import { distToSegment, type Projection } from '../draw/geometry.ts';
import { downLength, paintDown, textRunsDown } from '../vertical-text.ts';
import { macMenuClick, macPointer, travelled } from '../heatmap/cell-menu.ts';
import { DAY, GRAIN_MS, barAt, barsOf, dayAt, emptyDays, type Bars, type Days, type Grain } from './candles.ts';
import { LOSS, MacroView, PROFIT, Stretch, awayTicks, between, dragZoom, nearly, priceTicks, priceZoom, roomFor, steadyPrice, turnPrices, withRoom, zoomPress, type AxisSays, type Fit, type Prices, type Scale, type ZoomPress } from './scale.ts';
import { wheelAxes, wheelFactor } from '../panes/heat-zoom.ts';
import { pulledTo } from './pull.ts';
import type { CostMap, Holders } from './data.ts';
import { HALVINGS } from './fold.ts';
import { knownDay } from './math.ts';
import type { Turn } from './turns.ts';
import type { OnDay } from './here.ts';
import { paintLevel, restAt, type Level } from './ahead-paint.ts';
import { countsOf, isBeyond, rareSide, rarerSide, streakOn, type Streak } from './streaks.ts';
import type { Asked } from './streak-card.ts';
import { paintCrossed } from './followed-paint.ts';
import { awayText, axisPrice, barWords, barePrice, changeText, coinsText, dateTicks, dayWords, macroPrice, mostOf, multipleText, placeDates, shareText } from './dates.ts';

/**
 * The Macro chart: every day of a coin on one canvas, whole or a month at a time, on a scale where equal steps are equal growth. What it draws is
 * handed to it (the days, the lines over the price, the strips under it, the coins' cost behind it); it owns the window, the pointer and the
 * gestures. Two canvases: the chart itself, drawn when the window or the data change, and over it what follows the pointer, so moving the mouse
 * draws no candle again.
 */
export interface ChartLine {
  readonly id: string; readonly name: string; readonly color: string; readonly width: number; readonly dashed: boolean;
  /** What it is called where it stands alone, for one whose name only says which of an indicator's lines it is. */
  readonly whole?: string;
  /** Dollars by day (already at its multiple), NaN where it has none; that multiple, and the one it has by itself. */
  readonly data: Float64Array; readonly by: number; readonly home: number;
  /** What a line that was pulled away leaves in its own place (pull.ts): dotted, and with no tag on the axis. Its id is that line's and GHOST. */
  readonly ghost?: boolean;
  /** The day it was published (its place in the days): before it the line is hindsight and is drawn fainter. */
  readonly since: number;
  /** Bands over the line, between each of these multiples of it and the next, numbered from the lowest. */
  readonly bands?: readonly number[];
  /** A line of one of the person's scripts: drawn with that script's other plots (`ChartScripts`), and it stays where the script has it. */
  readonly own?: true;
}
/**
 * A mark of the chart's own that the pointer is on: the ring where a line's rule was published (`born`), a stretch along a strip's top or foot, of days its reading was among
 * the highest or the lowest twentieth until then, a great turn named in the price (`turn`), or a halving's word (`halving`, at `t`).
 */
export interface ChartMark {
  readonly kind: 'born' | 'high' | 'low' | 'turn' | 'halving'; readonly turn?: Turn; readonly t?: number; readonly id: string; readonly name: string; readonly color: string; readonly day: number; readonly x: number; readonly y: number;
  /** What it read on that day, in words; the share of the days before it was higher than; and whether its rule was not published yet. */
  readonly said: string; readonly place: number; readonly early: boolean;
}
/** What is added to a line's id for what it left in its own place. */
export const GHOST = '~';
export interface ChartStrip {
  readonly id: string; readonly name: string; readonly color: string; readonly data: Float64Array; readonly log: boolean;
  /** Where each day's reading stood among all before it (math.ts `standing`). */
  readonly place: Float64Array;
  /** Values worth a line across it. */
  readonly marks: readonly number[]; readonly since: number; readonly say: (v: number) => string;
  /** What draws it instead of the chart, where it is no plain line on a scale of its own. */
  readonly art?: StripArt;
  /** A script's plots, drawn on this strip's scale in place of its one line, and how far they reach between two moments; and what is said instead of a reading while it has none. */
  readonly plots?: StripPlots; readonly note?: string;
}
export interface StripPlots { range(t0: number, t1: number): [number, number] | null; paint(ctx: CanvasRenderingContext2D, r: StripRoom, y: (v: number) => number): void }
/** The person's own scripts on the chart (scripts.ts): what they draw over the price, the colour one gives the candle that ends with a day ('': none), and what is told of the mark under the pointer. `factor`: what a day's dollars are drawn at while the chart is measured against a line. */
export interface ScriptRoom { readonly chart: MacroChart; readonly view: MacroView; readonly days: Days; readonly p: Palette; readonly w: number; readonly h: number; readonly factor: ((day: number) => number) | null }
export interface ChartScripts { over(ctx: CanvasRenderingContext2D, r: ScriptRoom): void; candle(day: number): string; follow(q: Pointer | null): boolean }
/** Where a strip stands: its plot from the left edge to `plotW`, the free column beside it (under the coins' column) to `axisX`, and its axis to `w`. */
export interface StripRoom { readonly chart: MacroChart; readonly top: number; readonly h: number; readonly plotW: number; readonly axisX: number; readonly w: number; readonly view: MacroView; readonly days: Days; readonly p: Palette; readonly narrow: boolean }
/** A strip that draws itself, on the chart's grid and panel: how tall it stands, its picture, and what follows the pointer over it. */
export interface StripArt { height(chart: number, narrow: boolean): number; paint(ctx: CanvasRenderingContext2D, r: StripRoom): void; follow(ctx: CanvasRenderingContext2D, r: StripRoom, q: Pointer | null): void; /** The line across it at the pointer's height, where it has one scale there. */ level?(r: StripRoom, q: Pointer): Level | null; /** How high a reading stands on that scale. */ high?(r: StripRoom, v: number): number | null; /** That scale by itself, for what a hand draws in the strip, and how far down from the strip's top it goes (all the way where that is left out); null while it has none. */ scale?(r: StripRoom): (Pick<StripScale, 'y' | 'v'> & { readonly h?: number }) | null; /** The same without a hand on it, for a picture of the chart in the Design Studio; left out, the picture has no such strip. */ readonly still?: StripArt }
/** A strip's scale, both ways and past both its ends: px from the strip's top edge. `log`: equal steps are equal growth. And the readings it is of, by day. */
export interface StripScale { readonly y: (v: number) => number; readonly v: (y: number) => number; readonly log: boolean; readonly data: Float64Array; readonly marks: readonly number[]; readonly say: (v: number) => string }
/** A strip as a place to draw in: where it stands, and its days and readings where the plot has days and prices (px from the strip's own corner). */
export interface Pane { readonly id: string; readonly name: string; readonly top: number; readonly h: number; readonly pr: Projection; readonly scale: StripScale }
/** The room of a guest on the chart: the plot (`w` by `h`), and where the price axis begins. */
export interface GuestRoom { readonly w: number; readonly h: number; readonly axisX: number; readonly axisW: number; readonly view: MacroView; readonly days: Days; readonly p: Palette; readonly narrow: boolean }
/** A part of the chart that can be taken by itself: where it stands (px from the chart's corner), and a panel's name. */
export interface ChartPart { readonly is: 'price' | 'cost' | 'strip' | 'all'; readonly name: string; readonly x: number; readonly y: number; readonly w: number; readonly h: number }
/** Something with a place of its own on the chart that a hand can take: the pointer goes down, along and up again. `grab`: whether it went down on it. */
export interface ChartHands { grab(x: number, y: number, touch: boolean): boolean; pull(x: number, y: number): void; drop(): void; click(x: number, y: number, touch: boolean): boolean; cursor(x: number, y: number): string; /** How to put back what is kept there now: a finger taken to rest (`pull`) may turn out to have tapped. */ keeps?(): () => void }
/** The bells (bells-view.ts): what hangs at the strips' right ends, in whatever measure the chart is drawn, and is laid from the strips up to the price, under every word that follows the pointer. */
export interface ChartBells extends ChartHands { /** How much of the plot's right end they take (px), and how much the whole history leaves them after the last mark of its own. */ readonly room: number; readonly column: number; /** Where the pointer is, told before anything that follows it is drawn; whether it is on a bell, its line or a day it rang on. */ heed(q: Pointer | null): boolean; threads(ctx: CanvasRenderingContext2D, r: GuestRoom): void }
/**
 * What else has a place on the chart and draws there itself: behind the candles and, with the pointer, over it all. It has the empty room right of
 * today to itself, where nothing of the chart's own answers the pointer, unless a drawing tool is in hand (it hears of no pointer then).
 * A finger that goes down there in a strip is its own as well, where it answers one, and stays in that strip.
 */
export interface ChartGuest extends ChartHands {
  /** The days of room it wants after today, and the pixels it stands on beside the price axis. */
  readonly ahead: number; readonly edge: number;
  /** Days it needs after today at every zoom, and the pixels that stay free after them; and the lowest and highest price it draws between two moments, for the scale to hold them too (`free`: the highest that stands beside the legend, not under it, and needs no room for it). */
  readonly least?: number; readonly spare?: number; reach?(t0: number, t1: number): { readonly lo: number; readonly hi: number; readonly free?: number } | null;
  /** How many days after today the last mark of its own lies that the whole history is shown with. Shorter stretches make no room for it. */
  readonly far?: number;
  /** Where the pointer rests, on something of its own (px from the left): the upright and its date stand there. */
  readonly rest?: number | null;
  /** While a hand leads a place of its own about: the start of the last day it can be led to. At the plot's right end the chart goes along until that day is in sight. */
  readonly last?: number | null;
  /** A price that is to stay in sight for now, wherever the scale stands: it widens as far as that takes, and comes back after it. `clear`: how far below the plot's top it is to stand (px), where words of it would lie under the legend. */
  holds?(): number | null; readonly clear?: number;
  /** A price of its own with a tag on the axis; and what it adds to the date under the pointer. */
  readonly start?: number | null; readonly note?: string;
  /** Where the pointer is, told before anything that follows it is drawn, the strips included, and whether it moves the chart just now, when nothing is told of what it carries along; and whether what it is on is the guest's own, so that nothing is told of what lies under that. */
  heed?(q: Pointer | null, moving: boolean): void; owns?(): boolean; /** A finger touched something else than the chart. */ untap?(): void;
  behind(ctx: CanvasRenderingContext2D, r: GuestRoom): void;
  over(ctx: CanvasRenderingContext2D, r: GuestRoom): void;
  /** `before`: the place a finger had been held on, or had tapped, and was told of until now. A finger's right of today in a strip that it answers is taken as well, and one that went down there stays there. */
  click(x: number, y: number, touch: boolean, before?: { readonly x: number; readonly y: number } | null, more?: boolean): boolean;
}
/** A day coins that had lain for years moved: how many, and the years they had lain at the least. */
export interface Bubble { readonly day: number; readonly coins: number }
/** A visit of the price to a band: the days it stood there. */
export interface Span { readonly from: number; readonly to: number }
/** Lines from where a day's coins had lain to that day. */
export interface Arcs { readonly day: number; readonly from: readonly { day: number; coins: number }[] }

export interface ChartHost {
  palette(): Palette;
  /** The candles as the page draws them: filled, hollow or bars, in the theme's colours or the person's own. */
  candles(): { kind: CandleKind; ink(up: boolean, script?: string): BatchInk };
  title(): string;
  /** The drawings on the chart, or in the strip `pane` (their levels' tags for the axis), and what belongs to editing them over it all. */
  paintDrawings(ctx: CanvasRenderingContext2D, pr: Projection, pane?: string): KeyTag[];
  paintEditing(ctx: CanvasRenderingContext2D, pr: Projection): void;
}
/** The drawing tools, as the chart hands them the pointer over the plot and the strips (px from the chart's corner): each says whether the event was theirs. */
export interface ChartTools {
  down(x: number, y: number, touch: boolean): boolean; move(x: number, y: number, alt: boolean, touch: boolean): boolean; up(): boolean;
  click(x: number, y: number, alt: boolean, touch: boolean): boolean; cancel(): void; leave(): void; cursor(): string;
  /** Whether a finger held down aims just now, with the glass beside it. */ aim?(on: boolean): void;
}
/** Where the pointer is: over the plot, a strip, the ladder, the price axis or the dates; null when it is off the chart. */
export interface Pointer { readonly x: number; readonly y: number; readonly region: Region; readonly touch: boolean; readonly alt: boolean; /** With Ctrl, ⌘ or Shift held: one more beside what was chosen before. */ readonly more?: boolean; /** The mouse has gone from here onto one of the legend's keys: the day stays pointed at, and nothing is asked of the place. */ readonly aside?: boolean }
export type Region = 'plot' | 'strip' | 'ladder' | 'axis' | 'foot';

export const AXIS_W = 66, SLIM_W = 34, FOOT_H = 22, LADDER_W = 150;
/** A chart narrower than this (px) is a phone's: its columns take less. The coins' is a stripe there, as wide as those beside a phone's map (heat-pane.ts `PROFILE_STRIP_W`), its two shares written upright beside it. */
const NARROW = 560, STRIPE_W = 16, STRIPE_WORDS = 17;
const FONT = '11px ui-sans-serif, system-ui, sans-serif', BOLD = '600 11px ui-sans-serif, system-ui, sans-serif', SMALL = '10px ui-sans-serif, system-ui, sans-serif';
/** The shortest and the longest stretch of time on the chart (days). */
const SPAN_LEAST = 24, SPAN_MOST = 40 * 365;
/** The room up to a guest's last mark is made where it takes no more than this share of the days shown; and what stays free after it (px). */
const FAR_MOST = 0.2; export const MARKS_END = 13;
/** How far over a finger's tip its aim stands (px). */
const AIM_UP = 56;
/** How long a mouse rests on a line before its card opens (ms): one that only passes over it opens none. */
const RESTS = 180;
/** How long a finger rests on the chart before it reads, aims or leads a guest's thing (ms), and how far it may stray meanwhile (px). */
const HOLD_MS = 240, SLOP = 8;
const reducedMotion = (): boolean => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
/** How far along a movement is at each frame, 0 to 1. Its time runs from its first frame on and no faster than frames come, so a busy computer slows a movement down and never skips it. */
function journey(ms: number): (now: number) => number { let at = 0, last = NaN; return now => { if (last <= now) at += Math.min(50, now - last); last = now; return clamp(at / ms, 0, 1); }; }
/** Whether a hand can pull a line to another multiple. */
const pulls = (l: ChartLine | null): boolean => !!l && !l.ghost && !l.own;
/** As much of a text as there is room for. */
function shortened(ctx: CanvasRenderingContext2D, text: string, room: number): string { if (ctx.measureText(text).width <= room) return text; let n = Math.max(0, Math.floor(text.length * room / ctx.measureText(text).width)); while (n > 0 && ctx.measureText(`${text.slice(0, n)}…`).width > room) n--; return n ? `${text.slice(0, n)}…` : ''; }
/** How far a journey is that starts and ends gently. */
const gently = (s: number): number => s < 0.5 ? 4 * s ** 3 : 1 - (-2 * s + 2) ** 3 / 2;
/** How fast the chart comes after the wheel (ms), and how little is left of it when it is there (a logarithm). */
const COMES = 45, THERE = 0.004;
const BANDS = ['#4c6ef5', '#228be6', '#15aabf', '#12b886', '#40c057', '#a9c22f', '#fab005', '#fd7e14', '#fa5252'];

/** What a strip is at its least (px): one that draws itself needs room for its words. */
const STRIP_LEAST = 34, ART_LEAST = 78;
/**
 * How tall each strip under the price stands (px). One that draws itself says how tall (`own`), the others share what their number allows,
 * together no more than half of the chart but for a strip's least. One a hand has set (`tall`: its share of the chart) stands as tall as that;
 * those give way where the prices would be left with less than a quarter of the chart.
 */
export function stripHeights(h: number, strips: readonly { id: string; own: number }[], tall: Readonly<Record<string, number>>): number[] {
  const least = strips.map(s => s.own ? Math.min(ART_LEAST, s.own) : STRIP_LEAST), set = strips.map((s, i) => tall[s.id] ? Math.max(least[i]!, Math.round(tall[s.id]! * h)) : 0), given = strips.map((s, i) => set[i] || s.own);
  const others = given.filter(k => !k).length, taken = given.reduce((a, b) => a + b, 0), each = others ? Math.round(clamp(Math.min(h * Math.min(0.5, 0.14 * others), h * 0.5 - taken) / others, STRIP_LEAST, 92)) : 0, out = given.map(k => k || each);
  const over = out.reduce((a, b) => a + b, 0) - (h - FOOT_H - Math.max(110, h * 0.25)), loose = out.reduce((a, k, i) => a + (set[i] ? k - least[i]! : 0), 0);
  return over > 0 && loose > 0 ? out.map((k, i) => set[i] ? Math.round(least[i]! + (k - least[i]!) * Math.max(0, 1 - over / loose)) : k) : out;
}

/** What the price is drawn in instead of candles: the average place of a reading from day `a` to before day `b` (0 to 1, NaN: none), and the colour of a place. */
export interface Dye { over(a: number, b: number): number; ink(place: number): string }

/** What the chart is measured against when it is flattened: the reference's name and its dollars by day. */
export interface Measure { readonly name: string; readonly ref: Float64Array }

export class MacroChart {
  readonly root = el('div', { class: 'mc-chart' });
  readonly base = el('canvas', { class: 'mc-base' });
  readonly over = el('canvas', { class: 'mc-over', tabIndex: 0, ariaLabel: t('The whole price history: drag to move, scroll or drag with the right button to zoom, double-click to show all of it') });
  readonly view = new MacroView({ t0: 0, t1: 1, p0: 1, p1: 2 });
  days: Days = emptyDays();
  decimals = 2;
  lines: readonly ChartLine[] = [];
  strips: readonly ChartStrip[] = [];
  /** How tall the strips a hand has set stand: their share of the chart, by id. */
  tall: Readonly<Record<string, number>> = {};
  cost: CostMap | null = null;
  dye: Dye | null = null;
  /** How strongly the coins' cost is drawn (0 to 1), and how much of that is left while something is being drawn over it. */
  tint = 1; #hush = 1; #hushTo = 1; #hushAt = 0; readonly #hushed = new Map<string, number>();
  holders: 'off' | Holders = 'off';
  ladder = false;
  halvings = true;
  turns: readonly Turn[] = [];
  bubbles: readonly Bubble[] = [];
  arcs: Arcs | null = null;
  guest: ChartGuest | null = null;
  bells: ChartBells | null = null;
  scripts: ChartScripts | null = null;
  band: { lo: number; hi: number; visits: readonly Span[] } | null = null;
  grain: Grain | 'auto' = 'auto';
  measure: Measure | null = null;
  /** How far the chart is turned from dollars (0) to multiples of its measure (1). */
  flat = 0;
  /** What the figures of the price axis say. */
  says: AxisSays = 'price';
  /** The price its figures are counted from where they say how far each is from it: the close of the day shown. Null: they are prices, or multiples of a line. */
  get #now(): number | null { const c = this.days.c[this.days.n - 1]!; return this.says === 'away' && this.flat === 0 && c > 0 ? c : null; }
  /** Whether the prices follow the candles in view; off once a hand has moved them. */
  auto = true;
  /** The course has the chart: it sets the window itself, prices and all, and nothing the visitor drew or left open is on it. */
  led = false;
  /** The price as one line through the days' closes instead of candles. */
  plain = false;
  pointer: Pointer | null = null;
  /** The legend's foot and right edge over the plot (px), which labels and controls keep clear of. */
  legendBottom = 0; legendRight = 0; legendFoot = 0;
  /** How much of the plot's foot Replay's bar stands on (px). */
  footRoom = 0;
  /** Called with the day pointed at, when it changes (the last day when the pointer is off the chart). */
  onPoint: (day: number) => void = () => {};
  /** Called when the days or prices in sight change, or the chart's size: what stands over it is put in place anew. */
  onView: () => void = () => {};
  /** The drawing tools first: each says whether the event was theirs. */
  tools: ChartTools | null = null;
  /** A press that did not move, where no tool took it; `again`: a finger's second tap at the place of the one before, which that was. */
  onClick: (x: number, y: number, region: Region, again: { readonly x: number; readonly y: number } | null) => void = () => {};
  /** A band of prices pulled out on the ladder. */
  onBand: (lo: number, hi: number, done: boolean) => void = () => {};
  /** A line pulled to another multiple, by its tag or in the plot; and one that was, sent back to its own place. */
  onPull: (id: string, by: number, done: boolean) => void = () => {};
  onHome: (id: string) => void = () => {};
  onMenu: (e: MouseEvent, region: Region) => void = () => {};
  /** A strip pulled taller or lower by its top edge (its share of the chart), or that edge pressed (null). */
  onTall: (id: string, share: number | null, done: boolean) => void = () => {};
  /** A price rested on, on the axis or the column beside it; null when the pointer leaves them or takes hold of something. */
  onPrice: (price: number | null, y: number) => void = () => {};
  /** A line over the price rested on, or a stretch beyond the level in a strip: how long the price or the reading had been there by then; null when the pointer leaves it. */
  onAsk: (q: Asked | null) => void = () => {};
  /** The pointer rests on one of its own marks; `onAsk` with null once it has left that too. */
  onMark: (q: ChartMark) => void = () => {};
  /** Days lit up while a price is rested on: what is left there of each day's coins, all of it at a loss or in profit now. */
  glow: { readonly on: readonly OnDay[]; readonly loss: boolean } | null = null;
  /** The price rested on beside the scale: the column of the coins parts there, as if it were the price now. Null: at the close of the day shown. */
  split: number | null = null;
  /** Lines lit up from outside the chart (the legend's row under the pointer), by id, and the one under the pointer itself. */
  lit: readonly string[] = []; #line: string | null = null;
  /**
   * A level that stays drawn across a strip without a pointer on it, with a ring on the day it was crossed (-1: the strip has a mark of its own there) and a dot on
   * each other day it was crossed that way, fainter where no line stands for it (followed-view.ts); `lit`: the day of the one pointed at. And where the dots and the ring are, and the level itself (px).
   */
  held: { readonly id: string; readonly at: number; /** The reading of the day itself, where that is another. */ readonly own?: number; readonly day: number; readonly color: string; readonly others: readonly { readonly day: number; readonly on: boolean }[]; lit: number } | null = null;
  heldAt: readonly { readonly x: number; readonly y: number; readonly day: number }[] = []; heldY = NaN;
  /** What followed the earlier times is on the plot (followed-view.ts): the great turns are not named, whose falls are counted from another day. `days`: it is only the days this time has behind it, the price one strong line among theirs, and the chart's other lines step back. */
  earlier: 'off' | 'on' | 'days' = 'off';
  /** The pointer's rest on what `onAsk` tells of: since when, and whether it has been told; and whether a hand is moving the chart, which asks for nothing. */
  #rest = { since: 0, wait: 0, told: false }; #askedLine: { readonly id: string; readonly streak: Streak; readonly day: number } | null = null; #dragging = false;
  /** The strip whose top edge is under the pointer or held, -1: none. */
  #edge = -1;
  /** What is left of every day's coins, as discs along the price; empty when the layer is off. */
  stay: readonly OnDay[] = [];

  #w = 0; #h = 0;
  #frame = 0; #overFrame = 0;
  #baseDirty = true;
  #pointed = -2;
  #bars: { days: Days; grain: Grain; bars: Bars } | null = null;
  #measured: { days: Days; ref: Float64Array | null; flat: number; out: Days; k: Float64Array | null } | null = null;
  #map: { cost: CostMap; who: Holders; dark: boolean; images: { profit: HTMLCanvasElement; loss: HTMLCanvasElement } } | null = null;
  #tags: KeyTag[] = [];
  #move: { id: number; until: (now: number) => boolean } | null = null;
  #moving = 0;
  #glides = new Map<string, { k: number; left: number; clock: (now: number) => number }>();

  constructor(private host: ChartHost) {
    this.root.append(this.base, this.over);
    this.#listen();
    if (typeof ResizeObserver === 'function') { this.#seen = new ResizeObserver(() => { this.resize(); this.#changedView(); }); this.#seen.observe(this.root); }
    sharpens(this.#sharp);
  }
  #seen: ResizeObserver | null = null; readonly #off = new AbortController();
  readonly #sharp: Sharpened = { resize: () => this.resize(), paint: () => { this.#paint(); this.#paintOver(); } };
  /** Taken off the page for good: no picture draws it any more. */
  done(): void { this.#off.abort(); this.#seen?.disconnect?.(); unsharpen(this.#sharp); cancelAnimationFrame(this.#frame); cancelAnimationFrame(this.#overFrame); this.#move = null; }

  // ---- the room --------------------------------------------------------------------------------------------------------------------

  get width(): number { return this.#w; }
  get height(): number { return this.#h; }
  /** Where each strip begins under the plot, and after the last where they all end. */
  #tops: { strips: readonly ChartStrip[]; tall: Readonly<Record<string, number>>; h: number; w: number; at: number[] } = { strips: [], tall: {}, h: 0, w: 0, at: [0] };
  get #stripsAt(): number[] {
    const { strips, tall } = this, m = this.#tops; if (m.strips === strips && m.tall === tall && m.h === this.#h && m.w === this.#w) return m.at;
    const at = [0]; for (const k of stripHeights(this.#h, strips.map(s => ({ id: s.id, own: s.art?.height(this.#h, this.#w < NARROW) ?? 0 })), tall)) at.push(at[at.length - 1]! + k);
    this.#tops = { strips, tall, h: this.#h, w: this.#w, at }; return at;
  }
  /** How much of each strip's right end its keys cover (legend.ts), px: words that would run under them go below, or stop before. */
  keysWide: readonly number[] = [];
  /** And how far down from a strip's top edge they reach. */
  keysFoot = 0;
  /** Where a strip begins on the chart (px from its top), and how tall it is. */
  stripTop(i: number): number { return this.plotH + (this.#stripsAt[i] ?? 0); }
  stripTall(i: number): number { const at = this.#stripsAt; return (at[i + 1] ?? 0) - (at[i] ?? 0); }
  /** The strip whose top edge is within reach of a point, or -1: a few pixels for a mouse, more for a finger. */
  edgeAt(x: number, y: number, touch = false): number {
    if (x >= this.#w - this.axisW) return -1; const reach = touch ? 13 : 4; let best = -1, off = reach + 0.1;
    for (let i = 0; i < this.strips.length; i++) { const d = Math.abs(y - this.stripTop(i)); if (d < off) { off = d; best = i; } } return best;
  }
  /** The price axis: on a phone as narrow as "100K", its tags reaching over the plot's end where a price is longer; the course's own drawings keep the room they were made for. */
  get axisW(): number { return this.#w < NARROW ? this.led ? 52 : SLIM_W : AXIS_W; }
  /** Whether it is a phone's narrow axis, whose figures begin nearer its edge. */
  get slim(): boolean { return this.axisW === SLIM_W; }
  /** A figure on the axis, in the pen's colour and face: on the narrow one it ends at the chart's edge, and a long one reaches over the free column beside the axis before it is squeezed. */
  #axisFigure(ctx: CanvasRenderingContext2D, text: string, y: number): void {
    if (!this.slim) { ctx.fillText(text, this.#w - this.axisW + 6, y, this.axisW - 8); return; }
    ctx.save(); ctx.textAlign = 'right'; ctx.fillText(text, this.#w - 3, y, SLIM_W - 5 + (y >= this.plotH ? this.ladderW : 0)); ctx.restore();
  }
  /** A price's tag on the axis: as wide as the axis, or on the narrow one as its own words. */
  #axisTag(ctx: CanvasRenderingContext2D, text: string, y: number, half: number, fill: string, ink: string): void {
    ctx.font = BOLD; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; const wide = this.slim ? Math.max(SLIM_W, Math.ceil(ctx.measureText(text).width) + 8) : this.axisW, x = this.#w - wide;
    ctx.fillStyle = fill; ctx.fillRect(x + 1, y - half, wide - 1, half * 2); ctx.fillStyle = ink; ctx.fillText(text, x + (this.slim ? 5 : 6), y + 0.5, wide - (this.slim ? 6 : 8));
  }
  /** The coins' column: bars, or on a phone a stripe, which leaves a guest's own edge beside it free. */
  get ladderW(): number { return !this.ladder || !this.cost || this.flat !== 0 ? 0 : this.#w < NARROW ? STRIPE_W + (this.#guest?.edge ?? 0) : Math.min(LADDER_W, Math.round(this.#w * 0.2)); }
  /** As narrow as a phone's. */
  get narrow(): boolean { return this.#w < NARROW; }
  /** Whether the coins' column is a phone's stripe. */
  get striped(): boolean { return this.narrow && this.ladderW > 0; }
  get plotW(): number { return Math.max(10, this.#w - this.axisW - this.ladderW); }
  get plotH(): number { const at = this.#stripsAt; return Math.max(10, this.#h - FOOT_H - at[at.length - 1]!); }
  regionAt(x: number, y: number, touch = false): Region {
    if (y >= this.#h - FOOT_H) return 'foot';
    // A stripe is narrower than a finger: it answers to one from a little beside it, more on the side of the prices, where nothing else is that small.
    if (touch && y < this.plotH && this.striped && x >= this.plotW - 6 && x < this.#w - this.axisW + (this.slim ? 4 : 10)) return 'ladder';
    if (x >= this.#w - this.axisW) return 'axis';
    if (y >= this.plotH) return 'strip';
    return x >= this.plotW ? 'ladder' : 'plot';
  }
  #stripRoom(i: number, p: Palette): StripRoom { return { chart: this, top: this.stripTop(i), h: this.stripTall(i), plotW: this.plotW, axisX: this.#w - this.axisW, w: this.#w, view: this.view, days: this.days, p, narrow: this.#w < NARROW }; }
  /** Where a strip stands, by its id. */
  roomOf(id: string): StripRoom | null { const i = this.strips.findIndex(s => s.id === id); return i < 0 ? null : this.#stripRoom(i, this.host.palette()); }
  /**
   * What stands on this one canvas, for whoever takes a part of it alone (the screenshot tool): the price; the coins' column with the prices beside it, where it
   * is more than a phone's stripe; every strip; and all of it together with the dates. Without a strip the price has the dates to itself and is all there is.
   */
  parts(): ChartPart[] {
    const w = this.#w, h = this.#h, ph = this.plotH, some = this.strips.length > 0; if (!w || !h) return [];
    return [{ is: 'price', name: '', x: 0, y: 0, w, h: some ? ph : h }, ...(this.ladderW > 0 && !this.striped ? [{ is: 'cost' as const, name: t('Coins’ cost'), x: this.plotW, y: 0, w: w - this.plotW, h: ph }] : []),
      ...this.strips.map((s, i) => ({ is: 'strip' as const, name: s.name, x: 0, y: this.stripTop(i), w, h: this.stripTall(i) })), ...(some ? [{ is: 'all' as const, name: '', x: 0, y: 0, w, h }] : [])];
  }
  /** Where a hand can draw: the plot and the strips under it, on a chart in dollars. */
  #drawable(q: Pointer): boolean { return this.flat === 0 && q.x < this.plotW && (q.region === 'plot' || (q.region === 'strip' && this.paneAt(q.y) !== null)); }
  readonly #panes = new Map<string, { strips: readonly ChartStrip[]; tall: Readonly<Record<string, number>>; key: string; pane: Pane | null }>();
  /** A strip as a place to draw in, by its id; null where it is not on the chart, or has no scale yet. */
  paneOf(id: string): Pane | null {
    const v = this.view, w = this.plotW, key = `${v.t0}|${v.t1}|${w}|${this.#h}|${this.flat}`, held = this.#panes.get(id); if (held && held.strips === this.strips && held.tall === this.tall && held.key === key) return held.pane;
    const i = this.flat === 0 && this.days.n ? this.strips.findIndex(s => s.id === id) : -1, s = this.strips[i], own = s?.art?.scale?.(this.#stripRoom(i, this.host.palette())), scale: StripScale | null = !s ? null : !s.art ? this.#scaleOf(s, this.stripTall(i)) : own ? { y: own.y, v: own.v, log: s.log, data: s.data, marks: s.marks, say: s.say } : null;
    const h = own?.h ?? this.stripTall(i), pane: Pane | null = s && scale ? { id, name: s.name, top: this.stripTop(i), h, scale, pr: { x: q => v.xOf(q, w), y: scale.y, t: x => v.tOf(x, w), p: scale.v, w, h, ...(scale.log ? {} : { plain: true }) } } : null;
    // One that draws itself says when it has a scale, and that can be any moment: only what is there is kept.
    if (pane) this.#panes.set(id, { strips: this.strips, tall: this.tall, key, pane }); return pane;
  }
  /** The strip at a height of the chart, as a place to draw in. */
  paneAt(y: number): Pane | null { const s = y < this.#h - FOOT_H ? this.stripAt(y) : null, at = s && this.paneOf(s.id); return at && y < at.top + at.h ? at : null; }
  #guestRoom(p: Palette): GuestRoom { return { w: this.plotW, h: this.plotH, axisX: this.#w - this.axisW, axisW: this.axisW, view: this.view, days: this.days, p, narrow: this.#w < NARROW }; }
  /** The guest, where there is one and the chart shows dollars (turned to multiples there is no price for it to stand at). */
  get #guest(): ChartGuest | null { return this.flat === 0 && this.days.n ? this.guest : null; }
  get projection(): Projection {
    const v = this.view, w = this.plotW, h = this.plotH;
    return { x: q => v.xOf(q, w), y: p => v.yOf(p, h), t: x => v.tOf(x, w), p: y => v.pOf(y, h), w, h };
  }

  resize(): void {
    const box = this.root.getBoundingClientRect(), r = pixelRatio();
    this.#w = Math.round(box.width); this.#h = Math.round(box.height);
    const w = deviceLength(box.left, box.width, r), h = deviceLength(box.top, box.height, r);
    // A canvas given another size is empty: what is on it is to be drawn again, by whoever draws next (a sharp picture does at once).
    for (const c of [this.base, this.over]) if (c.width !== w || c.height !== h) { c.width = w; c.height = h; this.#baseDirty = true; }
  }

  /** The coins' cost steps back while a tool is in hand, a drawing selected, a price rested on or earlier times drawn, so that what lies over it reads: `left` of it stays. */
  hush(why: 'draw' | 'price' | 'bands' | 'earlier', on: boolean, left = 0.5): void { if (on) this.#hushed.set(why, left); else this.#hushed.delete(why); const to = Math.min(1, ...this.#hushed.values()); if (to === this.#hushTo) return; this.#hushTo = to; this.#hushAt = performance.now(); if (reducedMotion() || document.hidden) this.#hush = to; this.invalidate(); }
  #settle(now: number): void { if (this.#hush === this.#hushTo) return; const left = this.#hushTo - this.#hush, k = Math.min(1, Math.max(0.02, (now - this.#hushAt) / 260)); this.#hush = Math.abs(left) < 0.02 || k >= 1 ? this.#hushTo : this.#hush + left * k; this.invalidate(); }
  /** Draw all of it now, as it is without a pointer over it. */
  still(): void { const q = this.pointer, line = this.#line; this.pointer = null; this.#line = null; this.#paint(); this.#paintOver(); this.pointer = q; this.#line = line; }
  /** Without the handles and helps of a drawing in hand, from now on or until now: a picture shows the drawing, as the live view's do. */
  bare(on: boolean): void { this.#bare = on; this.#paintOver(); }
  #bare = false;
  /** Whether it is drawn for a picture just now, on which nothing is to be pressed. */
  get pictured(): boolean { return this.#bare; }
  invalidate(): void { this.#baseDirty = true; if (!this.#frame && this.#w > 0) this.#frame = requestAnimationFrame(now => this.#tick(now)); }
  invalidateOver(): void { if (!this.#frame && !this.#overFrame) this.#overFrame = requestAnimationFrame(() => { this.#overFrame = 0; this.#paintOver(); }); }
  #tick(now: number): void {
    this.#frame = 0;
    if (this.#move && !this.#move.until(now)) this.#move = null;
    for (const [id, g] of this.#glides) { const s = g.clock(now); g.left = (1 - s) ** 3; if (s >= 1) this.#glides.delete(id); }
    this.#paint(); this.#paintOver();
    // The prices moved under a mouse that rests on their scale: what is told of the one under it moves along.
    if (this.#priced !== null && !this.#dragging && this.pointer && this.view.pOf(this.pointer.y, this.plotH) !== this.#priced) this.#tellPrice(true);
    if (this.#move || this.#glides.size) this.invalidate(); this.#settle(now);
  }

  // ---- the window ------------------------------------------------------------------------------------------------------------------

  /** From the first day held to a little past the last. */
  get whole(): { t0: number; t1: number } {
    const { from, n } = this.days; if (!n) return { t0: 0, t1: DAY };
    const span = n * DAY; return { t0: from - span * 0.012, t1: from + span + this.after(span, 0.05) };
  }
  /** The room left after today where `span` is on the screen: a share of it, and more of it for a guest who has something to say there. */
  after(span: number, share = 0.06): number { const g = this.guest, least = (g?.least ?? 0) * DAY, far = (g?.far ?? 0) * DAY; return Math.max(span * share, Math.min(g?.ahead ?? 0, span / DAY * 0.14) * DAY, least && least + (span + least) * (g?.spare ?? 0) / this.plotW, far && far <= span * FAR_MOST ? far + (span + far) * (MARKS_END + (this.narrow ? 0 : this.bells?.column ?? 0)) / this.plotW : 0); }
  /** What stays free at the plot's right end where a guest's days fill the room after today (px): on a phone the words beside the stripe stand there. */
  get endRoom(): number { return this.striped ? STRIPE_WORDS + 3 : 12; }
  /** The same for a place a hand leads about there: it keeps clear of the bells as well. */
  get leadRoom(): number { return Math.max(this.endRoom, this.bells?.room ?? 0); }
  /** Show a stretch of time, moving there over `ms` (the span by equal shares, so a year and sixteen are the same journey apart). */
  go(t0: number, t1: number, ms = 420): void { if (!(t1 > t0)) return;
    this.#follow(ms); this.#beyond = null;
    const v = this.view, a0 = v.t0, a1 = v.t1, spanA = Math.max(DAY, a1 - a0), spanB = Math.max(DAY, t1 - t0);
    if (ms <= 0 || reducedMotion() || !(a1 > a0) || document.hidden) { v.t0 = t0; v.t1 = t1; this.#move = null; this.#changedView(); return; }
    const clock = journey(ms), id = ++this.#moving;
    // The place that stands still on the screen while the span changes, so the journey is one zoom and not a slide and a zoom.
    const grow = Math.abs(spanB - spanA) > spanA * 1e-3, still = grow ? (a0 * spanB - t0 * spanA) / (spanB - spanA) : 0;
    this.#move = { id, until: now => {
      const s = clock(now), e = gently(s);
      if (grow) { const span = spanA * (spanB / spanA) ** e, f = (still - a0) / spanA; v.t0 = still - f * span; v.t1 = v.t0 + span; }
      else { v.t0 = a0 + (t0 - a0) * e; v.t1 = a1 + (t1 - a1) * e; }
      if (s >= 1) { v.t0 = t0; v.t1 = t1; }
      // A pointer that rests while the chart moves away under it is no longer on the line it was on.
      const q = this.pointer; if (this.#line && q && !this.#dragging && this.lineUnder(q.x, q.y)?.id !== this.#line) this.#line = null;
      this.onView();
      return s < 1;
    } };
    this.invalidate();
  }
  /** The newest day stays in view, with days before it, as far back as there are any: the chart moves along no further than it has to. Whether it did. */
  keepEnd(): boolean {
    const v = this.view, span = v.t1 - v.t0, end = this.days.from + this.days.n * DAY, last = end + this.after(span) - span; if (!this.days.n) return false;
    const to = v.t0 < last ? last : Math.min(v.t0, Math.max(end - span * 0.4, this.days.from - span * 0.012)); if (Math.abs(to - v.t0) < 1) return false; this.#move = null; v.t0 = to; v.t1 = to + span; this.#changedView(); return true;
  }
  /** Whether the window is on its way somewhere. */
  get moving(): boolean { return this.#move !== null; }
  /**
   * The legend, whose keys lie over the plot. Its figures are those of the day pointed at, and they decide where its keys stand; so while the mouse is on one of
   * them the day stays as it was, or the keys would go from under it.
   */
  set legend(root: HTMLElement) { this.#legend = root; root.addEventListener('pointerleave', e => { if (this.pointer?.aside && e.relatedTarget !== this.over) this.#gone(); }); }
  #legend: HTMLElement | null = null;
  /** The mouse has left. */
  #gone(): void { this.pointer = null; this.#line = null; this.#edge = -1; this.tools?.leave(); this.#tellPrice(false); this.invalidateOver(); }
  /** A finger's touch leaves its day pointed at: this lets go of it. */
  letGo(): void { this.#unask(); if (this.pointer) { this.#tellPrice(false); this.pointer = null; this.invalidateOver(); } }
  /** The view is left: whatever a hand holds here is let go of, and nothing it waited for comes any more. */
  leave(): void { this.#lose(); this.letGo(); }
  #lose: () => void = () => { /* once it listens */ };
  /** The prices follow the candles again. */
  follow(): void { this.#stop(); this.#follow(260); this.#changedView(); }
  fit(ms = 420): void { const w = this.whole; this.go(w.t0, w.t1, ms); }
  /** The last `years` up to now. */
  last(years: number, ms = 420): void { const end = this.days.from + this.days.n * DAY, span = years * 365.25 * DAY; this.go(end - span, end + this.after(span), ms); }
  zoom(factor: number, x = this.plotW / 2): void { this.#stop(); this.view.zoomTime(this.#allowed(factor), x, this.plotW); this.#hold(); this.#changedView(); }
  /** Turn the chart from dollars to multiples of a line and back. */
  turnTo(measure: Measure | null, ms = 700): void {
    const to = measure ? 1 : 0, from = this.flat; if (measure) this.measure = measure;
    this.auto = true;
    if (reducedMotion() || ms <= 0) { this.flat = to; if (!measure) this.measure = null; this.#changedView(); return; }
    const clock = journey(ms), id = ++this.#moving;
    this.#move = { id, until: now => {
      const s = clock(now), e = 1 - (1 - s) ** 3; this.flat = from + (to - from) * e;
      if (s >= 1) { this.flat = to; if (!to) this.measure = null; this.onView(); }
      return s < 1;
    } };
    this.invalidate();
  }
  #stop(): void { this.#move = this.#turn = null; if (this.flat !== 0 && this.flat !== 1) { this.flat = Math.round(this.flat); if (!this.flat) this.measure = null; } }
  /** What the wheel was turned by and the chart has yet to do (a logarithm, over 0: out): on which axes, and about what place. */
  #turn: { left: number; readonly axes: string; x: number; y: number; still: number } | null = null;
  /**
   * The wheel, as on the live map: over the plot it zooms time and prices together, by the same factor, about the place pointed at; over the price scale the
   * prices alone, elsewhere (and with Shift) time alone. The chart comes after it over a few frames, and what it is turned by meanwhile adds up.
   */
  #wheel(by: number, axes: readonly ('time' | 'price')[], x: number, y: number, region: Region): void {
    const key = axes.join(), had = this.#turn?.axes === key ? this.#turn.left : 0; if (!this.#turn || this.#turn.axes !== key) this.#stop(); if (axes.includes('price')) this.#take();
    const turn = this.#turn = { left: had + by, axes: key, x: clamp(x, 0, this.plotW), y: clamp(y, 0, this.plotH), still: axes.length > 1 ? this.#still(x, y, region) : 0 };
    // Back out at the window the candles ask for: they lead it again.
    const out = turn.left > 0, there = (): void => { this.#turn = null; const fit = out && axes.length > 1 ? this.#fitOf(this.bars()) : null; if (fit && nearly(this.view, fit)) this.#follow(180); };
    if (reducedMotion() || document.hidden) { this.#turned(turn.left, turn); there(); this.#move = null; this.#changedView(); return; }
    let last = performance.now(); const id = ++this.#moving;
    this.#move = { id, until: now => {
      const dt = clamp(now - last, 1, 40), done = Math.abs(turn.left) < THERE, part = done ? turn.left : turn.left * (1 - Math.exp(-dt / COMES)); last = now; turn.left -= part;
      this.#turned(part, turn); if (done) there(); this.onView(); return !done;
    } };
    this.invalidate();
  }
  /** What the window showed beyond the whole history before it was turned in; null once it was sent somewhere. */
  #beyond: { readonly t0: number; readonly t1: number } | null = null;
  /** A part of it done. */
  #turned(part: number, { axes, x, y, still }: { readonly axes: string; readonly x: number; readonly y: number; readonly still: number }): void {
    const v = this.view, by = Math.exp(part); if (axes === 'price') { this.#zoomPrices(by, y); return; }
    const both = axes !== 'time', was = both ? this.#fitOf(this.bars()) : null, { whole } = this, span = v.t1 - v.t0, a = Math.min(v.t0, whole.t0, this.#beyond?.t0 ?? Infinity), b = Math.max(v.t1, whole.t1, this.#beyond?.t1 ?? -Infinity); if (both && part < 0 && (a < whole.t0 || b > whole.t1)) this.#beyond = { t0: a, t1: b }; v.zoomTime(this.#allowed(by), x, this.plotW); this.#hold();
    // Out over the plot it ends at the whole history, wherever the pointer is, or at what the window showed beyond it before: more would only press the candles together. More room is had by the days alone.
    if (both && part > 0) { const over = v.t1 - v.t0 - (b - a); if (over >= 0) { v.t0 = a; v.t1 = b; } else { const by = Math.max(0, a - v.t0) - Math.max(0, v.t1 - b); v.t0 += by; v.t1 += by; } }
    if (both) turnPrices(v, { by: (v.t1 - v.t0) / span, turned: by, still, height: this.plotH, was, fit: this.#fitOf(this.bars()), top: this.#top });
  }
  /** The prices follow the candles again: from where a hand had put them they go there over `ms`, as the days do. */
  #follow(ms: number): void { this.#from = !this.auto && ms > 0 && !reducedMotion() && !document.hidden ? { prices: this.prices, clock: journey(ms) } : null; this.auto = true; }
  #from: { readonly prices: Prices; readonly clock: (now: number) => number } | null = null;
  /** The highest price there has been. */
  get #top(): number { let top = 0; for (const p of this.days.h) if (p > top) top = p; return top; }
  #zoomPrices(factor: number, y: number): void { this.#take(); this.view.zoomPrice(priceZoom(this.view, factor, this.#top), y, this.plotH); }
  /** The price a zoom pressed at a place of the plot holds still: the one there where a line is drawn, else near the candle of its day (scale.ts). */
  #still(x: number, y: number, region: Region): number {
    const b = this.bars(), i = region !== 'plot' || !b.n || this.lineUnder(x, y) ? -1 : Math.max(0, barAt(b, Math.min(this.view.tOf(x, this.plotW), b.end[b.n - 1]! - 1))); return steadyPrice(this.view, y, this.plotH, i < 0 ? null : { h: b.h[i]!, l: b.l[i]! });
  }
  #allowed(factor: number): number { const days = (this.view.t1 - this.view.t0) / DAY; return clamp(days * factor, SPAN_LEAST, SPAN_MOST) / days; }
  /** Never so far that no day is left in view: a fifth of the plot at the least keeps some. */
  #hold(): void {
    const v = this.view, span = v.t1 - v.t0, first = this.days.from, last = first + this.days.n * DAY; if (!this.days.n) return;
    const by = v.t0 > last - span * 0.12 ? last - span * 0.12 - v.t0 : v.t1 < first + span * 0.12 ? first + span * 0.12 - v.t1 : 0;
    v.t0 += by; v.t1 += by;
  }
  #changedView(): void { this.onView(); this.invalidate(); }

  // ---- what there is ---------------------------------------------------------------------------------------------------------------

  /** The factor each day's dollars are drawn at: 1, or how the measure stood then against now (as far as the chart is turned). */
  factor(day: number): number { const k = this.#measuredDays().k; return k ? k[clamp(day, 0, k.length - 1)]! : 1; }
  #measuredDays(): { out: Days; k: Float64Array | null } {
    const m = this.#measured, ref = this.flat > 0 ? this.measure?.ref ?? null : null;
    if (m && m.days === this.days && m.ref === ref && m.flat === this.flat) return m;
    const d = this.days; let out = d, k: Float64Array | null = null;
    if (ref && d.n) {
      let last = NaN; for (let i = Math.min(d.n, ref.length) - 1; i >= 0 && !(last > 0); i--) last = ref[i]!;
      k = Float64Array.from({ length: d.n }, (_, i) => (last / ref[i]!) ** this.flat);
      const by = (a: Float64Array): Float64Array => a.map((v, i) => v * k![i]!); let first = 0;
      while (first < d.n && !Number.isFinite(k[first]!)) first++;
      const cut = (a: Float64Array): Float64Array => by(a).subarray(first);
      out = { from: d.from + first * DAY, n: d.n - first, o: cut(d.o), h: cut(d.h), l: cut(d.l), c: cut(d.c), v: d.v.subarray(first) };
    }
    this.#measured = { days: d, ref, flat: this.flat, out, k };
    return this.#measured;
  }
  /** What a multiple of 1 is in the chart's dollars: the measure as it stands now. */
  get unit(): number { const r = this.measure?.ref; if (!r) return 1; for (let i = r.length - 1; i >= 0; i--) if (r[i]! > 0) return r[i]!; return 1; }

  /** The length the candles are drawn at: the shortest with room for a candle, or the one held (longer where that has no room at all). */
  get drawnGrain(): Grain {
    const least = candleMinPx(screenRatio()), room = (g: Grain): number => this.plotW * GRAIN_MS[g] / (this.view.t1 - this.view.t0);
    const fits: Grain = room('day') >= Math.max(least, 4) ? 'day' : room('week') >= Math.max(least, 4) ? 'week' : 'month';
    if (this.grain === 'auto') return fits;
    return this.grain === 'day' && room('day') < 1 ? (room('week') < 1 ? 'month' : 'week') : this.grain === 'week' && room('week') < 1 ? 'month' : this.grain;
  }
  bars(grain = this.drawnGrain): Bars {
    const days = this.#measuredDays().out, held = this.#bars;
    if (held && held.days === days && held.grain === grain) return held.bars;
    const bars = barsOf(days, grain); this.#bars = { days, grain, bars }; return bars;
  }
  /** The close of a day as the chart draws it (in its measure, where it has one). */
  closeOn(day: number): number { return this.#measuredDays().out.c[day] ?? NaN; }
  /** The candle under `x`, where one is. */
  barUnder(x: number): { bars: Bars; i: number; x: number } | null {
    const bars = this.bars(), i = barAt(bars, this.view.tOf(x, this.plotW));
    return i < 0 ? null : { bars, i, x: this.view.xOf((bars.t[i]! + bars.end[i]!) / 2, this.plotW) };
  }
  /** The day the pointer is on, or the last one. */
  get day(): number { const q = this.pointer; return q && q.region !== 'axis' && q.region !== 'ladder' ? clamp(dayAt(this.days, this.view.tOf(q.x, this.plotW)), 0, this.days.n - 1) : this.days.n - 1; }

  // ---- the chart -------------------------------------------------------------------------------------------------------------------

  #paint(): void {
    if (!this.#baseDirty || !this.#w) return;
    this.#baseDirty = false;
    const ctx = this.base.getContext('2d')!, r = this.base.width / Math.max(1, this.root.getBoundingClientRect().width), p = this.host.palette(), w = this.#w, h = this.#h, pw = this.plotW, ph = this.plotH;
    ctx.setTransform(r, 0, 0, r, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = p.bg; ctx.fillRect(0, 0, w, h);
    if (!this.days.n) { ctx.fillStyle = p.muted; ctx.font = FONT; ctx.textAlign = 'center'; ctx.fillText(t('Loading the whole history…'), pw / 2, ph / 2); return; }
    const bars = this.bars(); this.#setPrices(bars);
    const v = this.view, ticks = dateTicks(v.t0, v.t1, pw), now = this.#now, prices = (now === null ? priceTicks(v.p0, v.p1, ph, v.scale) : awayTicks(v.p0, v.p1, now, ph, v.scale)).filter(q => q <= mostOf() * 1.0001);
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip();
    if (this.holders !== 'off' && this.cost) this.#paintHolders(ctx, p, pw, ph);
    if (!this.led) this.#paintBand(ctx, p, pw, ph);
    // The grid under everything, a year's line a little stronger than a month's.
    ctx.lineWidth = 1; ctx.strokeStyle = p.line;
    for (const k of ticks) { ctx.globalAlpha = k.strong ? 0.9 : 0.5; const x = Math.round(v.xOf(k.t, pw)) + 0.5; line(ctx, x, 0, x, ph); }
    ctx.globalAlpha = 0.6; for (const q of prices) { const y = Math.round(v.yOf(q, ph)) + 0.5; line(ctx, 0, y, pw, y); }
    ctx.globalAlpha = 1;
    paintWatermark(ctx, p, pw, ph, this.host.title());
    this.#halved = []; if (this.halvings) this.#paintHalvings(ctx, p, pw, ph);
    for (const l of this.lines) if (l.bands) this.#paintBands(ctx, l, l.bands, p, pw, ph);
    this.#guest?.behind(ctx, this.#guestRoom(p));
    if (!this.led) this.#paintArcs(ctx, p, pw, ph); if (this.stay.length) { const last = this.days.c[this.days.n - 1]!; for (const loss of [true, false]) this.#paintDiscs(ctx, this.stay.filter(q => this.days.c[q.day]! > last === loss), loss, p, pw, ph, 1); }
    if (this.plain || this.earlier === 'days') this.#paintCloses(ctx, p, pw, ph); else this.#paintCandles(ctx, bars, p, pw, ph);
    for (const l of this.lines) if (l.ghost && this.flat === 0) this.#paintLine(ctx, l, pw, ph, v, 0, p);
    const scripts = this.earlier === 'days' || this.led ? null : this.scripts;
    for (const l of this.lines) if (!l.ghost && !(l.own && scripts)) this.#paintLine(ctx, l, pw, ph, v, 0, p);
    if (scripts) { ctx.save(); scripts.over(ctx, { chart: this, view: v, days: this.days, p, w: pw, h: ph, factor: this.flat > 0 ? day => this.factor(day) : null }); ctx.restore(); }
    this.#paintMultiples(ctx, p, pw, ph);
    this.#paintBubbles(ctx, p, pw, ph);
    this.#paintTurns(ctx, p, pw, ph);
    const drawn = this.flat === 0 && !this.led ? this.host.paintDrawings(ctx, { ...this.projection, taken: this.#named }) : [];
    ctx.restore();
    this.#paintAxis(ctx, p, prices, drawn);
    this.strips.forEach((s, i) => { this.#paintStrip(ctx, s, i, p, ticks); this.#paintDrawn(ctx, s, p); });
    // The dates at the foot, along the whole plot.
    ctx.fillStyle = p.panel; ctx.fillRect(0, h - FOOT_H, w, FOOT_H); ctx.strokeStyle = p.line; line(ctx, 0, h - FOOT_H + 0.5, w, h - FOOT_H + 0.5);
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const k of placeDates(ticks, t => v.xOf(t, pw), (text, strong) => { ctx.font = strong ? BOLD : FONT; return ctx.measureText(text).width; }, pw)) { ctx.font = k.strong ? BOLD : FONT; ctx.fillStyle = k.strong ? p.text : p.muted; ctx.fillText(k.text, k.x, h - FOOT_H / 2 + 0.5); }
    ctx.textAlign = 'left';
  }

  /** Where the prices stand by themselves, as the candles or a hand have set them: without what they are widened by for a price pointed at in a strip. */
  get prices(): Prices { return this.#stretch.rest ?? { p0: this.view.p0, p1: this.view.p1 }; }
  set prices(to: Prices) { this.#stretch.end(); this.view.p0 = to.p0; this.view.p1 = to.p1; }
  readonly #stretch = new Stretch(); #asked: number | null = null; #let: number | null = null;
  /** A hand moves the prices: they are its own from where they stand, and what is kept beyond them does not pull them back. */
  #take(): void { this.auto = false; this.#from = null; this.#stretch.end(); this.#let = this.#guest?.holds?.() ?? null; }
  /** The window of prices for this frame. */
  #setPrices(bars: Bars): void {
    if (this.led) { this.#stretch.end(); return; } const v = this.view; ({ p0: v.p0, p1: v.p1 } = this.prices); if (this.auto) this.#fitPrices(bars); else this.#from = null;
    const asked = this.#guest?.holds?.() ?? null; if (this.auto || asked !== this.#let) this.#let = null; if (asked === null && !this.#stretch.rest) return;
    const to = this.#stretch.to({ p0: v.p0, p1: v.p1 }, this.#let === null ? asked : null, v.scale, this.plotH, performance.now(), reducedMotion() || document.hidden, this.#guest?.clear); v.p0 = to.p0; v.p1 = to.p1; if (to.moving) this.invalidate();
  }
  /** Another price is asked for, or none any more: the scale answers where it has to. */
  #heard(): void {
    const asked = this.#guest?.holds?.() ?? null; if (asked === this.#asked) return; this.#asked = asked; if (this.#stretch.rest) { this.invalidate(); return; }
    if (asked !== null) { const { up, down } = roomFor(this.prices, asked, this.view.scale, this.plotH, this.#guest?.clear); if (up || down) this.invalidate(); }
  }

  #fitPrices(bars: Bars): void {
    const v = this.view, to = this.#fitOf(bars), from = this.#from; if (!to) return; const at = from ? gently(from.clock(performance.now())) : 1; if (at >= 1) this.#from = null; else this.invalidate();
    ({ p0: v.p0, p1: v.p1 } = from && at < 1 ? between(from.prices, to, 1 - at, v.scale) : to);
  }
  /** The prices that hold the candles in view, with room for the legend above them and for Replay's bar under the lowest one and its label. */
  #fitOf(bars: Bars): Fit | null {
    const v = this.view; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < bars.n; i++) { if (bars.end[i]! < v.t0) continue; if (bars.t[i]! > v.t1) break; if (bars.l[i]! < lo) lo = bars.l[i]!; if (bars.h[i]! > hi) hi = bars.h[i]!; }
    const more = this.#guest?.reach?.(v.t0, v.t1); if (more) { lo = Math.min(lo, more.lo); hi = Math.max(hi, more.hi); } if (!(hi > 0) || !(lo > 0)) return null;
    const foot = clamp((this.footRoom + 22) / this.plotH, 0.07, 0.3), fit = withRoom(lo, hi, v.scale, clamp((this.legendBottom + (this.legendRight > this.plotW * 0.7 ? 28 : 10)) / this.plotH, 0.07, 0.34), foot), beside = more?.free ? withRoom(lo, Math.max(hi, more.free), v.scale, 0.07, foot) : fit; return { ...(beside.p1 > fit.p1 ? beside : fit), lo, hi };
  }

  /** Every day's close, none left out: a ring on a day has to lie on the line. */
  #paintCloses(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number): void {
    const v = this.view, { from, n, c } = this.days, a = clamp(Math.floor((v.t0 - from) / DAY) - 1, 0, n), b = clamp(Math.ceil((v.t1 - from) / DAY) + 1, 0, n); let up = false;
    ctx.strokeStyle = p.text; ctx.lineWidth = this.plain ? 1.7 : 2.6; ctx.lineJoin = 'round'; ctx.beginPath();
    for (let i = a; i < b; i++) { if (!(c[i]! > 0)) continue; const x = v.xOf(from + (i + 0.5) * DAY, pw), y = v.yOf(c[i]!, ph); if (up) ctx.lineTo(x, y); else { ctx.moveTo(x, y); up = true; } } ctx.stroke();
  }

  #paintCandles(ctx: CanvasRenderingContext2D, bars: Bars, p: Palette, pw: number, ph: number): void {
    const v = this.view, slot = pw * GRAIN_MS[bars.grain] / (v.t1 - v.t0), look = this.host.candles(); if (this.dye) { this.#paintDyed(ctx, this.dye, p, pw, ph); return; }
    let i = 0; while (i < bars.n && bars.end[i]! < v.t0) i++;
    if (slot < stickMinPx(screenRatio())) {
      // No room for a mark a candle: the line through the closes.
      ctx.strokeStyle = p.text; ctx.lineWidth = 1.4; ctx.lineJoin = 'round'; ctx.beginPath(); let up = false;
      for (; i < bars.n && bars.t[i]! <= v.t1; i++) { const x = v.xOf((bars.t[i]! + bars.end[i]!) / 2, pw), y = v.yOf(bars.c[i]!, ph); if (up) ctx.lineTo(x, y); else { ctx.moveTo(x, y); up = true; } }
      ctx.stroke(); return;
    }
    const shape = candleShape(slot, this.base.width / this.#w), kind = shape.body < 3 && look.kind !== 'bars' ? 'filled' : look.kind, batch = new CandleBatch(kind, shape, 0, ph);
    const inks = [look.ink(false), look.ink(true)].map(k => shape.body < 3 ? { ...k, wick: k.body, tint: k.body, border: k.body, rim: 0 } : k) as [BatchInk, BatchInk];
    // A script's own colour goes over the theme's, by the candle's last day (`first`: a chart measured against a line begins with that line).
    const own = new Map<string, BatchInk>(), first = Math.round((this.#measuredDays().out.from - this.days.from) / DAY), inkAt = (i: number, up: 0 | 1): BatchInk => {
      const said = this.scripts?.candle(first + bars.last[i]!) ?? ''; if (!said) return inks[up]; let ink = own.get(up + said); if (!ink) { const k = look.ink(up === 1, said); own.set(up + said, ink = shape.body < 3 ? { ...k, wick: k.body, tint: k.body, border: k.body, rim: 0 } : k); } return ink;
    };
    for (; i < bars.n && bars.t[i]! <= v.t1; i++) batch.add(v.xOf((bars.t[i]! + bars.end[i]!) / 2, pw), v.yOf(bars.h[i]!, ph), v.yOf(bars.l[i]!, ph), v.yOf(bars.o[i]!, ph), v.yOf(bars.c[i]!, ph), inkAt(i, bars.c[i]! >= bars.o[i]! ? 1 : 0));
    batch.paint(ctx, { halo: p.dark ? 'rgba(0,0,0,0.55)' : 'rgba(255,255,255,0.75)', edge: 1, tint: 0 });
  }

  /**
   * The price in the colours of a reading, day by day: what it said, there where the price was. One broad line through the closes, for a candle's own
   * colours say up and down, and in some themes they are the same two. Grey where the reading had no place yet.
   */
  #paintDyed(ctx: CanvasRenderingContext2D, dye: Dye, p: Palette, pw: number, ph: number): void {
    const v = this.view, { from, n, c } = this.days, step = Math.max(1, Math.round((v.t1 - v.t0) / DAY / pw)), a = clamp(Math.floor((v.t0 - from) / DAY) - step, 0, n - 1), b = clamp(Math.ceil((v.t1 - from) / DAY) + step, 0, n - 1), all = new Path2D(), by = new Map<number, Path2D>(); let was = -1, x0 = 0, y0 = 0;
    const put = (i: number): void => {
      const x = v.xOf(from + (i + 0.5) * DAY, pw), y = v.yOf(c[i]! * this.factor(i), ph); if (!Number.isFinite(y)) return;
      if (was >= 0) { const q = dye.over(was + 1, i + 1), k = Number.isFinite(q) ? Math.round(q * 28) : -1; let path = by.get(k); if (!path) by.set(k, path = new Path2D()); for (const one of [path, all]) { one.moveTo(x0, y0); one.lineTo(x, y); } } was = i; x0 = x; y0 = y;
    };
    for (let i = a - a % step; i < b; i += step) if (i >= 0) put(i); put(b);
    ctx.save(); ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = p.bg; ctx.globalAlpha = 0.85; ctx.lineWidth = 7.5; ctx.stroke(all); ctx.globalAlpha = 1; ctx.lineWidth = 4.5; for (const [k, path] of by) { ctx.strokeStyle = k < 0 ? p.line : dye.ink(k / 28); ctx.stroke(path); } ctx.restore();
  }

  /** Bands over a line, cool at the foot and warm at the top as this chart has always had them, each with its number at its newest end; fainter before the day it was published. */
  #paintBands(ctx: CanvasRenderingContext2D, l: ChartLine, at: readonly number[], p: Palette, pw: number, ph: number): void {
    const v = this.view, { from, n } = this.days, step = Math.max(1, Math.floor((v.t1 - v.t0) / DAY / pw * 2)), a = clamp(Math.floor((v.t0 - from) / DAY) - step, 0, n - 1), b = clamp(Math.ceil((v.t1 - from) / DAY) + step, 0, n - 1), on: number[] = [];
    for (let i = a - a % step; i < b; i += step) if (l.data[i]! > 0) on.push(i); if (l.data[b]! > 0) on.push(b); if (on.length < 2) return;
    const x = on.map(i => v.xOf(from + (i + 0.5) * DAY, pw)), born = clamp(v.xOf(from + (l.since + 0.5) * DAY, pw), 0, pw), y = at.map(k => on.map(i => v.yOf(l.data[i]! * this.factor(i) * k, ph))), end = Math.min(pw - 12, x[x.length - 1]! + 9); ctx.save();
    for (let k = 0; k + 1 < at.length; k++) {
      const lo = y[k]!, hi = y[k + 1]!, path = new Path2D(); x.forEach((q, i) => { if (i) path.lineTo(q, lo[i]!); else path.moveTo(q, lo[i]!); }); for (let i = x.length - 1; i >= 0; i--) path.lineTo(x[i]!, hi[i]!); path.closePath();
      ctx.fillStyle = BANDS[Math.round(k / Math.max(1, at.length - 2) * (BANDS.length - 1))]!; 
      for (const [x0, x1, alpha] of [[0, born, 0.45], [born, pw, 1]] as const) if (x1 > x0) { ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, ph); ctx.clip(); ctx.globalAlpha = alpha * (p.dark ? 0.3 : 0.26); ctx.fill(path); ctx.restore(); }
      const foot = lo[lo.length - 1]!, top = hi[hi.length - 1]!; if (foot - top >= 11 && end > x[0]!) { ctx.globalAlpha = 0.85; ctx.fillStyle = p.text; ctx.font = SMALL; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(k + 1), end, (foot + top) / 2); }
    }
    ctx.restore();
  }

  /** The line over the price within reach of a point of the plot; with an id, that one alone. */
  lineUnder(x: number, y: number, reach = 5, only?: string): ChartLine | null {
    if (this.flat !== 0 || !this.days.n) return null;
    const v = this.view, pw = this.plotW, ph = this.plotH, { from, n } = this.days, d = dayAt(this.days, v.tOf(x, pw)), span = Math.max(1, Math.ceil(reach * (v.t1 - v.t0) / DAY / pw)); let best: ChartLine | null = null, least = reach;
    for (const l of this.lines) if (only === undefined || l.id === only) for (let i = Math.max(1, d - span); i <= Math.min(n - 1, d + span); i++) {
      const p0 = l.data[i - 1]!, p1 = l.data[i]!; if (!(p0 > 0) || !(p1 > 0)) continue;
      const off = distToSegment({ x, y }, { a: { x: v.xOf(from + (i - 0.5) * DAY, pw), y: v.yOf(p0, ph) }, b: { x: v.xOf(from + (i + 0.5) * DAY, pw), y: v.yOf(p1, ph) } }); if (off < least) { least = off; best = l; }
    }
    return best;
  }
  /** The line whose box a pointer in the plot opens, or keeps open: it is let go of a little later than it is found, so that a hand can follow it along. */
  lineAt(q: Pointer): ChartLine | null { return this.lineUnder(q.x, q.y, q.touch ? 12 : 5) ?? (this.#askedLine ? this.lineUnder(q.x, q.y, 16, this.#askedLine.id) : null); }
  /** The line pointed at, over the chart: stronger, with its name and what it stood at that day beside the pointer. */
  #paintLit(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number, day: number): void {
    const asked = this.#askedLine, mine = this.lines.find(l => l.id === (asked?.id ?? this.#line)), on = this.lines.filter(l => l === mine || this.lit.includes(l.id)); if (!on.length) return;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, pw, ph); ctx.clip(); if (asked && mine) this.#paintBeyond(ctx, mine, asked, pw, ph); for (const l of on) this.#paintLine(ctx, { ...l, width: l.width + 1.4 }, pw, ph, this.view, 0, p); ctx.restore();
    // Its name, until the card that tells more of it is there.
    const q = this.pointer, value = mine?.data[day]; if (!mine || !q || asked || !(value! > 0)) return;
    const name = this.nameOf(mine), said = macroPrice(value!); ctx.save(); ctx.font = BOLD; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; const a = ctx.measureText(name).width, w = a + ctx.measureText(said).width + 36, x = q.x + 14 + w < pw ? q.x + 14 : q.x - 14 - w, y = clamp(q.y - 30, 4, ph - 24);
    ctx.globalAlpha = 0.95; ctx.fillStyle = p.panel; ctx.strokeStyle = p.line; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(Math.round(x) + 0.5, Math.round(y) + 0.5, Math.round(w), 20, 3); ctx.fill(); ctx.stroke(); ctx.globalAlpha = 1;
    ctx.fillStyle = mine.color; ctx.fillRect(x + 7, y + 9, 10, 3); ctx.fillStyle = p.text; ctx.fillText(name, x + 22, y + 11); ctx.fillText(said, x + 30 + a, y + 11); ctx.restore();
  }

  nameOf(l: ChartLine): string { const name = l.whole ?? l.name; return l.by === 1 ? name : `${name} ${multipleText(l.by)}`; }
  /** The room between the price and a line on the days beyond it, on the side asked about: the stretch pointed at stronger up to that day, as a bar fills. */
  #paintBeyond(ctx: CanvasRenderingContext2D, l: ChartLine, { streak, day }: { readonly streak: Streak; readonly day: number }, pw: number, ph: number): void {
    const v = this.view, { from, n, c } = this.days, beyond = isBeyond(i => c[i]!, i => l.data[i]!, streak.side), step = Math.max(1, Math.floor(0.8 * (v.t1 - v.t0) / DAY / pw)), a = clamp(Math.floor((v.t0 - from) / DAY) - step, 0, n), b = clamp(Math.ceil((v.t1 - from) / DAY) + step, 0, n), x = (i: number): number => v.xOf(from + (i + 0.5) * DAY, pw), body = new Path2D(), half = Math.max(0.4, 0.5 * (x(step) - x(0)));
    for (let i = a - a % step; i < b; i += step) {
      if (i < 0 || !beyond(i)) continue; let j = i; while (j + step < b && beyond(j + step)) j += step;
      body.moveTo(x(i) - half, v.yOf(l.data[i]!, ph)); for (let k = i; k <= j; k += step) body.lineTo(x(k), v.yOf(l.data[k]!, ph)); body.lineTo(x(j) + half, v.yOf(l.data[j]!, ph)); body.lineTo(x(j) + half, v.yOf(c[j]!, ph)); for (let k = j; k >= i; k -= step) body.lineTo(x(k), v.yOf(c[k]!, ph)); body.lineTo(x(i) - half, v.yOf(c[i]!, ph)); body.closePath(); i = j;
    }
    ctx.fillStyle = l.color; ctx.globalAlpha = 0.34; ctx.fill(body); const own = streak.now; if (own) { const x0 = x(own.stretch.from) - half, x1 = x(day) + half; ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, x1 - x0, ph); ctx.clip(); ctx.globalAlpha = 0.6; ctx.fill(body); ctx.restore(); } ctx.globalAlpha = 1;
  }

  // ---- how long it stayed there ------------------------------------------------------------------------------------------------------

  /**
   * What the pointer rests on, and how long the price or the reading had been beyond it by the day pointed at: a line over the price (a finger reaches further
   * than a mouse), or a stretch beyond the level in a strip.
   */
  #askOf(q: Pointer | null, p: Palette, pressed = false): { asked: Asked; line: ChartLine | null } | null {
    if (!q || this.#dragging || this.led || this.flat !== 0 || this.tools?.cursor() || q.x >= this.plotW) return null; const { days } = this, { n, c } = days;
    if (q.region === 'plot') {
      const l = this.lineAt(q); if (!l || l.own) return null; const day = knownDay(l.data, this.day), at = l.data[day]!; if (!(at > 0) || !(c[day]! > 0)) return null;
      const read = (i: number): number => c[i]!, line = (i: number): number => l.data[i]!, side = rareSide(countsOf(read, line, n)) ?? (c[day]! < at ? 'below' : 'above'), streak = streakOn(read, line, side, day, n);
      return { line: l, asked: { id: l.id, at: null, day, name: this.nameOf(l), color: l.color, said: macroPrice(at), level: null, off: c[day]! / at - 1, streak, days, touch: q.touch, x: q.x, y: this.view.yOf(at, this.plotH), under: !q.touch && c[day]! >= at } };
    }
    const at = q.region === 'strip' ? this.#levelAt(q, p) : null; if (!at || at.s.plots || at.l.carded || at.l.ring !== undefined) return null;
    // On the day's own reading there is no card: the line lies there to be held against other days, and those stay free. A press asks of a level just beyond it.
    const { s, r, l, day } = at, own = l.read(day), side = rarerSide(countsOf(l.read, () => l.v, n)), v = pressed && l.v === own ? own + (side === 'below' ? 1e-9 : -1e-9) * Math.max(1, Math.abs(own)) : l.v, streak = streakOn(l.read, () => v, side, day, n); if (!streak.now || streak.now.back) return null;
    return { line: null, asked: { id: s.id, at: v, day, name: s.name, color: l.ink ?? s.color, said: l.say(l.read(day)), level: l.say(l.v), streak, days, touch: q.touch, x: q.x, y: r.top + 8, under: false } };
  }
  #markOf(q: Pointer | null): ChartMark | null {
    if (!q || this.#guest?.owns?.() || this.#dragging || this.led || this.flat !== 0 || this.tools?.cursor() || q.x >= this.plotW) return null; const { from, n } = this.days, v = this.view, w = this.plotW, near = q.touch ? 12 : 7, at = { x: q.x, y: q.y };
    const born = (l: { readonly since: number; readonly data: Float64Array }, y: (v: number) => number): boolean => l.since > 0 && l.since < n && Math.hypot(v.xOf(from + (l.since + 0.5) * DAY, w) - q.x, y(l.data[l.since]!) - q.y) < near;
    if (q.region === 'plot') {
      const more = q.touch ? 6 : 0, on = (o: { x0: number; x1: number; y0: number; y1: number }): boolean => q.x >= o.x0 - more && q.x <= o.x1 + more && q.y >= o.y0 - more && q.y <= o.y1 + more, bare = { id: '', name: '', color: '', said: '', place: NaN, early: false, ...at }, turn = this.#named.find(on)?.of, half = turn ? undefined : this.#halved.find(on);
      if (turn) return { kind: 'turn', turn, day: turn.day, ...bare }; if (half) return { kind: 'halving', t: half.at, day: -1, ...bare };
      const l = this.lines.find(o => !o.ghost && born(o, y => v.yOf(y, this.plotH))); return l ? { kind: 'born', id: l.id, name: this.nameOf(l), color: l.color, day: l.since, said: '', place: NaN, early: false, ...at } : null;
    }
    const s = q.region === 'strip' ? this.stripAt(q.y) : null; if (!s || s.art) return null; const i = this.strips.indexOf(s), top = this.stripTop(i), h = this.stripTall(i), y = this.#stripScale(s, top, h), mine = { id: s.id, name: s.name, color: s.color, ...at }; if (y && born(s, y)) return { kind: 'born', day: s.since, said: '', place: NaN, early: false, ...mine };
    // They are a few pixels at the very edge, off what lies beside them: a press on the lowest reading in view is meant for that, and a finger hits no such thing.
    const kind = q.touch ? null : q.y < top + 6 ? 'high' : q.y > top + h - 6 ? 'low' : null; if (!kind) return null; const hot = (d: number): boolean => kind === 'high' ? s.place[d]! >= 0.95 : s.place[d]! <= 0.05, mid = Math.floor((v.tOf(q.x, w) - from) / DAY), reach = Math.ceil(2.5 * (v.t1 - v.t0) / DAY / w) + 1;
    for (let k = 0; k <= reach; k++) for (const day of [mid - k, mid + k]) if (day >= 0 && day < n && hot(day)) return { kind, day, said: s.say(s.data[day]!), place: s.place[day]!, early: day < s.since, ...mine }; return null;
  }
  /** What a pointer at a place asks about, as its card would say it: nothing where the card tells of a mark on the price instead. */
  asks(x: number, y: number, touch: boolean): Asked | null { const q = this.pointer; this.pointer = { x, y, region: this.regionAt(x, y, touch), touch, alt: false }; const mark = this.#markOf(this.pointer)?.kind, at = mark === 'born' || mark === 'turn' || mark === 'halving' ? null : this.#askOf(this.pointer, this.host.palette(), true); this.pointer = q; return at?.asked ?? null; }
  #unask(): void { const { wait, told } = this.#rest; window.clearTimeout(wait); this.#rest = { since: 0, wait: 0, told: false }; this.#askedLine = null; if (told) this.onAsk(null); }
  /** It is told once the pointer has rested on something a moment, and from then on at once for whatever it comes to, until there is nothing under it. */
  #ask(q: Pointer | null, p: Palette): void {
    const mark = this.#markOf(q), at = mark || this.#guest?.owns?.() ? null : this.#askOf(q, p), rest = this.#rest; if (!at && !mark) { this.#unask(); return; }
    if (!rest.since) { rest.since = performance.now(); rest.wait = window.setTimeout(() => this.invalidateOver(), RESTS + 12); }
    if (!rest.told && !q!.touch && performance.now() - rest.since < RESTS) return; rest.told = true; this.#askedLine = at?.line ? { id: at.line.id, streak: at.asked.streak, day: knownDay(at.line.data, this.day) } : null; if (at) this.onAsk(at.asked); else this.onMark(mark!);
  }

  /** A line over the price: whole and solid from the day it was published, fainter before it. */
  #paintLine(ctx: CanvasRenderingContext2D, l: ChartLine, pw: number, ph: number, v: MacroView, top: number, p: Palette): void {
    const k = this.#glideOf(l.id), at = (i: number): number => v.yOf(l.data[i]! * this.factor(i) * k, ph) + top;
    this.#stroke(ctx, l.data, l.since, at, pw, l.color, l.width, l.ghost ? [0.1, 5] : l.dashed ? [6, 5] : [], p, !l.ghost, this.earlier === 'days' ? 0.4 : 1);
  }
  /** A line sent to another multiple goes there rather than jumping: `k` is where it comes from, as a part of where it now belongs. */
  glide(id: string, k: number): void { if (reducedMotion() || document.hidden || !(k > 0) || k === 1) return; this.#glides.set(id, { k, left: 1, clock: journey(320) }); this.invalidate(); }
  #glideOf(id: string): number { const g = this.#glides.get(id); return g ? g.k ** g.left : 1; }
  /** Beside the end of a line drawn at a multiple of itself, that multiple; over the line where its end is past the plot's. A phone has no room for it: its legend says it. */
  #paintMultiples(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number): void {
    if (this.flat !== 0 || this.#w < NARROW) return; const v = this.view, { from, n } = this.days, said: { text: string; color: string; x: number; y: number }[] = []; ctx.save(); ctx.font = BOLD; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.lineJoin = 'round';
    for (const l of this.lines) {
      if (l.by === 1 || l.ghost) continue; const i = knownDay(l.data, clamp(Math.floor((v.tOf(pw, pw) - from) / DAY), 0, n - 1)), at = l.data[i]!; if (!(at > 0)) continue;
      const text = multipleText(l.by), w = ctx.measureText(text).width, end = v.xOf(from + (i + 0.5) * DAY, pw) + 7, x = Math.min(end, pw - w - 5), y = v.yOf(at * this.#glideOf(l.id), ph) - (x < end ? 11 : 0); if (y >= 8 && y <= ph - 8 && x >= 4) said.push({ text, color: l.color, x, y });
    }
    let last = -Infinity;
    for (const { text, color, x, y: own } of said.sort((a, b) => a.y - b.y)) {
      const y = Math.max(own, last + 13); last = y; ctx.strokeStyle = p.bg; ctx.lineWidth = 4; ctx.globalAlpha = 0.85; ctx.strokeText(text, x, y); ctx.globalAlpha = 1; ctx.fillStyle = color; ctx.fillText(text, x, y);
    }
    ctx.restore();
  }
  #stroke(ctx: CanvasRenderingContext2D, data: Float64Array, since: number, at: (i: number) => number, pw: number, color: string, width: number, dash: readonly number[], p: Palette, mark = true, strong = 1): void {
    const v = this.view, { from, n } = this.days, perDay = pw * DAY / (v.t1 - v.t0), step = Math.max(1, Math.floor(0.8 / perDay));
    const a = clamp(Math.floor((v.t0 - from) / DAY) - step, 0, n), b = clamp(Math.ceil((v.t1 - from) / DAY) + step, 0, n);
    const run = (i0: number, i1: number, alpha: number): void => {
      if (i1 <= i0) return;
      const path = new Path2D(); let on = false;
      const put = (i: number): void => { const y = data[i]!; if (!Number.isFinite(y) || !(Number.isFinite(at(i)))) { on = false; return; } const x = v.xOf(from + (i + 0.5) * DAY, pw), yy = clamp(at(i), -4000, 8000); if (on) path.lineTo(x, yy); else { path.moveTo(x, yy); on = true; } };
      for (let i = i0; i < i1; i += step) put(i);
      put(i1 - 1);
      ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.setLineDash([]); ctx.globalAlpha = 0.75 * alpha; ctx.strokeStyle = p.bg; ctx.lineWidth = width + 2.4; ctx.stroke(path);
      ctx.setLineDash([...dash]); ctx.globalAlpha = alpha; ctx.strokeStyle = color; ctx.lineWidth = width; ctx.stroke(path);
      ctx.setLineDash([]); ctx.globalAlpha = 1;
    };
    // From the first day in view, on a multiple of the step, so a line does not shimmer as it is dragged.
    const i0 = a - a % step, turn = clamp(since, i0, b);
    run(i0, Math.min(b, turn + 1), 0.42 * strong); run(turn, b, strong);
    if (mark && since > a && since < b && Number.isFinite(data[since]!)) {
      const x = v.xOf(from + (since + 0.5) * DAY, pw), y = at(since);
      ctx.fillStyle = p.bg; ctx.strokeStyle = color; ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(x, y, 3.2, 0, 2 * Math.PI); ctx.fill(); ctx.stroke();
    }
  }

  #paintHalvings(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number): void {
    const v = this.view; ctx.save(); ctx.font = SMALL; ctx.textBaseline = 'bottom'; ctx.textAlign = 'left'; ctx.lineWidth = 1;
    const wide = ctx.measureText(t('Halving {year}', { year: '2024' })).width + 12, close = HALVINGS.some((at, i) => i > 0 && v.xOf(at, pw) - v.xOf(HALVINGS[i - 1]!, pw) < wide);
    for (const at of HALVINGS) {
      const x = Math.round(v.xOf(at, pw)) + 0.5; if (x < -2 || x > pw + 2) continue;
      ctx.strokeStyle = p.muted; ctx.globalAlpha = 0.75; ctx.setLineDash([2, 4]); line(ctx, x, 0, x, ph); ctx.setLineDash([]);
      const said = close ? '½' : t('Halving {year}', { year: String(new Date(at).getUTCFullYear()) }); ctx.fillStyle = p.muted; ctx.globalAlpha = 1; ctx.fillText(said, x + 4, ph - 5); this.#halved.push({ x0: x - 2, x1: x + 8 + ctx.measureText(said).width, y0: ph - 20, y1: ph, at });
    }
    ctx.restore();
  }

  /** Where the great turns are named, for other words and marks to keep clear of. */
  get named(): readonly { readonly x0: number; readonly x1: number; readonly y0: number; readonly y1: number }[] { return this.#named; }
  #named: { x0: number; x1: number; y0: number; y1: number; of: Turn }[] = [];
  /** Where the halvings' words stand. */
  #halved: { x0: number; x1: number; y0: number; y1: number; at: number }[] = [];
  /** The great turns by name: the price, and under a low how far it had fallen from the high before it. The largest in view, none over another. */
  #paintTurns(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number): void {
    this.#named = []; if (!this.turns.length || this.flat !== 0 || this.earlier !== 'off') return;
    const v = this.view, { from, h } = this.days, inView = this.turns.filter(q => { const x = v.xOf(from + (q.day + 0.5) * DAY, pw); return x > 8 && x < pw - 8; });
    const most = Math.max(4, Math.round(pw / 130)), taken: { x0: number; x1: number; y0: number; y1: number; of: Turn }[] = [];
    ctx.save(); ctx.font = BOLD; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    for (const q of [...inView].sort((a, b) => b.size - a.size).slice(0, most * 2)) {
      if (taken.length >= most) break;
      const x = v.xOf(from + (q.day + 0.5) * DAY, pw), y = v.yOf(q.p, ph), up = q.side === 'high';
      let text = macroPrice(q.p);
      if (!up) { let top = 0; for (let i = 0; i < q.day; i++) if (h[i]! > top) top = h[i]!; if (top > q.p) text += ` ${changeText(q.p / top - 1)}`; }
      const w = ctx.measureText(text).width + 8, cx = clamp(x, w / 2 + 2, pw - w / 2 - (this.striped ? STRIPE_WORDS : 2)), cy = y + (up ? -13 : 13), box = { x0: cx - w / 2 - 3, x1: cx + w / 2 + 3, y0: cy - 9, y1: cy + 9, of: q };
      if (cy < 9 || (cy < this.legendBottom && box.x0 < this.legendRight) || cy > ph - 16 || taken.some(o => o.x0 < box.x1 && o.x1 > box.x0 && o.y0 < box.y1 && o.y1 > box.y0)) continue;
      taken.push(box);
      ctx.globalAlpha = 0.78; ctx.fillStyle = p.bg; ctx.fillRect(cx - w / 2, cy - 7.5, w, 15); ctx.globalAlpha = 1; ctx.fillStyle = p.text; ctx.fillText(text, cx, cy + 0.5);
    }
    ctx.restore(); this.#named = taken;
  }

  /** Coins by the day they last moved, on the price of that day: the area is the coins, on one scale for every price and every day. Days lit up (`lit`) grow where even the largest would be too small to see. */
  #paintDiscs(ctx: CanvasRenderingContext2D, on: readonly OnDay[], loss: boolean, p: Palette, pw: number, ph: number, least: number, lit = false): void {
    const v = this.view, { from, c } = this.days, young = this.days.n - 30, seen: { x: number; y: number; r: number; young: boolean }[] = [], top = lit ? Math.max(...on.map(q => q.coins), 1) : 0, by = lit ? Math.max(1, 9 / (14 * Math.sqrt(top / 1e5))) : 1; ctx.save(); ctx.fillStyle = loss ? LOSS : PROFIT; ctx.strokeStyle = loss ? (p.dark ? '#c084fc' : '#7e22ce') : (p.dark ? '#2dd4bf' : '#0f766e');
    for (const q of on) { const r = 14 * by * Math.sqrt(q.coins / 1e5); if (r < least || q.day >= this.days.n) continue; const x = v.xOf(from + (q.day + 0.5) * DAY, pw); if (x > -40 && x < pw + 40) seen.push({ x, y: v.yOf(c[q.day]! * this.factor(q.day), ph), r: Math.min(34, r), young: q.day >= young }); }
    seen.sort((a, b) => b.r - a.r);
    // Coins of the last month move on every day: rings only, so that they are not read as held.
    for (const q of seen.slice(0, 900)) { ctx.beginPath(); ctx.arc(q.x, q.y, q.r, 0, 2 * Math.PI); if (lit) { ctx.save(); ctx.globalAlpha = 0.85; ctx.strokeStyle = p.bg; ctx.lineWidth = 3.6; ctx.stroke(); ctx.restore(); } ctx.globalAlpha = q.young ? 0.05 : lit ? 0.4 : 0.26; ctx.fill(); ctx.globalAlpha = 0.9; ctx.lineWidth = q.r > 4 ? 1.4 : 0.8; ctx.stroke(); } ctx.restore();
  }
  #paintBubbles(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number): void {
    for (const b of this.bubblesIn()) {
      ctx.globalAlpha = 0.28; ctx.fillStyle = p.poc; ctx.beginPath(); ctx.arc(b.x, b.y, b.r, 0, 2 * Math.PI); ctx.fill();
      ctx.globalAlpha = 0.95; ctx.strokeStyle = p.poc; ctx.lineWidth = this.arcs?.day === b.day ? 2.5 : 1.2; ctx.stroke();
    }
    ctx.globalAlpha = 1; void pw; void ph;
  }
  /** The largest of the bubbles in view, as they stand on the chart. */
  bubblesIn(): { day: number; coins: number; x: number; y: number; r: number }[] {
    if (!this.bubbles.length || !this.days.n) return [];
    const v = this.view, pw = this.plotW, ph = this.plotH, { from, h } = this.days, seen: { day: number; coins: number; x: number }[] = [];
    for (const b of this.bubbles) { const x = v.xOf(from + (b.day + 0.5) * DAY, pw); if (x > -20 && x < pw + 20) seen.push({ day: b.day, coins: b.coins, x }); }
    seen.sort((a, b) => b.coins - a.coins);
    const kept = seen.slice(0, Math.round(clamp(pw / 16, 24, 110))), top = kept[0]?.coins ?? 1;
    return kept.map(b => { const r = 3 + 19 * Math.sqrt(b.coins / top); return { ...b, r, y: v.yOf(h[b.day]! * this.factor(b.day), ph) - r - 4 }; });
  }

  /** From each day a move's coins had lain since, a line to the day they moved: as thick as they were many. */
  #paintArcs(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number): void {
    const a = this.arcs; if (!a) return;
    const v = this.view, { from, c } = this.days, at = (d: number): [number, number] => [v.xOf(from + (d + 0.5) * DAY, pw), v.yOf((c[clamp(d, 0, this.days.n - 1)] ?? 1) * this.factor(d), ph)];
    const [x1, y1] = at(a.day), most = Math.max(...a.from.map(q => q.coins), 1);
    ctx.save(); ctx.strokeStyle = p.poc; ctx.lineCap = 'round';
    for (const q of a.from) {
      const [x0, y0] = at(Math.max(0, q.day)), k = q.coins / most, lift = Math.min(y0, y1) - 24 - 0.16 * Math.abs(x1 - x0);
      ctx.globalAlpha = 0.18 + 0.55 * Math.sqrt(k); ctx.lineWidth = 0.8 + 7 * Math.sqrt(k); ctx.beginPath(); ctx.moveTo(x0, y0); ctx.quadraticCurveTo((x0 + x1) / 2, lift, x1, y1); ctx.stroke();
    }
    ctx.restore();
  }

  #paintBand(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number): void {
    const b = this.band; if (!b || this.flat !== 0) return;
    const v = this.view, y0 = v.yOf(b.hi, ph), y1 = v.yOf(b.lo, ph), { from } = this.days;
    ctx.save(); ctx.fillStyle = p.accent; ctx.globalAlpha = 0.1; ctx.fillRect(0, y0, pw, y1 - y0);
    // Each visit stands out within it, from the first of its days to the last.
    ctx.globalAlpha = 0.26; for (const s of b.visits) { const x0 = v.xOf(from + s.from * DAY, pw), x1 = v.xOf(from + (s.to + 1) * DAY, pw); ctx.fillRect(x0, y0, Math.max(2, x1 - x0), y1 - y0); }
    ctx.globalAlpha = 0.7; ctx.strokeStyle = p.accent; ctx.lineWidth = 1; line(ctx, 0, Math.round(y0) + 0.5, pw, Math.round(y0) + 0.5); line(ctx, 0, Math.round(y1) + 0.5, pw, Math.round(y1) + 0.5);
    ctx.restore();
  }

  // ---- what the coins cost ---------------------------------------------------------------------------------------------------------

  /**
   * The coins there by what they last cost, week by week. The same map is laid twice, in the colour of a loss above the price and in that of a
   * profit under it, each cut along the days' own closes: the edge between them is the price itself, never a blend of the two colours.
   */
  #paintHolders(ctx: CanvasRenderingContext2D, p: Palette, pw: number, ph: number): void {
    const cost = this.cost!, who = this.holders as Holders, v = this.view, end = this.days.from + this.days.n * DAY;
    if (!this.#map || this.#map.cost !== cost || this.#map.who !== who || this.#map.dark !== p.dark) this.#map = { cost, who, dark: p.dark, images: holderImages(cost, who, p.dark) };
    const x0 = v.xOf(cost.time(0) - cost.every / 2, pw), x1 = v.xOf(cost.time(cost.cols - 1) + cost.every / 2, pw), y = (q: number): number => v.yOf(q, ph), right = Math.min(pw + 2, v.xOf(Math.min(end, cost.time(cost.cols - 1) + cost.every / 2), pw));
    // With the chart cut at a day of the past, the week after it was not known yet: the last one that was goes on until there.
    const known = cost.columnAt(end), seam = known >= 0 && known < cost.cols - 1 ? Math.min(right, v.xOf(cost.time(known), pw)) : right;
    const closes = this.#closes(pw, ph); if (closes.length < 2 || right <= 0) return;
    for (const [image, edge] of [[this.#map.images.loss, -20], [this.#map.images.profit, ph + 20]] as const) {
      const cut = new Path2D(); cut.moveTo(closes[0]![0], edge); for (const [x, at] of closes) cut.lineTo(x, at); const last = closes[closes.length - 1]!; cut.lineTo(Math.max(last[0], right), last[1]); cut.lineTo(Math.max(last[0], right), edge); cut.closePath();
      ctx.save(); ctx.globalAlpha = this.tint * this.#hush; ctx.clip(cut); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
      for (const last of seam < right ? [false, true] : [false]) {
        ctx.save(); ctx.beginPath(); ctx.rect(last ? seam : -10, -20, last ? right - seam : seam + 10, ph + 40); ctx.clip();
        if (last) this.#layMap(ctx, image, seam, right, y, pw, ph, known, 1); else this.#layMap(ctx, image, x0, x1, y, pw, ph); ctx.restore();
      }
      ctx.restore();
    }
  }
  /** The days' closes in view, as drawn, at most one a pixel. */
  #closes(pw: number, ph: number): [number, number][] {
    const v = this.view, d = this.#measuredDays().out, perDay = pw * DAY / (v.t1 - v.t0), step = Math.max(1, Math.floor(0.9 / perDay)), a = clamp(Math.floor((v.t0 - d.from) / DAY) - step, 0, d.n), b = clamp(Math.ceil((v.t1 - d.from) / DAY) + step, 0, d.n), out: [number, number][] = [];
    for (let i = a; i < b; i += step) { const q = d.c[i]!; if (q > 0) out.push([v.xOf(d.from + (i + 0.5) * DAY, pw), clamp(v.yOf(q, ph), -1e5, 1e5)]); }
    return out;
  }
  /** The map's columns, all of them or `cols` from `first` on, between two places across. */
  #layMap(ctx: CanvasRenderingContext2D, image: HTMLCanvasElement, x0: number, x1: number, y: (q: number) => number, pw: number, ph: number, first = 0, cols = this.cost!.cols): void {
    const cost = this.cost!, top = 10 ** (cost.low + (cost.rows - 0.5) / cost.per), foot = 10 ** (cost.low - 0.5 / cost.per);
    if (this.flat === 0 && this.view.scale === 'log') ctx.drawImage(image, first, 0, cols, cost.rows, x0, y(top), x1 - x0, y(foot) - y(top));
    else if (this.flat === 0) {
      // Dollars evenly spaced: each price step as tall as it is there.
      const step = 2; for (let r = 0; r < cost.rows; r += step) { const a = y(10 ** (cost.low + (r - 0.5) / cost.per)), b = y(10 ** (cost.low + (r + step - 0.5) / cost.per)); if (a < -2 || b > ph + 2) continue; ctx.drawImage(image, first, Math.max(0, cost.rows - r - step), cols, step, x0, b, x1 - x0, a - b + 0.5); }
    } else {
      // Turned to multiples: each week moves up or down as its measure stood then.
      const wide = (x1 - x0) / cols; for (let c = first; c < first + cols; c++) { const x = x0 + (c - first) * wide; if (x > pw || x + wide < 0) continue; const k = this.factor(dayAt(this.days, cost.time(c) - DAY)); if (!Number.isFinite(k)) continue; const a = y(top * k), b = y(foot * k); ctx.drawImage(image, c, 0, 1, cost.rows, x, a, wide + 0.6, b - a); }
    }
  }

  /** The coins there by what they last cost, on the day pointed at: in profit under the price (or the one rested on, `split`), at a loss above it. Bars, or on a phone a stripe. */
  #paintLadder(ctx: CanvasRenderingContext2D, p: Palette): void {
    const w = this.ladderW, cost = this.cost; if (!w || !cost) return;
    const x0 = this.plotW, ph = this.plotH, v = this.view, day = this.day, at = this.days.from + (day + 1) * DAY, col = cost.columnAt(at), close = this.split ?? this.days.c[day]!;
    ctx.fillStyle = p.panel; ctx.globalAlpha = 1; ctx.fillRect(x0, 0, w, ph); ctx.strokeStyle = p.line; ctx.lineWidth = 1; line(ctx, x0 + 0.5, 0, x0 + 0.5, ph);
    if (col < 0) return;
    const who: Holders = this.holders === 'old' ? 'old' : 'all', coins = cost.column(col, who), least = 3, bins: { y0: number; y1: number; n: number; old: number; p: number; r0: number; r1: number }[] = [];
    const old = who === 'all' ? cost.column(col, 'old') : null; let above = 0, below = cost.freeAt(col, who), most = 0;
    // A stripe is filled to its ends: the row that is cut there counts too.
    const reach = this.striped ? 0.5 : 0;
    for (let r = 0; r < cost.rows; r++) {
      const n = coins[r]!; if (!n) continue;
      const q = cost.price(r), won = n * cost.under(r, close); below += won; above += n - won;
      const y = v.yOf(q, ph); if (v.yOf(cost.price(r - reach), ph) < 0 || v.yOf(cost.price(r + reach), ph) > ph) continue;
      const last = bins[bins.length - 1];
      if (last && last.y1 - y < least && (last.p > close) === (q > close)) { last.n += n; last.old += old?.[r] ?? 0; last.y0 = Math.min(last.y0, y); last.r1 = r; } else bins.push({ y0: y, y1: y, n, old: old?.[r] ?? 0, p: q, r0: r, r1: r });
    }
    for (const b of bins) most = Math.max(most, b.n);
    ctx.save(); ctx.beginPath(); ctx.rect(x0, 0, w, ph); ctx.clip();
    const keep = this.#guest?.edge ?? 0, full = w - 10 - keep, end = x0 + w - keep, y = v.yOf(close, ph);
    const inkOf = (loss: boolean): string => p.dark ? (loss ? '#c084fc' : '#2dd4bf') : (loss ? '#7e22ce' : '#0f766e'), all = above + below;
    if (this.striped) {
      // Each price's coins as the strength of their side's colour, in the inks they have behind the candles; a hair of the ground parts two prices, as in the map's stripes.
      const wide = w - 1 - keep, row = (top: number, foot: number, loss: boolean, k: number): void => { if (foot <= top) return; const ramp = coinRamp(loss, p.dark); ctx.globalAlpha = ramp[k + 3]! / 255; ctx.fillStyle = `rgb(${ramp[k]!},${ramp[k + 1]!},${ramp[k + 2]!})`; ctx.fillRect(x0 + 1, top, wide, foot - top); };
      bins.forEach((b, i) => {
        const foot = Math.min(v.yOf(cost.price(b.r0 - 0.5), ph), i ? v.yOf(cost.price(bins[i - 1]!.r1 + 0.5), ph) : Infinity), top = v.yOf(cost.price(b.r1 + 0.5), ph), gap = foot - top > 2.2 ? 0.6 : 0, k = 4 * Math.round(255 * (b.n / most) ** 0.42);
        // The price stands inside its own row: what is over it there is at a loss, what is under it in profit.
        row(top + gap, Math.min(foot, y), true, k); row(Math.max(top + gap, y), foot, false, k);
      });
      ctx.globalAlpha = 1; if (y > 0 && y < ph) { ctx.fillStyle = p.text; ctx.fillRect(x0, Math.round(y) - 0.5, wide + 1, 1.5); } ctx.restore();
      // Each share begins at the price it is counted from, on its own side of it: at the chart's ends the two read as the shares there. One without room is left out: the other says as much. In a low chart neither may have it, and the larger stands at its own end.
      const lost = t('{share} at a loss', { share: shareText(above / all) }), won = t('{share} in profit', { share: shareText(below / all) }), up = Math.min(y - 5, ph - 6), down = Math.max(y + 5, 6), over = up - this.#uprightLong(ctx, lost) >= 4, under = down + this.#uprightLong(ctx, won) <= ph - 4;
      if (over || (!under && above > below)) this.#sayUpright(ctx, p, lost, inkOf(true), over ? up : 4, over); if (under || (!over && above <= below)) this.#sayUpright(ctx, p, won, inkOf(false), under ? down : ph - 4, !under); return;
    }
    for (let i = 0; i < bins.length; i++) {
      const b = bins[i]!, next = bins[i + 1], y1 = b.y1 + 0.5, y0 = next ? Math.max(next.y1 + 0.5, y1 - 9) : y1 - least, tall = Math.max(1, y1 - y0 - (y1 - y0 > 2.5 ? 0.8 : 0)), color = b.p > close ? LOSS : PROFIT, wide = full * b.n / most;
      ctx.globalAlpha = p.dark ? 0.55 : 0.42; ctx.fillStyle = color; ctx.fillRect(x0 + 1, y0, wide, tall);
      // The part that had lain still for five months, darker inside it.
      if (old) { ctx.globalAlpha = 1; ctx.fillRect(x0 + 1, y0, full * Math.min(b.n, b.old) / most, tall); }
    }
    ctx.globalAlpha = 1;
    if (y > 0 && y < ph) { ctx.strokeStyle = p.text; ctx.setLineDash([3, 3]); line(ctx, x0, Math.round(y) + 0.5, x0 + w, Math.round(y) + 0.5); ctx.setLineDash([]); }
    // What it adds up to, over the bars: the share at a loss at the top, in profit at the foot, where the bars are short, each with the price it is counted from.
    ctx.font = BOLD; ctx.textAlign = 'right'; ctx.textBaseline = 'middle';
    const say = (text: string, sub: string, yy: number, color: string): void => {
      const wide = Math.max(ctx.measureText(text).width, ctx.measureText(sub).width) + 8; ctx.globalAlpha = 0.86; ctx.fillStyle = p.panel; ctx.fillRect(end - wide - 3, yy - 9, wide, 31); ctx.globalAlpha = 1;
      ctx.fillStyle = color; ctx.font = BOLD; ctx.fillText(text, end - 7, yy); ctx.fillStyle = p.muted; ctx.font = SMALL; ctx.fillText(sub, end - 7, yy + 14); ctx.font = BOLD;
    };
    const counted = (n: number, over: boolean): string => { const w = { n: `${coinsText(n)} BTC`, price: macroPrice(close) }, long = over ? t('{n} above {price}', w) : t('{n} below {price}', w); ctx.font = SMALL; return ctx.measureText(long).width + 14 <= full ? long : w.n; };
    say(t('{share} at a loss', { share: shareText(above / all) }), counted(above, true), 14, inkOf(true));
    say(t('{share} in profit', { share: shareText(below / all) }), counted(below, false), ph - 28, inkOf(false));
    ctx.restore(); ctx.textAlign = 'left';
  }
  /** How long those words are upright, their ground included. */
  #uprightLong(ctx: CanvasRenderingContext2D, text: string): number { ctx.save(); ctx.font = BOLD; const long = textRunsDown() ? downLength(ctx, text, 13) : ctx.measureText(text).width; ctx.restore(); return long + 8; }
  /** Words upright at the plot's right end, beside the stripe they are about, in the room the chart leaves after today: from `at` down, or with `foot` up to it. */
  #sayUpright(ctx: CanvasRenderingContext2D, p: Palette, text: string, color: string, at: number, foot: boolean): void {
    const long = this.#uprightLong(ctx, text), top = foot ? at - long : at, x = this.plotW - STRIPE_WORDS / 2; ctx.save(); ctx.font = BOLD;
    ctx.globalAlpha = 0.82; ctx.fillStyle = p.bg; ctx.fillRect(x - 7.5, top, 15, long); ctx.globalAlpha = 1; ctx.fillStyle = color;
    if (textRunsDown()) paintDown(ctx, text, x, top + 4, 13); else { ctx.translate(x, top + long - 4); ctx.rotate(-Math.PI / 2); ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, 0, 0.5); } ctx.restore();
  }

  // ---- axis and strips -------------------------------------------------------------------------------------------------------------

  #paintAxis(ctx: CanvasRenderingContext2D, p: Palette, ticks: readonly number[], drawn: readonly KeyTag[]): void {
    const away = this.#now !== null, v = this.view, ph = this.plotH, x = this.#w - this.axisW, last = this.days.n - 1, close = this.days.c[last]! * this.factor(last), up = this.days.c[last]! >= this.days.o[last]!;
    ctx.fillStyle = p.panel; ctx.fillRect(x, 0, this.axisW, this.#h); ctx.strokeStyle = p.line; ctx.lineWidth = 1; line(ctx, x + 0.5, 0, x + 0.5, this.#h);
    const yClose = v.yOf(close, ph), here = yClose > -9 && yClose < ph + 9, tag = clamp(yClose, 9, ph - (away ? 23 : 9)), wishes: KeyTag[] = away ? drawn.map(k => ({ ...k, text: this.#axisText(v.pOf(k.y, ph)) })) : [...drawn];
    this.lines.forEach((l, i) => { const y = l.ghost ? null : this.lineY(l); if (y !== null) wishes.push({ key: `line|${l.id}`, y, rank: i, text: this.#axisText(this.#lineNow(l)), older: false, color: l.color }); });
    const start = this.#guest?.start ?? null, at = start === null ? -1 : v.yOf(start, ph); if (at >= 6 && at <= ph - 6) wishes.push({ key: 'start', y: at, rank: 0, text: this.#axisText(start!), older: false, color: p.muted });
    this.#tags = placeKeyTags(wishes, here ? [{ y0: tag - 9, y1: tag + (away ? 23 : 9) }] : [], ph);
    ctx.font = FONT; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = p.muted;
    for (const q of ticks) { const y = v.yOf(q, ph); if (y < 8 || y > ph - (this.auto || this.led ? 8 : this.narrow ? 34 : 28) || (here && y > tag - 15 && y < tag + (away ? 29 : 15)) || this.#tags.some(k => Math.abs(k.y - y) < TAG_H / 2 + 6)) continue; this.#axisFigure(ctx, this.#axisText(q, true), y); }
    paintKeyTags(ctx, this.#tags, x, this.axisW, p, this.slim);
    if (here) {
      const color = this.host.candles().ink(up).body; ctx.save(); ctx.strokeStyle = color; ctx.setLineDash([4, 3]); line(ctx, 0, Math.round(yClose) + 0.5, this.plotW, Math.round(yClose) + 0.5); ctx.restore();
      // On the narrow scale as short as the figures beside it: the stripe left of it stays whole, and the line at the top has the price in full.
      this.#axisTag(ctx, this.flat === 1 ? multipleText(close / this.unit) : this.slim ? axisPrice(close, true) : barePrice(close), tag, 9, color, textOn(color, 1, p));
      // What the other figures are counted from keeps its price, and is their nought.
      if (away) this.#axisNote(ctx, this.#axisText(close, true), tag + 16, color, p);
    }
    ctx.textAlign = 'left';
  }
  #axisText(q: number, tick = false): string { const now = this.#now; return this.flat === 1 ? multipleText(q / this.unit) : now !== null ? awayText(q / now, this.view.scale === 'log', tick, this.slim) : axisPrice(q, this.slim); }
  /** The second line of a tag, framed in its colour. */
  #axisNote(ctx: CanvasRenderingContext2D, text: string, y: number, color: string, p: Palette): void {
    const x = this.#w - this.axisW; ctx.fillStyle = p.panel; ctx.fillRect(x + 1, y - 7, this.axisW - 1, 14); ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.strokeRect(x + 1.5, y - 7, this.axisW - 2, 13.5);
    ctx.font = SMALL; ctx.fillStyle = p.text; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(text, x + (this.slim ? 5 : 6), y + 0.5, this.axisW - 8);
  }
  #lineNow(l: ChartLine): number { for (let i = l.data.length - 1; i >= 0; i--) if (Number.isFinite(l.data[i]!)) return l.data[i]! * this.factor(i); return NaN; }
  /** Where a line stands on the axis now, where that is in view. */
  lineY(l: ChartLine): number | null { const y = this.view.yOf(this.#lineNow(l) * this.#glideOf(l.id), this.plotH); return y >= 6 && y <= this.plotH - 6 ? y : null; }
  /** The line whose tag is under a point of the axis. */
  tagAt(y: number): ChartLine | null { const k = this.#tags.find(q => q.key.startsWith('line|') && Math.abs(q.y - y) <= TAG_H / 2 + 1); return k ? this.lines.find(l => `line|${l.id}` === k.key) ?? null : null; }

  readonly #ranges = new WeakMap<Float64Array, { t0: number; t1: number; days: Days; is: [number, number] | null }>();
  /** The lowest and highest reading in view, for a strip's own scale. */
  #range(s: ChartStrip): [number, number] | null {
    const { t0, t1 } = this.view, { days } = this, held = this.#ranges.get(s.data); if (held && held.t0 === t0 && held.t1 === t1 && held.days === days) return held.is;
    const is = this.#rangeIn(s); this.#ranges.set(s.data, { t0, t1, days, is }); return is;
  }
  #rangeIn(s: ChartStrip): [number, number] | null {
    if (s.plots) return s.plots.range(this.view.t0, this.view.t1); const v = this.view, { from, n } = this.days, a = clamp(Math.floor((v.t0 - from) / DAY), 0, n), b = clamp(Math.ceil((v.t1 - from) / DAY), 0, n); let lo = Infinity, hi = -Infinity;
    for (let i = a; i < b; i++) { const q = s.data[i]!; if (!Number.isFinite(q) || (s.log && !(q > 0))) continue; if (q < lo) lo = q; if (q > hi) hi = q; }
    if (!(hi >= lo)) return null;
    if (hi === lo) { hi += Math.abs(hi) * 0.1 || 1; lo -= Math.abs(lo) * 0.1 || 1; }
    return [lo, hi];
  }
  #stripScale(s: ChartStrip, top: number, h: number): ((q: number) => number) | null {
    const on = this.#scaleOf(s, h); return on && (q => top + on.y(q));
  }
  #scaleOf(s: ChartStrip, h: number): StripScale | null {
    const r = this.#range(s); if (!r) return null; const { log, data, marks, say } = s;
    const f = log ? Math.log : (x: number): number => x, back = log ? Math.exp : f, lo = f(r[0]), hi = f(r[1]), y0 = 15, y1 = h - 6;
    return { y: q => y1 - (f(q) - lo) / (hi - lo) * (y1 - y0), v: y => back(lo + (y1 - y) / (y1 - y0) * (hi - lo)), log, data, marks, say };
  }
  /** What a hand has drawn in a strip, on the strip's own scale, with its levels on the axis. */
  #paintDrawn(ctx: CanvasRenderingContext2D, s: ChartStrip, p: Palette): void {
    const at = this.led ? null : this.paneOf(s.id); if (!at) return; ctx.save(); ctx.translate(0, at.top); const tags = this.host.paintDrawings(ctx, at.pr, s.id); paintKeyTags(ctx, placeKeyTags(tags, [], at.h), this.#w - this.axisW, this.axisW, p, this.slim); ctx.restore();
  }
  #paintStrip(ctx: CanvasRenderingContext2D, s: ChartStrip, i: number, p: Palette, ticks: readonly { t: number; strong: boolean }[]): void {
    const top = this.stripTop(i), h = this.stripTall(i), plot = this.plotW, v = this.view, y = s.art ? null : this.#stripScale(s, top, h);
    ctx.save(); ctx.fillStyle = p.panel; ctx.fillRect(0, top, this.#w, h); ctx.strokeStyle = p.line; ctx.lineWidth = 1; line(ctx, 0, top + 0.5, this.#w, top + 0.5); line(ctx, this.#w - this.axisW + 0.5, top, this.#w - this.axisW + 0.5, top + h);
    ctx.beginPath(); ctx.rect(0, top + 1, plot, h - 1); ctx.clip();
    ctx.globalAlpha = 0.5; for (const k of ticks) { if (!k.strong) continue; const x = Math.round(v.xOf(k.t, plot)) + 0.5; line(ctx, x, top, x, top + h); } ctx.globalAlpha = 1;
    if (y) {
      for (const q of s.marks) { const yy = Math.round(y(q)) + 0.5; if (yy < top + 8 || yy > top + h - 2) continue; ctx.strokeStyle = p.muted; ctx.globalAlpha = 0.7; ctx.setLineDash([3, 3]); line(ctx, 0, yy, plot, yy); ctx.setLineDash([]); ctx.globalAlpha = 1; }
      this.#paintRecord(ctx, s, top, h, p, plot);
      if (s.plots) { ctx.save(); s.plots.paint(ctx, this.#stripRoom(i, p), y); ctx.restore(); } else this.#stroke(ctx, s.data, s.since, i => y(s.data[i]!), plot, s.color, 1.5, [], p);
    }
    ctx.restore();
    if (s.art) { ctx.save(); s.art.paint(ctx, this.#stripRoom(i, p)); ctx.restore(); return; }
    ctx.font = SMALL; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; ctx.fillStyle = p.muted; const r = this.#range(s);
    if (r && y) for (const q of [r[1], r[0]]) this.#axisFigure(ctx, s.say(q), clamp(y(q), top + 9, top + h - 8));
    // A strip pulled tall says what lies between its ends too.
    const steps = Math.floor((h - 21) / 52); if (r && y && steps > 1) for (let k = 1; k < steps; k++) { const f = k / steps, q = s.log ? Math.exp(Math.log(r[0]) + f * Math.log(r[1] / r[0])) : r[0] + f * (r[1] - r[0]), yy = y(q); this.#axisFigure(ctx, s.say(q), yy); ctx.globalAlpha = 0.45; ctx.strokeStyle = p.line; line(ctx, 0, Math.round(yy) + 0.5, plot, Math.round(yy) + 0.5); ctx.globalAlpha = 1; }
  }
  /**
   * The days the reading was among the highest or the lowest twentieth of all there had been until then: marked along the strip's top or foot.
   * Hollow before the day it was published, when nobody was watching it; what is solid is its record.
   */
  #paintRecord(ctx: CanvasRenderingContext2D, s: ChartStrip, top: number, h: number, p: Palette, pw: number): void {
    const v = this.view, { from, n } = this.days, a = clamp(Math.floor((v.t0 - from) / DAY), 0, n), b = clamp(Math.ceil((v.t1 - from) / DAY), 0, n);
    for (const side of ['high', 'low'] as const) {
      const hot = (i: number): boolean => side === 'high' ? s.place[i]! >= 0.95 : s.place[i]! <= 0.05, yy = side === 'high' ? top + 2 : top + h - 5;
      for (let i = a; i < b; i++) {
        if (!hot(i)) continue;
        let j = i; while (j + 1 < b && (hot(j + 1) || (j + 2 < b && hot(j + 2))) && (j + 1 < s.since) === (i < s.since)) j++;
        const x0 = v.xOf(from + i * DAY, pw), x1 = Math.max(x0 + 1.5, v.xOf(from + (j + 1) * DAY, pw));
        if (i >= s.since) { ctx.fillStyle = p.text; ctx.globalAlpha = 0.75; ctx.fillRect(x0, yy, x1 - x0, 3); } else { ctx.strokeStyle = p.muted; ctx.globalAlpha = 0.8; ctx.lineWidth = 1; ctx.strokeRect(x0 + 0.5, yy + 0.5, Math.max(1, x1 - x0 - 1), 2); }
        ctx.globalAlpha = 1; i = j;
      }
    }
  }
  /** The strip under a point, and the one whose name was pressed. */
  stripAt(y: number): ChartStrip | null { const at = this.#stripsAt, q = y - this.plotH; return q < 0 ? null : this.strips.find((_, i) => q < at[i + 1]!) ?? null; }

  // ---- what follows the pointer ----------------------------------------------------------------------------------------------------

  /** The grip on every strip's top edge; the one under the pointer or held shows the whole edge. */
  #paintEdges(ctx: CanvasRenderingContext2D, p: Palette): void {
    const wide = this.#w - this.axisW, x = Math.round(this.plotW / 2); ctx.save();
    this.strips.forEach((_, i) => {
      const y = this.stripTop(i), on = i === this.#edge; if (on) { ctx.globalAlpha = 0.55; ctx.fillStyle = p.text; ctx.fillRect(0, y - 1, wide, 2); }
      ctx.globalAlpha = 1; ctx.fillStyle = p.panel; ctx.strokeStyle = on ? p.text : p.muted; ctx.lineWidth = 1; ctx.beginPath(); ctx.roundRect(x - 19.5, y - 3.5, 40, 7, 3.5); ctx.fill(); ctx.stroke();
      ctx.fillStyle = on ? p.text : p.muted; for (const k of [-6, 0, 6]) ctx.fillRect(x + k - 1, y - 1, 3, 2);
    });
    ctx.restore();
  }

  #paintHeld(ctx: CanvasRenderingContext2D, p: Palette, held: NonNullable<MacroChart['held']>, top: number, h: number, y: number | null | undefined, own: number | null | undefined): void {
    if (y === null || y === undefined || !Number.isFinite(y)) return; const pw = this.plotW, at = Math.round(y) + 0.5, on = this.view.xOf(this.days.from + (held.day + 0.5) * DAY, pw);
    ctx.save(); ctx.beginPath(); ctx.rect(0, top + 2, pw, h - 3); ctx.clip(); ctx.strokeStyle = p.text; ctx.globalAlpha = 0.75; ctx.lineWidth = 1; ctx.setLineDash([6, 4]); line(ctx, 0, at, pw, at); ctx.setLineDash([]);
    const others = held.others.map(q => ({ ...q, x: this.view.xOf(this.days.from + (q.day + 0.5) * DAY, pw), y: at })).filter(q => q.x > -4 && q.x < pw + 4); this.heldAt = held.day >= 0 && on > -4 && on < pw + 4 ? [...others, { x: on, y: own ?? at, day: held.day }] : others;
    // Who asked for it is told what the pointer is on before it is drawn: at a new height once more.
    if (this.heldY !== at) { this.heldY = at; this.invalidateOver(); } paintCrossed(ctx, others, at, held.color, p.bg, held.lit);
    if (held.day >= 0) { ctx.globalAlpha = 1; ctx.fillStyle = p.bg; ctx.strokeStyle = held.color; ctx.lineWidth = 2.6; ctx.beginPath(); ctx.arc(on, own ?? at, 4.5, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); } ctx.restore();
  }

  #paintOver(): void {
    if (!this.#w) return;
    const ctx = this.over.getContext('2d')!, r = this.over.width / Math.max(1, this.root.getBoundingClientRect().width), p = this.host.palette(), q = this.pointer, pw = this.plotW, ph = this.plotH, v = this.view;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, this.over.width, this.over.height); ctx.setTransform(r, 0, 0, r, 0, 0);
    if (!this.days.n) return;
    const day = this.day; if (day !== this.#pointed) { this.#pointed = day; this.onPoint(day); }
    this.#paintLadder(ctx, p); const free = this.tools?.cursor() ? null : q; this.#guest?.heed?.(this.bells?.heed(this.#dragging ? null : free) ? null : free, this.#dragging); if (this.#guest?.owns?.()) this.#line = null; this.#heard(); if (this.bells) { ctx.save(); this.bells.threads(ctx, this.#guestRoom(p)); ctx.restore(); }
    this.strips.forEach((s, i) => {
      if (s.art) { const r = this.#stripRoom(i, p); ctx.save(); s.art.follow(ctx, r, free); ctx.restore(); if (this.held?.id === s.id) this.#paintHeld(ctx, p, this.held, r.top, r.h, s.art.high?.(r, this.held.at), this.held.own === undefined ? null : s.art.high?.(r, this.held.own)); return; }
      const top = this.stripTop(i), y = this.#stripScale(s, top, this.stripTall(i)), known = knownDay(s.data, day), value = s.data[known]!, x = v.xOf(this.days.from + (known + 0.5) * DAY, pw), place = s.place[known]!;
      ctx.font = BOLD; ctx.textBaseline = 'top'; ctx.textAlign = 'left'; const name = s.name, wide = ctx.measureText(name).width, said = s.note !== undefined ? shortened(ctx, s.note, pw - (this.keysWide[i] ?? 0) - 34 - wide) : Number.isFinite(value) ? s.say(value) : '–', stands = Number.isFinite(place) ? t('higher than {share} of the days before', { share: shareText(place) }) : '';
      const far = 25 + wide + ctx.measureText(said).width, long = stands ? ctx.measureText(stands).width : 0, under = long > 0 && far + 8 + long > pw - (this.keysWide[i] ?? 0), told = long > 0 && !(under && free?.region === 'strip' && this.stripAt(free.y) === s);
      ctx.globalAlpha = 0.8; ctx.fillStyle = p.panel; ctx.fillRect(4, top + 6, far + (told && !under ? long + 10 : 0) - 7, 13); if (told && under) ctx.fillRect(4, top + 19, long + 18, 13); ctx.globalAlpha = 1;
      ctx.fillStyle = s.color; ctx.fillRect(6, top + 9, 7, 7); ctx.fillStyle = p.text; ctx.fillText(name, 17, top + 7); ctx.fillText(said, 25 + wide, top + 7); ctx.font = FONT; ctx.fillStyle = p.muted; if (told) ctx.fillText(stands, under ? 17 : far + 8, top + (under ? 20 : 7));
      if (this.held?.id === s.id) this.#paintHeld(ctx, p, this.held, top, this.stripTall(i), y?.(this.held.at), this.held.own === undefined ? null : y?.(this.held.own));
      if (y && Number.isFinite(value) && x >= 0 && x <= pw) { ctx.fillStyle = p.bg; ctx.strokeStyle = s.color; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(x, y(value), 3, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); }
    });
    this.#paintEdges(ctx, p);
    if (this.glow && this.flat === 0) { ctx.save(); ctx.beginPath(); ctx.rect(0, 0, this.striped ? pw - STRIPE_WORDS : pw, this.plotH); ctx.clip(); this.#paintDiscs(ctx, this.glow.on, this.glow.loss, p, pw, this.plotH, 1.2, true); ctx.restore(); }
    const marked = this.scripts?.follow(this.#dragging || this.led || this.tools?.cursor() || this.#guest?.owns?.() ? null : q) ?? false;
    this.#ask(marked || q?.aside ? null : q, p); this.#paintLit(ctx, p, pw, ph, day);
    const guest = this.#guest; if (guest) { ctx.save(); guest.over(ctx, this.#guestRoom(p)); ctx.restore(); }
    if (this.flat === 0 && !this.led && !this.#bare) this.host.paintEditing(ctx, this.projection);
    if (!q || q.region === 'axis') { if (q) this.#paintPriceTag(ctx, q.y, p); return; }
    if (q.region === 'ladder') { ctx.strokeStyle = p.muted; ctx.setLineDash([3, 3]); line(ctx, 0, Math.round(q.y) + 0.5, this.#w - this.axisW, Math.round(q.y) + 0.5); ctx.setLineDash([]); this.#paintPriceTag(ctx, q.y, p); return; }
    if (q.region === 'strip' && q.x >= pw) return;
    const at = guest?.rest ?? q.x, under = this.barUnder(at), x = Math.round(under?.x ?? at) + 0.5;
    ctx.strokeStyle = p.muted; ctx.lineWidth = 1; ctx.setLineDash([3, 3]); ctx.globalAlpha = 0.9; line(ctx, x, 0, x, this.#h - FOOT_H);
    if (q.region === 'plot') line(ctx, 0, Math.round(q.y) + 0.5, this.#w - this.axisW, Math.round(q.y) + 0.5);
    ctx.setLineDash([]); ctx.globalAlpha = 1;
    if (q.region === 'plot') this.#paintPriceTag(ctx, q.y, p); else if (q.region === 'strip') { if (free) this.#paintLevel(ctx, p, free); else this.#paintHair(ctx, p, q); }
    // On a phone the day itself, as the legend and the gauges there go by it.
    const text = under && !compactBar() ? barWords(under.bars.t[under.i]!, under.bars.grain) : dayWords(under ? this.days.from + this.day * DAY : v.tOf(at, pw)), note = this.#guest?.note ?? ''; ctx.font = BOLD; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const told = note ? `${text} · ${note}` : text, w = ctx.measureText(told).width + 12, cx = clamp(x, w / 2, pw - w / 2); ctx.fillStyle = p.text; ctx.fillRect(cx - w / 2, this.#h - FOOT_H + 2, w, FOOT_H - 4); ctx.fillStyle = p.bg; ctx.fillText(told, cx, this.#h - FOOT_H / 2 + 0.5); ctx.textAlign = 'left';
    if (this.#aim) this.#paintLoupe(ctx, p, this.#aim);
  }
  /** The line across the pane under the pointer. */
  #paintLevel(ctx: CanvasRenderingContext2D, p: Palette, q: Pointer): void {
    const own = this.#levelAt(q, p); if (!own) return;
    const { s, r, l, day } = own, { from, n } = this.days, at = (): number => l.v, c = countsOf(l.read, at, n), side = rarerSide(c), { now } = streakOn(l.read, at, side, day, n), x = (d: number): number => r.view.xOf(from + d * DAY, r.plotW);
    paintLevel(ctx, p, l, { ...c, side, ran: now && !now.back ? [x(now.stretch.from), x(day + 1)] : null }, { ...r, free: !s.art, keys: this.keysWide[this.strips.indexOf(s)] ?? 0 });
  }
  /** With a tool in hand, or a drawing under the pointer: a hair at the pointer's height in the strip and the reading there, as over the price. */
  #paintHair(ctx: CanvasRenderingContext2D, p: Palette, q: Pointer): void {
    const at = this.paneAt(q.y); if (!at) return; const y = Math.round(q.y) + 0.5; ctx.strokeStyle = p.muted; ctx.lineWidth = 1; ctx.globalAlpha = 0.9; ctx.setLineDash([3, 3]); line(ctx, 0, y, this.#w - this.axisW, y); ctx.setLineDash([]); ctx.globalAlpha = 1;
    this.#axisTag(ctx, at.scale.say(at.pr.p(q.y - at.top)), clamp(q.y, at.top + 9, at.top + at.h - 8), 8, p.text, p.bg);
  }
  /** The strip under the pointer with its line, and the last day up to the one pointed at that has a reading. */
  #levelAt(q: Pointer, p: Palette): { readonly s: ChartStrip; readonly r: StripRoom; readonly l: Level; readonly day: number } | null {
    const i = this.strips.findIndex(s => s === this.stripAt(q.y)), s = this.strips[i]; if (!s) return null; const r = this.#stripRoom(i, p), l = s.art ? s.art.level?.(r, q) ?? null : this.#levelOf(s, r, q); if (!l) return null;
    let day = this.day; while (day > this.day - 10 && day > 0 && !Number.isFinite(l.read(day))) day--; return { s, r, l, day };
  }
  /** That of a strip the chart draws itself: from under its heading to its foot, resting on the day's own reading where the pointer is beside it. */
  #levelOf(s: ChartStrip, r: StripRoom, q: Pointer): Level | null {
    const y = this.#stripScale(s, r.top, r.h), range = this.#range(s); if (!y || !range) return null; const head = y(range[1]), foot = y(range[0]); if (q.y < head - 6 || q.y > foot + 5) return null;
    // Beside the day's own reading or one of the strip's marks the line rests on that: whichever is nearer.
    const known = knownDay(s.data, this.day), near = [s.data[known]!, ...s.marks].map(v => ({ v, y: y(v) })).filter(k => k.y >= head - 0.5 && k.y <= foot + 0.5 && restAt(q.y, k.y) === k.y).sort((a, b) => Math.abs(a.y - q.y) - Math.abs(b.y - q.y))[0];
    const at = near?.y ?? clamp(q.y, head, foot), share = (foot - at) / (foot - head), v = near?.v ?? (s.log ? Math.exp(Math.log(range[0]) + share * Math.log(range[1] / range[0])) : range[0] + share * (range[1] - range[0])), read = (d: number): number => s.data[d]!;
    return { y: at, v, say: s.say, read, ...traceOf(r, read, y) };
  }
  #paintPriceTag(ctx: CanvasRenderingContext2D, y: number, p: Palette): void {
    if (y > this.plotH) return;
    const q = this.view.pOf(y, this.plotH), away = this.#now !== null, at = away ? Math.min(y, this.plotH - 23) : y; this.#axisTag(ctx, this.flat === 1 ? multipleText(q / this.unit) : away ? this.#axisText(q) : barePrice(q), at, 8, p.text, p.bg);
    if (away) this.#axisNote(ctx, this.slim ? axisPrice(q, true) : barePrice(q), at + 15, p.text, p);
  }

  // ---- hands -----------------------------------------------------------------------------------------------------------------------

  /** Where a held finger aims: over its tip, so it covers neither the place nor what the magnet says of it; in a strip, which is too low for that, right under it. Null while no finger does. */
  #aim: { x: number; y: number } | null = null;
  /** `strip`: the one the finger began in, '' over the price; its aim stays in there. */
  #aimAt(x: number, y: number, strip: string): void {
    const at = strip ? this.paneOf(strip) : null, top = at ? at.top + 1 : 0, foot = at ? at.top + at.h : this.plotH, q = this.#aim = { x: clamp(x, 0, this.plotW - 1), y: clamp(at ? y : y - AIM_UP, top, foot - 1) }; this.pointer = { ...q, region: at ? 'strip' : 'plot', touch: true, alt: false };
    this.#aims(true); this.tools?.move(q.x, q.y, false, false); this.invalidateOver();
  }
  /** While a finger aims, what stands about it makes room: the strips' keys, which would cover the magnet's words, and the tools' own. */
  #aims(on: boolean): void { this.root.classList.toggle('aiming', on); this.tools?.aim?.(on); }
  /**
   * What is under the aim, larger, in a glass beside it: the chart and what is drawn over it. On the left where there is room (most hands come from the right), and low enough to leave the magnet's word over the aim free.
   * For a strip it stands over it, above that word: the finger lies on the place itself, and beside it the glass would lie on the strip's line.
   */
  #paintLoupe(ctx: CanvasRenderingContext2D, p: Palette, q: { x: number; y: number }): void {
    const R = 44, near = 2.2, on = this.paneAt(q.y), x = on ? clamp(q.x, R + 4, this.plotW - R - 4) : q.x + (q.x - 2 * R - 34 >= 0 ? -1 : 1) * (R + 34), y = on ? Math.max(R + 4, Math.min(on.top - 8, q.y - 58) - R) : clamp(q.y + 26, R + 4, this.plotH - R - 4), k = this.base.width / this.#w, half = R / near;
    ctx.save(); ctx.beginPath(); ctx.arc(x, y, R, 0, 2 * Math.PI); ctx.clip(); ctx.fillStyle = p.bg; ctx.fillRect(x - R, y - R, 2 * R, 2 * R);
    for (const c of [this.base, this.over]) ctx.drawImage(c, (q.x - half) * k, (q.y - half) * k, 2 * half * k, 2 * half * k, x - R, y - R, 2 * R, 2 * R);
    ctx.restore(); ctx.strokeStyle = p.text; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x, y, R, 0, 2 * Math.PI); ctx.stroke();
  }

  /** Whether a place lies right of today, where a guest has room. */
  #ahead(x: number): boolean { return !!this.#guest?.ahead && x < this.plotW && this.view.tOf(x, this.plotW) >= this.days.from + this.days.n * DAY; }
  /** The pointer held in the strip at a height and right of today, however far the hand strays. */
  #within(y: number): void { const q = this.pointer, i = this.strips.findIndex(s => s === this.stripAt(y)); if (!q || i < 0) return; const top = this.stripTop(i), first = this.view.xOf(this.days.from + (this.days.n + 0.5) * DAY, this.plotW); this.pointer = { ...q, region: 'strip', x: Math.min(Math.max(q.x, first), this.plotW - 1), y: clamp(q.y, top + 1, top + this.stripTall(i) - 1) }; }
  #at(e: { clientX: number; clientY: number }): { x: number; y: number } { const b = this.over.getBoundingClientRect(); return { x: e.clientX - b.left, y: e.clientY - b.top }; }
  /** The price told of while the mouse is on its scale. */
  #priced: number | null = null;
  #tellPrice(on: boolean): void { const q = this.pointer, at = on && q && this.flat === 0 && this.days.n > 0 && (q.region === 'ladder' || q.region === 'axis') && q.y > 0 && q.y < this.plotH ? q.y : null; if (at === null && this.#priced === null) return; this.#priced = at === null ? null : this.view.pOf(at, this.plotH); this.onPrice(this.#priced, at ?? 0); }
  #point(e: PointerEvent): void { const { x, y } = this.#at(e), touch = e.pointerType === 'touch'; this.pointer = { x, y, region: this.regionAt(x, y, touch && !this.tools?.cursor()), touch, alt: e.altKey, more: e.ctrlKey || e.metaKey || e.shiftKey }; }

  #listen(): void {
    const over = this.over, held = new Map<number, { x: number; y: number }>(), still = (): void => { /* no finger is waited for */ };
    type Hand = { mode: 'pan' | 'price' | 'time' | 'tool' | 'band' | 'pull' | 'aim' | 'read' | 'guest' | 'edge' | 'none'; region: Region; x: number; y: number; /** When it landed, by the browser's clock. */ at: number; moved: boolean; /** What it means once it has lain still for `HOLD_MS`, that it was taken to have done so, and that it has gone on since it landed; whether it would aim, and how to undo what it showed. */ rest?: () => void; rested?: boolean; went?: boolean; aims?: boolean; back?: () => void; from: number; line?: ChartLine; by?: number; /** Whose own thing is held. */ hands?: ChartHands; /** A strip's edge held: which strip, how far off the edge the hand is, and where the strip ends. */ edge?: { id: string; off: number; end: number; share: number } };
    let hand: Hand | null = null, pinch: { d: number; x: number; span: number; t: number } | null = null, speed = { v: 0, at: 0 }, drew = -Infinity, aiming: () => void = still, aimsIn = '';
    // The day a finger chose, by a tap or by being held on the chart: it stays shown when the finger is gone, until the next touch.
    let kept: { x: number; y: number } | null = null;
    // The right button (Ctrl and a click on a Mac): dragged it zooms, let go where it was pressed it opens the menu.
    let right: { id: number; region: Region; x: number; y: number; zoom: ZoomPress; moved: boolean } | null = null;
    const v = this.view, unaim = (): void => { aiming(); aiming = still; if (this.#aim) this.#aims(false); this.#aim = null; };
    // A page at work can take a finger for one that lay still, or miss one that did (`onceAwakeFor`): when it goes on or lifts, its own times say which it was.
    const rest = (h: Hand): void => { h.moved = h.rested = true; h.rest!(); }, long = (h: Hand, e: { readonly timeStamp: number }): boolean => e.timeStamp - h.at >= HOLD_MS;
    const unrest = (h: Hand): void => { if (h.mode === 'guest') { if (!h.back) return; h.back(); } else { if (h.mode === 'aim') { unaim(); this.tools?.leave(); } h.mode = 'pan'; } h.moved = h.rested = false; };
    // The tool may have been put away since it landed.
    const aims = (h: Hand): boolean => h.aims === true && this.tools?.cursor() === 'crosshair';
    // What a hand has hold of goes back: a second finger is down, to zoom, or the view is left.
    const lose = (): void => { if (hand?.mode === 'tool') this.tools?.cancel(); else if (hand?.mode === 'guest') { hand.hands!.drop(); this.#leads = null; } else if (hand?.mode === 'pull' && hand.moved) this.onPull(hand.line!.id, hand.by!, true); hand = null; unaim(); };
    this.#lose = () => { lose(); held.clear(); pinch = right = kept = null; this.#dragging = false; };
    // It goes on: when, says the first of the moves merged into this one that went anywhere (a browser that does not tell them apart leaves what is shown to stand).
    const goes = (h: Hand, e: PointerEvent): void => {
      h.went = true; const first = merged(e).find(one => { const at = this.#at(one); return Math.hypot(at.x - h.x, at.y - h.y) >= SLOP; });
      if (h.rested) { if (!long(h, first ?? e)) unrest(h); } else if (!h.moved && first && long(h, first)) { aiming(); rest(h); }
    };
    over.addEventListener('pointerdown', e => {
      if ((e.button === 2 || macMenuClick(e, macPointer())) && !held.size && !right) {
        this.#stop(); this.#point(e); const { x, y, region } = this.pointer!; right = { id: e.pointerId, region, x, y, moved: false, zoom: zoomPress(v, x, y, this.#still(x, y, region), { time: region !== 'axis' && region !== 'ladder', price: region !== 'strip' && region !== 'foot' }, this.auto) };
        try { over.setPointerCapture(e.pointerId); } catch { /* gone already */ } over.focus({ preventScroll: true }); this.#line = null; this.#dragging = true; this.#edge = -1; this.#tellPrice(false); this.invalidateOver(); return;
      }
      if (e.button > 0 || right) return;
      // The first finger on the page: one still counted here went without a word.
      if (e.pointerType === 'touch' && e.isPrimary && held.size) this.#lose();
      this.#stop(); this.#point(e); const q = this.pointer!; held.set(e.pointerId, { x: q.x, y: q.y }); try { over.setPointerCapture(e.pointerId); } catch { /* gone already */ }
      over.focus({ preventScroll: true });
      if (held.size === 2) {
        const [a, b] = [...held.values()] as [{ x: number; y: number }, { x: number; y: number }], x = (a.x + b.x) / 2;
        lose(); this.#dragging = true; this.#tellPrice(false); pinch = { d: Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), x, span: v.t1 - v.t0, t: v.tOf(x, this.plotW) }; return;
      }
      // Right of today a strip is as low as a finger is wide, and what a finger does there is point: its edges are taken by what is right on them.
      const edge = this.tools?.cursor() ? -1 : this.edgeAt(q.x, q.y, q.touch && !this.#ahead(q.x));
      if (edge >= 0) { const top = this.stripTop(edge); this.#edge = edge; hand = { mode: 'edge', region: q.region, x: q.x, y: q.y, at: e.timeStamp, moved: false, from: 0, edge: { id: this.strips[edge]!.id, off: q.y - top, end: top + this.stripTall(edge), share: 0 } }; this.#showCursor(); this.invalidateOver(); return; }
      const under = q.region === 'axis' ? this.tagAt(q.y) : q.region === 'plot' && !q.touch && !this.tools?.cursor() && !this.#guest?.owns?.() ? this.lineUnder(q.x, q.y) : null, pull = pulls(under) ? under : null;
      const hands = this.tools?.cursor() ? undefined : [this.bells, this.#guest].find(g => g?.grab(q.x, q.y, q.touch)) ?? undefined, mode: Hand['mode'] = hands ? 'guest' : q.region === 'axis' ? (pull ? 'pull' : q.touch && q.y >= this.plotH ? 'none' : 'price') : q.region === 'foot' ? 'time' : q.region === 'ladder' ? 'band' : this.#drawable(q) && this.tools?.down(q.x, q.y, q.touch) ? 'tool' : 'pan';
      hand = { mode, region: q.region, x: q.x, y: q.y, at: e.timeStamp, moved: false, from: v.pOf(q.y, this.plotH), ...(pull ? { line: pull, by: pull.by } : {}), ...(hands ? { hands } : {}) }; speed = { v: 0, at: performance.now() };
      // A finger on the coins' column is told of the price there, as a mouse is; one that goes along it pulls out a band.
      if (q.touch && mode === 'band') this.#tellPrice(true);
      // A finger held still with a tool in hand aims; one that moves on moves the chart, one that lifts places the point where it was.
      const h = hand; if (q.touch && mode === 'pan' && this.tools?.cursor() === 'crosshair' && this.#drawable(q)) { aimsIn = q.region === 'strip' ? this.stripAt(q.y)?.id ?? '' : ''; h.aims = true; }
      // Without a tool a finger held still takes hold of the days: it leads through them, as a mouse does, where one that moves at once moves the chart.
      if (q.touch && mode === 'pan') h.rest = () => { if (aims(h)) { h.mode = 'aim'; this.#aimAt(h.x, h.y, aimsIn); } else { h.mode = 'read'; this.invalidateOver(); } };
      // What the guest has under a finger shows as soon as it rests there: a second one may still be on its way, to zoom.
      else if (q.touch && mode === 'guest') h.rest = () => { h.back = h.hands!.keeps?.(); h.hands!.pull(h.x, h.y); this.invalidate(); };
      if (h.rest) { unaim(); aiming = onceAwakeFor(HOLD_MS, () => { if (hand === h && !h.moved && held.size === 1) rest(h); }); }
      this.invalidateOver();
    });
    over.addEventListener('pointermove', e => {
      if (right?.id === e.pointerId) {
        // The pointer shown stays on the place pressed, which stands still: the day the page tells of is that one all the way.
        const at = this.#at(e); if (!(right.moved = travelled(right.moved, right, at))) return;
        dragZoom(v, right.zoom, at, this.plotW, this.plotH, f => this.#allowed(f), this.#top); if (right.zoom.held) this.#take(); this.#hold(); this.#changedView(); return;
      }
      this.#point(e); if (hand?.mode === 'guest' && hand.region === 'strip' && hand.hands !== this.bells) this.#within(hand.y); const q = this.pointer!, was = held.get(e.pointerId), pw = this.plotW, ph = this.plotH;
      if (was) held.set(e.pointerId, { x: q.x, y: q.y });
      if (pinch && held.size >= 2) {
        const [a, b] = [...held.values()] as [{ x: number; y: number }, { x: number; y: number }], x = (a.x + b.x) / 2, span = clamp(pinch.span * pinch.d / Math.max(24, Math.hypot(a.x - b.x, a.y - b.y)), SPAN_LEAST * DAY, SPAN_MOST * DAY);
        v.t0 = pinch.t - x / pw * span; v.t1 = v.t0 + span; this.#hold(); this.#changedView(); return;
      }
      if (hand && was) {
        const far = Math.hypot(q.x - hand.x, q.y - hand.y) >= (q.touch ? SLOP : 3); if (far && hand.rest && !hand.went) goes(hand, e); if (!hand.moved && !far) return;
        if (hand.mode === 'edge') { const g = hand.edge!; hand.moved = true; g.share = clamp((g.end - (q.y - g.off)) / this.#h, 0.03, 0.9); this.onTall(g.id, g.share, false); this.invalidate(); return; }
        if (hand.mode === 'aim' && !aims(hand)) { unaim(); hand.mode = 'read'; }
        if (hand.mode === 'aim') { this.#aimAt(q.x, q.y, aimsIn); return; }
        // A finger that goes up or down in a strip reads it, row by row: nothing moves for it.
        if (!hand.moved && q.touch && hand.mode === 'pan' && hand.region === 'strip' && Math.abs(q.y - hand.y) > Math.abs(q.x - hand.x)) { hand.mode = 'read'; hand.moved = true; }
        if (hand.mode === 'read') { this.invalidateOver(); return; }
        // A line taken hold of in the plot is pulled by a hand that goes up or down; one that goes along moves the chart.
        if (!hand.moved && hand.mode === 'pan' && hand.line && Math.abs(q.y - hand.y) > 1.5 * Math.abs(q.x - hand.x)) hand.mode = 'pull';
        hand.moved = this.#dragging = true; this.#tellPrice(false); this.#line = hand.mode === 'pull' ? hand.line!.id : null; const dx = q.x - was.x, dy = q.y - was.y;
        if (hand.mode === 'tool') { this.tools!.move(q.x, q.y, q.alt, q.touch); this.invalidate(); return; }
        if (hand.mode === 'guest') { hand.hands!.pull(q.x, q.y); this.#leads = hand.hands !== this.bells && q.x - hand.x >= 8 ? { x: q.x, y: q.y } : null; this.#along(); this.invalidate(); return; }
        if (hand.mode === 'pan') {
          // A strip has a scale of its own: a hand in one moves through the time alone, never the prices over it.
          v.pan(dx, 0, pw, ph); const prices = hand.region !== 'strip'; if (prices && !this.auto) { this.#take(); v.pan(0, dy, pw, ph); }
          // A hand that means up or down takes the prices off the candles' lead.
          else if (prices && Math.abs(q.y - hand.y) > 46 && Math.abs(q.y - hand.y) > 2 * Math.abs(q.x - hand.x)) this.#take();
          const now = performance.now(); speed = { v: 0.6 * speed.v + 0.4 * dx / Math.max(1, now - speed.at), at: now };
        } else if (hand.mode === 'price') this.#zoomPrices(Math.exp(dy * 0.006), ph / 2);
        else if (hand.mode === 'time') v.zoomTime(this.#allowed(Math.exp(-dx * 0.005)), pw, pw);
        else if (hand.mode === 'band') { const p = v.pOf(clamp(q.y, 0, ph), ph); this.onBand(Math.min(hand.from, p), Math.max(hand.from, p), false); return; }
        else if (hand.mode === 'pull') { this.onPull(hand.line!.id, pulledTo(v, q.y, ph, { from: hand.from, by: hand.by!, home: hand.line!.home }), false); return; }
        this.#hold(); this.#changedView(); return;
      }
      if (this.#drawable(q)) this.tools?.move(q.x, q.y, q.alt, q.touch); else this.tools?.leave();
      this.#line = q.region === 'plot' && !q.touch && !this.tools?.cursor() ? this.lineUnder(q.x, q.y)?.id ?? null : null;
      this.#edge = q.touch || this.tools?.cursor() ? -1 : this.edgeAt(q.x, q.y); this.#showCursor(); this.#tellPrice(true); this.invalidateOver();
    });
    const end = (e: PointerEvent, taken: boolean): void => {
      if (right?.id === e.pointerId) {
        const { moved, region } = right; right = null; this.#dragging = false; this.#point(e); this.invalidate();
        // Windows asks for the browser's menu only now, and wherever the pointer is, over ours too; a Mac did at the press.
        const stop = (m: Event): void => { m.preventDefault(); m.stopPropagation(); }; window.addEventListener('contextmenu', stop, true); window.setTimeout(() => window.removeEventListener('contextmenu', stop, true), 300);
        if (!taken && !moved) this.onMenu(e, region); return;
      }
      // One that went down elsewhere is none of the chart's.
      if (!held.delete(e.pointerId)) return; const h = hand, aim = this.#aim, before = kept; if (h?.mode === 'aim' && !aims(h)) h.mode = 'read'; kept = null; unaim(); if (held.size < 2) pinch = null; if (held.size) return; this.#dragging = false;
      hand = null; if (!h) { if (e.pointerType === 'touch') this.pointer = null; this.invalidateOver(); return; }
      // With a tool in hand the point goes where the finger was, however long it lay there without being shown where it aims.
      const at = this.#at(e); if (Math.hypot(at.x - h.x, at.y - h.y) < SLOP) { if (h.rested && !long(h, e)) unrest(h); else if (h.rest && !h.moved && !taken && long(h, e) && !aims(h)) rest(h); }
      // Lifted elsewhere with no move told of: no tap.
      else if (e.pointerType === 'touch' && h.mode !== 'edge') h.moved = true;
      this.#point(e); const q = this.pointer!, p = v.pOf(clamp(q.y, 0, this.plotH), this.plotH);
      if (h.mode === 'edge') { if (h.moved) this.onTall(h.edge!.id, h.edge!.share, true); else if (!taken) this.onTall(h.edge!.id, null, true); this.#edge = -1; if (q.touch) this.pointer = null; }
      else if (h.mode === 'guest') { h.hands!.drop(); this.#leads = null; if (!taken && !h.moved) h.hands!.click(q.x, q.y, q.touch); if (q.touch) this.pointer = null; }
      else if (h.mode === 'aim') { if (!taken && aim && this.tools?.click(aim.x, aim.y, false, true)) drew = performance.now(); this.tools?.leave(); this.pointer = null; }
      else if (h.mode === 'pull' && h.moved) this.onPull(h.line!.id, pulledTo(v, q.y, this.plotH, { from: h.from, by: h.by!, home: h.line!.home }), true);
      else if (taken) { if (h.mode === 'tool') this.tools?.cancel(); }
      else if (h.mode === 'read') kept = { x: q.x, y: q.y };
      else if (h.mode === 'tool' && h.moved) this.tools?.up();
      else if (h.mode === 'band' && h.moved) this.onBand(Math.min(h.from, p), Math.max(h.from, p), true);
      else if (!h.moved) { if (h.mode === 'tool') this.tools?.up(); const mine = this.#drawable(q) && this.tools?.click(q.x, q.y, q.alt, q.touch); if (mine || (!this.tools?.cursor() && (this.bells?.click(q.x, q.y, q.touch) || this.#guest?.click(q.x, q.y, q.touch, before, q.more)))) drew = performance.now(); else { const again = q.touch && before && Math.hypot(before.x - q.x, before.y - q.y) < 28 ? before : null; this.onClick(q.x, q.y, q.region, again); if (q.touch && h.mode === 'pan' && !again) kept = { x: q.x, y: q.y }; } }
      else if (h.mode === 'pan' && Math.abs(speed.v) > 0.25 && performance.now() - speed.at < 60 && !reducedMotion()) this.#fling(speed.v);
      // What a finger was told of a price stays until the next touch, wherever that is.
      if (q.touch && h.mode === 'band') {
        if (h.moved || taken) this.#tellPrice(false);
        else { kept = { x: q.x, y: q.y }; document.addEventListener('pointerdown', () => { kept = null; this.letGo(); }, { capture: true, once: true }); }
      }
      this.invalidate();
    };
    // What a finger was told of goes when it touches anything else: a menu that opens has nothing lying over it.
    document.addEventListener('pointerdown', e => { if (e.target === over) return; if (kept) { kept = null; this.letGo(); } this.#guest?.untap?.(); }, { capture: true, passive: true, signal: this.#off.signal });
    over.addEventListener('pointerup', e => end(e, false));
    over.addEventListener('pointercancel', e => end(e, true));
    // After a lift or a cancel this finds no hand.
    over.addEventListener('lostpointercapture', e => end(e, true));
    over.addEventListener('pointerleave', e => { if (held.size || right || (kept && e.pointerType === 'touch')) return; const q = this.pointer; this.#gone(); if (q && e.pointerType !== 'touch' && e.relatedTarget && this.#legend?.contains(e.relatedTarget as Node)) { this.#unask(); this.pointer = { ...q, aside: true }; } });
    over.addEventListener('wheel', e => {
      e.preventDefault(); const { x, y } = this.#at(e), region = this.regionAt(x, y);
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY) && !e.shiftKey) { this.#stop(); v.pan(-clamp(e.deltaX * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 200 : 1), -240, 240), 0, this.plotW, this.plotH); this.#hold(); this.#changedView(); return; }
      // With Shift some browsers turn the wheel sideways. The coins' column beside the plot has the prices' scale, as the profile beside the live map has.
      const by = Math.log(wheelFactor(e.deltaY || e.deltaX, e.deltaMode, this.plotH)); if (by) this.#wheel(by, this.led ? ['time'] : wheelAxes(region === 'plot' ? 'plot' : region === 'axis' || region === 'ladder' ? 'scale' : 'time', e.shiftKey), x, y, region);
    }, { passive: false });
    over.addEventListener('dblclick', e => { const { x, y } = this.#at(e), region = this.regionAt(x, y); if (this.edgeAt(x, y) >= 0 && !this.tools?.cursor()) return;
      // A line that was pulled goes back, by itself, by its tag, or by what it left in its place.
      const mine = region === 'axis' ? this.tagAt(y) : region === 'plot' && !this.tools?.cursor() ? this.lineUnder(x, y) : null; if (mine && (mine.ghost || mine.by !== mine.home)) { this.onHome(mine.id); return; }
      if (region === 'axis') this.follow(); else if (performance.now() - drew > 700 && this.tools?.cursor() !== 'crosshair') this.fit(); });
    over.addEventListener('contextmenu', e => { if (this.#aim || right) { e.preventDefault(); return; } const { x, y } = this.#at(e); this.onMenu(e, this.regionAt(x, y)); });
  }
  /** The colour of a rising or a falling candle's body, as the chart draws it. */
  bodyInk(up: boolean): string { return this.host.candles().ink(up).body; }
  #showCursor(): void {
    const q = this.pointer; if (!q) return;
    const own = this.tools?.cursor() ? '' : this.bells?.cursor(q.x, q.y) || this.#guest?.cursor(q.x, q.y) || '', c = this.#edge >= 0 ? 'row-resize' : own ? own : q.region === 'axis' ? (pulls(this.tagAt(q.y)) ? 'grab' : 'ns-resize') : q.region === 'foot' ? 'ew-resize' : q.region === 'ladder' ? 'row-resize' : (this.#drawable(q) && this.tools?.cursor()) || (q.region === 'plot' && this.#line ? (this.#line.endsWith(GHOST) ? 'pointer' : pulls(this.lines.find(l => l.id === this.#line) ?? null) ? 'grab' : '') : '') || 'default';
    if (this.over.style.cursor !== c) this.over.style.cursor = c;
  }
  /** Where the hand is that leads a place of the guest's to the right, while it does. */
  #leads: { readonly x: number; readonly y: number } | null = null;
  /** Led to the plot's right end, the chart goes along under the hand, faster the further out that is, and comes to rest with the last day a place can be led to in sight. Where the days there are would leave the plot, it takes in more days instead. */
  #along(): void {
    if (this.#move || !this.#pace()) return; const id = ++this.#moving; let last = performance.now();
    this.#move = { id, until: now => {
      const pace = this.#pace(), q = this.#leads; if (!pace || !q) return false; const v = this.view, step = pace * clamp(now - last, 0, 40) * (v.t1 - v.t0) / this.plotW, to = v.t0 + step; last = now;
      v.t0 = to; v.t1 += step; this.#hold(); v.t1 += to - v.t0; this.guest?.pull(q.x, q.y); this.onView(); return true;
    } };
    this.invalidate();
  }
  /** How fast it goes along just now (px a millisecond); 0 where the hand is not at the end, or that day is in sight. */
  #pace(): number {
    const q = this.#leads, last = this.#guest?.last ?? null, pw = this.plotW; if (!q || last === null) return 0;
    const out = clamp((q.x - pw + Math.max(10, (this.bells?.room ?? 0) - 2)) / 45, 0, 1), left = this.view.xOf(last + DAY / 2, pw) - (pw - this.leadRoom - 4); return out > 0 && left > 0.5 ? Math.min(0.015 + 0.35 * out * out, 0.02 + left / 600) : 0;
  }
  /** Let go while moving: the chart runs on and comes to rest. */
  #fling(v0: number): void {
    let v = clamp(v0, -6, 6), last = performance.now(); const id = ++this.#moving;
    this.#move = { id, until: now => { const dt = Math.min(40, now - last); last = now; this.view.pan(v * dt, 0, this.plotW, this.plotH); v *= Math.exp(-dt / 220); this.#hold(); this.onView(); return Math.abs(v) > 0.02; } };
    this.invalidate();
  }
}

const line = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };
/** A reading by day as its places in a strip: of the days in view and one beyond each side, no more of them than the screen can show. */
export function traceOf(r: StripRoom, read: (day: number) => number, y: (v: number) => number): { xs: number[]; ys: number[] } {
  const { view: v, days, plotW: pw } = r, step = Math.max(1, Math.floor(0.8 * (v.t1 - v.t0) / DAY / pw)), a = clamp(Math.floor((v.t0 - days.from) / DAY) - step, 0, days.n), b = clamp(Math.ceil((v.t1 - days.from) / DAY) + step, 0, days.n), xs: number[] = [], ys: number[] = [];
  for (let d = a - a % step; d < b; d += step) { const q = y(read(d)); if (Number.isFinite(q)) { xs.push(v.xOf(days.from + (d + 0.5) * DAY, pw)); ys.push(q); } } return { xs, ys };
}

const RAMPS = new Map<string, Uint8ClampedArray>();
/**
 * The coins' colour in profit or at a loss, by strength (0 to 255): from nothing to the hue itself at two thirds, then toward the page's far end
 * (light on a dark page, deep on a light one).
 */
function coinRamp(loss: boolean, dark: boolean): Uint8ClampedArray {
  const key = `${loss}|${dark}`, had = RAMPS.get(key); if (had) return had;
  const [rgb, far] = (loss ? [[147, 51, 234], dark ? [240, 205, 255] : [82, 6, 158]] : [[13, 148, 136], dark ? [178, 245, 234] : [0, 84, 77]]) as [number[], number[]], ramp = new Uint8ClampedArray(256 * 4);
  for (let k = 0; k < 256; k++) { const s = k / 255, m = clamp((s - 0.62) / 0.38, 0, 1); for (let c = 0; c < 3; c++) ramp[4 * k + c] = rgb[c]! + (far[c]! - rgb[c]!) * m; ramp[4 * k + 3] = 255 * Math.min(1, s / 0.62) * (dark ? 0.9 : 0.72 + 0.22 * m); }
  RAMPS.set(key, ramp); return ramp;
}

/**
 * The holder map as two pictures, one in the hue of a profit and one in that of a loss: a pixel a week and price step, as strong as the share of
 * all coins then that last moved there (on a scale that lets a hundredth of the largest still be seen).
 */
export function holderImages(cost: CostMap, who: Holders, dark: boolean): { profit: HTMLCanvasElement; loss: HTMLCanvasElement } {
  const { cols, rows } = cost, level = new Uint8Array(cols * rows);
  for (let c = 0; c < cols; c++) {
    let all = 0; for (let r = 0; r < rows; r++) all += cost.coins(c, r, who);
    if (all > 0) for (let r = 0; r < rows; r++) { const share = cost.coins(c, r, who) / all; if (share > 1e-5) level[(rows - 1 - r) * cols + c] = Math.min(255, Math.round(255 * Math.min(1, (share / 0.035) ** 0.42))); }
  }
  const picture = (loss: boolean): HTMLCanvasElement => {
    const image = document.createElement('canvas'); image.width = cols; image.height = rows; const g = image.getContext('2d')!, px = g.createImageData(cols, rows), out = px.data, ramp = coinRamp(loss, dark);
    // An empty step keeps the hue without its strength, so that smoothing never pulls black into an edge.
    for (let i = 0; i < level.length; i++) { const k = 4 * level[i]!; out[4 * i] = ramp[k]!; out[4 * i + 1] = ramp[k + 1]!; out[4 * i + 2] = ramp[k + 2]!; out[4 * i + 3] = ramp[k + 3]!; }
    g.putImageData(px, 0, 0); return image;
  };
  return { profit: picture(false), loss: picture(true) };
}
