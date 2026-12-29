import { t } from '../i18n.ts';
import type { Palette } from '../theme.ts';
import { HoverCard } from '../hovercard.ts';
import { ScriptHost, type WorkerLike } from '../script/host.ts';
import type { ScriptRecord, OptionValue } from '../script/records.ts';
import { SCRIPT_API } from '../script/records.ts';
import type { Analysis } from '../script/lang/analysis.ts';
import { dailyWith } from '../script/lang/index.ts';
import type { ScriptError } from '../script/lang/lexer.ts';
import type { PlotOut, ScriptResult, ScriptTable, Warning } from '../script/protocol.ts';
import { btcOnly, COMPASS_NAMES, MACRO_FIGURES, readsLive, type DailyRef } from '../script/daily.ts';
import { drawTags, layoutTags, paintPlot, plotColorAt, scaleIdOf, scalesOf, shortNumber, visibleRange, type Frame, type Scale, type TagAsk } from '../script/paint.ts';
import { MARK_SLOP, MARK_SLOP_TOUCH, markLines, markNearest, markText, type DrawnMark } from '../script/marks.ts';
import { groupOf, thinned, timesEach } from '../script/thin.ts';
import type { ScriptBarsState } from '../script/bars.ts';
import { errorText } from '../script/messages.ts';
import type { ScriptsHost, ScriptsPanelState } from '../script/panel-state.ts';
import { buildScriptsPanel, panelClosed, refreshStatuses } from '../script/panel.ts';
import { dressAbout, toggleAbout, type NotesHost } from '../script/about-box.ts';
import { inPane, tableButtonWords, tableElement, tablePanelWidth } from '../script/table.ts';
import { compactBar } from '../device.ts';
import { setTip } from '../tip.ts';
import { togglePanel, type Panel } from '../ui.ts';
import type { ScriptKeys } from './script-rows.ts';
import { safeColor } from '../script/lang/colors.ts';
import { DAY, type Days } from './candles.ts';
import type { ChartLine, ChartScripts, ChartStrip, MacroChart, Pointer, ScriptRoom, StripRoom } from './chart.ts';
import { hasFor, indicator } from './catalog.ts';
import { macroPrice } from './dates.ts';
import { loadPrices, newerDays } from './load.ts';
import { knownDay, standing } from './math.ts';
import { inputsOf, lacking, mainOf, mainScale, onTheseDays, ownerOf, priceLines, seriesOf, stripId, upTo } from './script-days.ts';
import { isCoin, type Coin } from './state.ts';
import type { MacroPage } from './page.ts';

/** The person's scripts, kept once for both views: whether one runs in this view (`macro`) is a switch of its own beside the live one's (`on`). */
export interface ScriptShelf extends NotesHost {
  readonly records: readonly ScriptRecord[];
  setRecords(list: ScriptRecord[]): boolean;
  analysisOf(r: ScriptRecord): Analysis | ScriptError;
  /** Told when they were changed, in either view. */
  tell(f: () => void): void;
  /** The Scripts panels of the page: one that writes an explanation writes it in the others' open texts too. */
  readonly editors: ScriptsPanelState[];
}
const spawn = (): WorkerLike => new Worker(new URL('../script/script.worker.ts', import.meta.url), { type: 'module' }) as unknown as WorkerLike;

/** How long a first run waits for histories on their way (ms): then it runs without them, and again when they are there. */
const PATIENCE = 4000;
/** The least time between two runs (ms): Replay moves by many days a second. */
const APART = 100;
/** How old another coin's newest days may be before they are asked for again (ms). */
const COIN_AGE = 5 * 60_000;

/** What a script answered, for which days, and of which text. */
interface Held { readonly result: ScriptResult; readonly n: number; readonly source: string; readonly options: string; readonly notes: readonly Warning[]; readonly cut: { n: number; ran: Ok } | null }
type Ok = Extract<ScriptResult, { ok: true }>;
/** A script in the legend or in a strip, as it stands on a day. */
export interface ScriptRow { readonly id: string; readonly name: string; readonly colors: readonly string[]; readonly value: string; readonly state: 'ok' | 'runs' | 'error'; readonly table: ScriptTable | null; /** Its table is folded away. */ readonly folded: boolean; readonly strip: boolean }

/**
 * The person's own scripts on this chart: over the price, or in a strip under it. They run on days, on the days the chart is cut at in a replay, in a
 * worker of this view's own, and read this view's indicators and other coins' days beside the candles.
 */
export class MacroScripts implements ChartScripts, ScriptsHost {
  readonly #host = new ScriptHost({ spawn });
  readonly #card = new HoverCard();
  #held = new Map<string, Held>(); #seen: readonly unknown[] = []; #busy = false; #timer = 0; #began = 0; #took = 0; #waits = 0; #coin = '';
  #coins = new Map<Coin, { days: Days | null; at: number; busy: boolean }>();
  #marks: DrawnMark[] = []; #colors: { of: readonly unknown[]; by: Map<number, string> } = { of: [], by: new Map() };
  constructor(private page: MacroPage, private shelf: ScriptShelf) { shelf.editors.push(this.#ui); shelf.tell(() => { this.#mine = null; if (page.shown) page.refresh(); this.#changed(); }); }
  /** Told when a script was switched, changed or has run: the bar's lamp follows. */
  onChange: () => void = () => {};
  #changed(): void { if (this.#panel && !this.#ui.editing) refreshStatuses(this, this.#panel.body); this.onChange(); }

  // ---- which ones ------------------------------------------------------------------------------------------------------------------

  /** Those switched on in this view. None while the course has the chart: it shows what it tells of, and nothing else. */
  get on(): readonly ScriptRecord[] { return this.page.course.running ? [] : this.shelf.records.filter(r => r.macro); }
  #read(r: ScriptRecord): Analysis | null { const a = this.shelf.analysisOf(r); return 'program' in a ? a : null; }
  #below(r: ScriptRecord): boolean { return inPane(r.place, this.#read(r)); }

  /** How often what they answered has changed: a picture of the chart made before is made again (`MacroPage.contents`). */
  stamp = 0;

  // ---- running them ----------------------------------------------------------------------------------------------------------------

  /** Whatever they are made from may have changed: run them again where it has, as soon as is due. */
  refresh(): void {
    const { page } = this, days = page.days, on = this.on; if (page.coin !== this.#coin) { this.#coin = page.coin; this.#held.clear(); this.#seen = []; this.#waits = 0; }
    for (const id of this.#held.keys()) if (!on.some(r => r.id === id)) this.#held.delete(id);
    if (!on.length || !page.shown || !days.n) { this.#host.dropUnsent(); this.#seen = []; return; }
    const refs = new Map<string, DailyRef>(); for (const r of on) { const a = this.#read(r); if (a) for (const [key, ref] of dailyWith(a, r.options)) refs.set(key, ref); }
    const { found, coming } = this.#histories(refs), p = page.palette, last = days.n - 1, seen = [page.coin, days.n, days.from, days.c[last], days.h[last], days.l[last], days.v[last], page.fresh, p.bg, p.text, p.candleUp, p.candleDown, ...on.flatMap(r => [r.id, r.source, r.api, JSON.stringify(r.options)]), ...found.values()];
    if (seen.length === this.#seen.length && seen.every((x, i) => Object.is(x, this.#seen[i]))) return;
    const now = performance.now(); if (coming && !this.#waits) this.#waits = now; if (!coming) this.#waits = 0;
    if (this.#busy && !this.#host.loading) return;
    const wait = Math.max(coming ? this.#waits + PATIENCE - now : 0, this.#began + Math.max(APART, 2 * this.#took) - now); if (wait > 0) { this.#later(wait); return; }
    this.#seen = seen; void this.#run(on, found);
  }
  #later(ms: number): void { window.clearTimeout(this.#timer); this.#timer = window.setTimeout(() => { this.#timer = 0; if (this.page.shown) this.refresh(); }, ms + 5); }

  async #run(on: readonly ScriptRecord[], found: ReadonlyMap<string, ArrayLike<number> | null>): Promise<void> {
    const { page } = this, { coin, days, allDays: whole, palette: p } = page, n = days.n, notes = new Map<string, Warning[]>(), jobs: { id: string; source: string; options: Record<string, OptionValue>; api: number }[] = [];
    const keep = (r: { id: string; source: string; options: Record<string, OptionValue> }, result: ScriptResult): void => { this.#held.set(r.id, { result, n, source: r.source, options: JSON.stringify(r.options), notes: notes.get(r.id) ?? [], cut: null }); };
    for (const r of on) {
      const a = this.shelf.analysisOf(r); if (r.api > SCRIPT_API) { keep(r, { id: r.id, ok: false, error: { code: 'newer-api', line: 0, col: 0 } }); continue; } if (!('program' in a)) { keep(r, { id: r.id, ok: false, error: a }); continue; }
      notes.set(r.id, [...lacking(dailyWith(a, r.options), ref => this.#has(ref)).map(detail => ({ code: 'macro-btc', detail })), ...(readsLive(a) ? [{ code: 'macro-flow' }] : []), ...[...a.read].filter(name => !(name in r.options)).map(detail => ({ code: 'unset-option', detail }))]);
      jobs.push({ id: r.id, source: r.source, options: r.options, api: r.api });
    }
    if (!jobs.length) { this.stamp++; page.refresh(); this.#changed(); return; }
    this.#busy = true; this.#began = performance.now();
    const theme = { dark: p.dark, background: p.bg, text: p.text, up: p.candleUp, down: p.candleDown }, { results, ms } = await this.#host.run(jobs, inputsOf({ days: whole, n, coin, now: Date.now(), theme, traded: isCoin(coin) }, found)); this.#busy = false; if (ms) this.#took = ms;
    // Of another coin, or while the worker was given a newer run: nothing of it is shown.
    if (coin === page.coin) for (const result of results) { const job = jobs.find(j => j.id === result.id); if (job) keep(job, result); }
    this.stamp++; if (page.shown) page.refresh(); this.#changed();
  }

  // ---- the histories they read -----------------------------------------------------------------------------------------------------

  #has(ref: DailyRef): boolean { if (ref.of === 'coin' || this.page.coin === 'BTC') return true; const i = indicator(ownerOf(ref.name)); return !!i && !btcOnly(ref.name) && hasFor(i, this.page.coin); }
  /** Each history by its key, null where this coin has none or it is not here yet; and whether one of them is still on its way. */
  #histories(refs: ReadonlyMap<string, DailyRef>): { found: Map<string, ArrayLike<number> | null>; coming: boolean } {
    const { page } = this, found = new Map<string, ArrayLike<number> | null>(), ask: string[] = [], series: string[] = []; let coming = false;
    for (const [key, ref] of refs) {
      let a: ArrayLike<number> | null = null;
      if (ref.of === 'coin') { const days = ref.coin === page.coin ? page.allDays : this.#coinDays(ref.coin as Coin); a = days && this.#laid(key, days, days[ref.field === 'open' ? 'o' : ref.field === 'high' ? 'h' : ref.field === 'low' ? 'l' : 'c']); coming ||= !a; }
      else if (this.#has(ref)) {
        // The Compass has a source of its own: where that has none to give, a script does not wait for it.
        if (ref.name in COMPASS_NAMES) { a = page.compass.history(ref.name); coming ||= !a && page.compass.state === 'loading'; found.set(key, a); continue; }
        if (ref.name in MACRO_FIGURES) { const id = MACRO_FIGURES[ref.name]!.series; a = page.chainOn(id); if (!a) series.push(id); }
        else { const id = ownerOf(ref.name), made = page.make(id)?.made; a = made ? seriesOf(ref.name, made) : null; if (!made) ask.push(id); }
        coming ||= !a;
      }
      found.set(key, a);
    }
    if (ask.length || series.length) page.fetch(ask, series); return { found, coming };
  }
  /** Another coin's days, asked for where they are not here or have grown old. */
  #coinDays(coin: Coin): Days | null {
    let q = this.#coins.get(coin); if (!q) this.#coins.set(coin, q = { days: null, at: -Infinity, busy: false }); const held = q;
    if (!held.busy && performance.now() - held.at > COIN_AGE) {
      held.busy = true; void (async () => {
        const days = held.days ?? (await loadPrices(coin))?.days ?? null; if (days && !held.days) { held.days = days; if (this.page.shown) this.refresh(); }
        if (days) held.days = await newerDays(coin, days); held.at = days ? performance.now() : performance.now() - COIN_AGE + 8000; held.busy = false; if (this.page.shown) this.refresh();
      })();
    }
    return held.days;
  }
  /** Laid on this chart's days once, so that the same days are the same figures the next time they are compared. */
  #laid(key: string, days: Days, a: Float64Array): Float64Array {
    const on = this.page.allDays, had = this.#lay.get(key); if (had && had.a === a && had.on === on) return had.out; const out = days === on ? a : onTheseDays(a, days.from, on);
    const same = had && had.out.length === out.length && had.out.every((v, i) => Object.is(v, out[i])) ? had.out : out; this.#lay.set(key, { a, on, out: same }); return same;
  }
  readonly #lay = new Map<string, { a: Float64Array; on: Days; out: Float64Array }>();

  // ---- what the chart takes --------------------------------------------------------------------------------------------------------

  /** What a script answered last, as far as the days shown go: while it runs on a changed text, on what the text before it gave. */
  #answer(r: ScriptRecord): Ok | null {
    const held = this.#held.get(r.id); if (!held?.result.ok) return null; const n = this.page.days.n; if (n >= held.n) return held.result;
    if (held.cut?.n === n) return held.cut.ran; const ran = upTo(held.result, held.n, n); this.#held.set(r.id, { ...held, cut: { n, ran } }); return ran;
  }
  #ink(p: Palette, j: number): string { const all = [p.vwap, p.poc, p.level, p.accent, p.bid, p.ask]; return all[j % all.length]!; }
  #colorOf(plots: readonly PlotOut[], plot: PlotOut, p: Palette): string { const v = plot.fields.value ?? Object.values(plot.fields)[0]!; return plotColorAt(plot, Math.max(0, knownDay(v, v.length - 1)), this.#ink(p, plots.indexOf(plot)), p.candleUp, p.candleDown); }
  /** Their lines on the price scale, for the price axis, the pointer and the magnet; they are drawn with their other plots (`over`). */
  lines(): ChartLine[] {
    const p = this.page.palette; return this.on.flatMap(r => {
      const ran = this.#below(r) ? null : this.#answer(r); if (!ran) return [];
      return priceLines(ran.plots, r.options).map((plot, k): ChartLine => { const said = plot.title && plot.title !== r.name ? plot.title : ''; return { id: `${stripId(r.id)}|${k}`, name: said || r.name, ...(said ? { whole: `${r.name} · ${said}` } : {}), color: this.#colorOf(ran.plots, plot, p), width: 1.6, dashed: false, data: plot.fields.value!, by: 1, home: 1, since: 0, own: true }; });
    });
  }
  strips(): ChartStrip[] {
    const { palette: p, days } = this.page; return this.on.flatMap((r): ChartStrip[] => {
      if (!this.#below(r)) return []; const ran = this.#answer(r), main = ran && mainOf(ran.plots), data = main?.fields.value ?? this.#nothing(days.n), color = ran && main ? this.#colorOf(ran.plots, main, p) : p.muted, state = this.#state(r);
      return [{ id: stripId(r.id), name: r.name, color, data, place: main ? this.#stands(data) : this.#nothing(days.n), log: !!ran && !!mainScale(ran.plots, r.options)?.log, marks: [], since: 0, say: shortNumber, ...(state === 'ok' ? {} : { note: this.#words(r, state) }), plots: { range: (t0, t1) => ran ? this.#range(r, ran, t0, t1) : null, paint: (ctx, room, y) => { if (ran) this.#paintBelow(ctx, room, r, ran, y); } } }];
    });
  }
  #none = new Float64Array(0); #nothing(n: number): Float64Array { return this.#none.length === n ? this.#none : this.#none = new Float64Array(n).fill(NaN); }
  readonly #places = new WeakMap<Float64Array, Float64Array>();
  #stands(a: Float64Array): Float64Array { let q = this.#places.get(a); if (!q) this.#places.set(a, q = standing(a)); return q; }
  #state(r: ScriptRecord): ScriptRow['state'] { const held = this.#held.get(r.id); return !held ? 'runs' : held.result.ok ? 'ok' : 'error'; }
  /** Whether the answer held is one to the script as it is now. */
  #current(r: ScriptRecord): boolean { const held = this.#held.get(r.id); return !!held && held.source === r.source && held.options === JSON.stringify(r.options); }
  #words(r: ScriptRecord, state: ScriptRow['state']): string { const res = this.#held.get(r.id)?.result; return state === 'error' && res && !res.ok ? errorText(res.error) : t('running…'); }

  /** A script's row for the legend, on a day: those over the price, and those that only fill a table. */
  rows(day: number): ScriptRow[] {
    const p = this.page.palette; return this.on.map(r => {
      const state = this.#state(r), ran = this.#answer(r), strip = this.#below(r), lines = ran ? priceLines(ran.plots, r.options) : [], shown = ran ? ran.plots.filter(q => q.style.visible !== false) : [];
      const at = (v: Float64Array): number => v[knownDay(v, Math.min(day, v.length - 1))] ?? NaN, value = lines.length ? lines.slice(0, 2).map(q => at(q.fields.value!)).filter(Number.isFinite).map(macroPrice).join(' · ') : shown.map(q => q.kind === 'mark' ? markText(q, day) : '').filter(x => x && x !== '•')[0] ?? '';
      return { id: r.id, name: r.name, colors: ran ? [...new Set((lines.length ? lines : shown).slice(0, 3).map(q => this.#colorOf(ran.plots, q, p)))] : [], value: state === 'ok' ? value : this.#words(r, state), state, table: ran?.table ?? null, folded: !!r.folded, strip };
    });
  }

  // ---- drawing them ----------------------------------------------------------------------------------------------------------------

  /** The plots of one script in a frame, thinned to one a pixel; its tags at the right end once all of them are drawn. */
  #paint(ctx: CanvasRenderingContext2D, r: ScriptRecord, plots: readonly PlotOut[], room: { readonly days: Days; readonly view: MacroChart['view']; readonly p: Palette; readonly w: number; readonly top: number; readonly h: number; readonly foot: number; readonly mine: boolean }, scaleOf: (plot: PlotOut) => Scale | undefined, factor: ((day: number) => number) | null): void {
    const { days, view: v, p, w } = room, per = v.xOf(DAY, w) - v.xOf(0, w), k = groupOf(per), tags: { ask: TagAsk; plot: PlotOut }[] = [], one = Float64Array.from({ length: days.n }, (_, i) => days.from + i * DAY), many = k > 1 ? Float64Array.from({ length: Math.ceil(days.n / k) }, (_, g) => days.from + g * k * DAY) : one;
    plots.forEach((plot, j) => {
      const s = plot.style.visible === false || (factor && plot.kind === 'level') ? undefined : scaleOf(plot); if (!s) return;
      const whole = plot.kind === 'mark' || plot.kind === 'level', time = whole ? one : many, tf = whole ? DAY : k * DAY, [from, last] = visibleRange(time, v.t0, v.t1, tf), to = Math.min(last, time.length - 1); if (to < from) return;
      const color = this.#ink(p, j), drawn = thinned(factor ? timesEach(plot, factor) : plot, whole ? 1 : k), frame: Frame = { ctx, x: at => v.xOf(at, w), barW: Math.max(1, whole ? per : per * k), tf, time, from, to, top: room.top, height: room.h, w, color, up: p.candleUp, down: p.candleDown };
      paintPlot({ ...frame, ...(plot.kind === 'mark' ? { marks: box => { if (room.mine) this.#marks.push({ box, id: r.id, name: r.name, plot, color: plotColorAt(plot, box.i, color, p.candleUp, p.candleDown) }); }, tags: ask => { tags.push({ ask, plot }); } } : {}) }, drawn, s);
    });
    if (!tags.length) return; const asks = tags.map(q => q.ask), boxes = layoutTags(ctx, asks, { left: Infinity, right: w - 2, top: room.top + room.foot, bottom: room.top + room.h - 2 }); drawTags(ctx, asks, boxes, room.top, room.top + room.h);
    if (room.mine) boxes.forEach((b, i) => { if (b) this.#marks.push({ box: { x: b.x, y: b.y, w: b.w, h: b.h, i: asks[i]!.i }, id: r.id, name: r.name, plot: tags[i]!.plot, color: asks[i]!.color }); });
  }
  over(ctx: CanvasRenderingContext2D, { chart, view: v, days, p, w, h, factor }: ScriptRoom): void {
    const mine = chart === this.page.chart; if (mine) this.#marks = [];
    for (const r of this.on) {
      const ran = this.#below(r) ? null : this.#answer(r); if (!ran) continue; const [from, to] = this.#span(days, v.t0, v.t1), others = scalesOf(ran.plots.filter(q => scaleIdOf(q, r.options) !== 'right'), r.options, from, to);
      // On the price axis as it stands, in its own steps; what a script puts on another scale is fitted to the plot, inside its margins.
      const price: Scale = { min: v.p0, max: v.p1, margins: { top: 0, bottom: 0 }, at: q => Math.max(-4000, Math.min(8000, v.yOf(q, h))) };
      this.#paint(ctx, r, ran.plots, { days, view: v, p, w, top: 0, h, foot: 2, mine }, plot => { const id = scaleIdOf(plot, r.options); return id === 'right' ? price : others.get(id); }, factor);
    }
  }
  #span(days: Days, t0: number, t1: number): [number, number] { return [Math.max(0, Math.floor((t0 - days.from) / DAY) - 1), Math.min(days.n - 1, Math.ceil((t1 - days.from) / DAY))]; }
  #range(r: ScriptRecord, ran: Ok, t0: number, t1: number): [number, number] | null { const main = mainScale(ran.plots, r.options), s = main && scalesOf(main.plots, r.options, ...this.#span(this.page.days, t0, t1)).get(main.id); return s ? [s.min, s.max] : null; }
  #paintBelow(ctx: CanvasRenderingContext2D, { top, h, plotW: w, view, days, p, chart }: StripRoom, r: ScriptRecord, ran: Ok, y: (v: number) => number): void {
    const main = mainScale(ran.plots, r.options), [from, to] = this.#span(days, view.t0, view.t1), others = scalesOf(ran.plots, r.options, from, to), own: Scale = { min: 0, max: 1, margins: { top: 0, bottom: 0 }, at: q => y(q) - top };
    this.#paint(ctx, r, ran.plots, { days, view, p, w, top, h, foot: 22, mine: chart === this.page.chart }, plot => { const id = scaleIdOf(plot, r.options); return id === main?.id ? own : others.get(id); }, null);
  }
  /** The colour a script gives the candle that ends with a day, or '': of several the last in the list, as in the live view. */
  candle(day: number): string {
    const of = this.on.map(r => this.#answer(r)?.candleColors); if (of.length !== this.#colors.of.length || of.some((c, i) => c !== this.#colors.of[i])) { const by = new Map<number, string>(); for (const c of of) c?.forEach((q, i) => { if (q) by.set(i, safeColor(q, '')); }); this.#colors = { of, by }; }
    return this.#colors.by.get(day) ?? '';
  }

  // ---- the pointer -----------------------------------------------------------------------------------------------------------------

  /** What the mark under the pointer says; whether there is one. */
  follow(q: Pointer | null): boolean {
    const tip = q && !q.aside && (q.region === 'plot' || q.region === 'strip') ? markNearest(this.#marks, q.x, q.y, q.touch ? MARK_SLOP_TOUCH : MARK_SLOP) : null; if (!tip) { this.#card.hide(); return false; }
    const at = this.page.chart.root.getBoundingClientRect(); this.#card.show(markLines(tip, 'text'), at.left + q!.x, at.top + q!.y); return true;
  }
  quiet(): void { this.#card.hide(); }

  // ---- its keys, and the Scripts panel of this view ----------------------------------------------------------------------------------

  readonly #ui: ScriptsPanelState = { editing: null, draft: null, message: null, armed: null }; #panel: Panel | null = null; #table: { id: string; panel: Panel } | null = null;
  /** Open the panel on the list, or on one script. */
  open(at: HTMLElement, id = ''): void {
    const r = id ? this.record(id) : null, ui = this.#ui; if (r && ui.editing !== id) { ui.editing = id; ui.draft = { name: r.name, source: r.source, options: { ...r.options }, place: r.place }; ui.message = null; }
    const build = (_tools: HTMLElement, body: HTMLElement): void => buildScriptsPanel(this, body, () => panel?.render(build), ui); let panel: Panel | null = null;
    panel = this.#panel = togglePanel(at, { title: t('Scripts'), width: 520, align: 'edge', stays: true, resizable: 'scripts', onClose: () => { if (this.#panel === panel) this.#panel = null; panelClosed(this, ui); } }, build);
  }
  #openTable(at: HTMLElement, id: string): void {
    const r = this.record(id), ran = r && this.#answer(r); if (!r || !ran?.table) return;
    const panel = togglePanel(at, { title: r.name, width: tablePanelWidth(ran.table), stays: true, onClose: () => { this.#table = null; } }, (_tools, body) => { const now = this.record(id), table = now && this.#answer(now)?.table; if (table) body.append(tableElement(table)); }); this.#table = panel && { id, panel };
  }
  /** The text a "?" was last dressed for: it is read again only where that changed. */
  readonly #dressed = new WeakMap<HTMLButtonElement, string>();
  readonly keys: ScriptKeys = {
    dress: (b, id) => {
      const r = this.record(id); if (r && b.classList.contains('script-row-table')) { const sheet = compactBar(), words = tableButtonWords(!!r.folded, sheet), said = `${words}: ${r.name}`, down = sheet ? null : String(!r.folded); if (b.getAttribute('aria-label') !== said) { b.setAttribute('aria-label', said); setTip(b, words); } if (b.getAttribute('aria-pressed') !== down) { if (down === null) b.removeAttribute('aria-pressed'); else b.setAttribute('aria-pressed', down); } b.dataset.folded = String(down === 'false'); return; }
      if (r && this.#dressed.get(b) !== r.source) { this.#dressed.set(b, r.source); dressAbout(b, r); }
    },
    hasTable: id => !!this.#held.get(id)?.result.ok && !!(this.#held.get(id)!.result as Ok).table,
    explain: (at, id) => toggleAbout(at, id, this), open: (at, id) => this.open(at, id), remove: id => this.remove(id), table: (at, id) => { if (compactBar()) this.#openTable(at, id); else this.shelf.setRecords(this.shelf.records.map(r => { if (r.id !== id) return r; const { folded, ...rest } = r; return folded ? rest : { ...rest, folded: true }; })); },
    light: id => { const { chart } = this.page; chart.lit = id ? chart.lines.filter(l => l.own && l.id.startsWith(`${stripId(id)}|`)).map(l => l.id) : []; chart.invalidateOver(); },
  };

  // ---- for the Scripts panel, as this view has them ----------------------------------------------------------------------------------

  readonly inView = 'macro' as const; readonly running = true; readonly bars = 0;
  #mine: readonly ScriptRecord[] | null = null;
  /** The person's scripts with this view's switch where the panel looks for one. */
  get records(): readonly ScriptRecord[] { return this.#mine ??= this.shelf.records.map(({ hidden: _hidden, ...r }) => ({ ...r, on: !!r.macro })); }
  /** What the panel did, put where it belongs: the switch is this view's, and how a script stands in the live view stays as it is. */
  setRecords(list: ScriptRecord[]): boolean {
    const was = new Map(this.shelf.records.map(r => [r.id, r])); return this.shelf.setRecords(list.map(({ macro: _macro, on, ...r }) => { const own = was.get(r.id); return { ...r, on: own?.on ?? false, ...(own?.hidden ? { hidden: true } : {}), ...(on ? { macro: true } : {}) }; }));
  }
  /** Take a script off this chart; it stays in the list. */
  remove(id: string): void { this.shelf.setRecords(this.shelf.records.map(r => { if (r.id !== id) return r; const { macro: _macro, ...rest } = r; return rest; })); }
  record(id: string): ScriptRecord | null { return this.shelf.records.find(r => r.id === id) ?? null; }
  scriptOf(id: string): ScriptRecord | null { return this.record(id); }
  writeNote(id: string, words: string): 'kept' | 'long' | 'refused' { return this.shelf.writeNote(id, words); }
  resultOf(id: string): ScriptResult | null { const r = this.record(id); return r?.macro && this.#current(r) ? this.#held.get(id)?.result ?? null : null; }
  warningsOf(id: string): readonly Warning[] { return this.resultOf(id) ? this.#held.get(id)!.notes : []; }
  analysisOf(r: ScriptRecord): Analysis | ScriptError { return this.shelf.analysisOf(r); }
  showScripts(): void { /* a script switched on here draws at once */ }
  ranOn(id: string): { market: string; timeframe: string; candles: number } | null { const held = this.#held.get(id); return held && this.resultOf(id) ? { market: this.page.coin, timeframe: '1d', candles: held.n } : null; }
  setBars(): void { /* every day there is */ } setTableSpot(): void { /* a table stands in the legend here */ }
  barsState(): ScriptBarsState { return { state: 'none', have: 0, want: 0, market: '' }; }
}
