import { t } from '../i18n.ts';
import { el, setHidden } from '../dom.ts';
import { compactBar } from '../device.ts';
import { bellKey } from './bell-picture.ts';
import type { ChartLine, MacroChart } from './chart.ts';
import { barWords, changeText, dayWords, lengthWords, macroPrice, multipleText } from './dates.ts';
import { knownDay } from './math.ts';
import { DAY, type Grain } from './candles.ts';
import { scriptOf } from './script-days.ts';
import { ScriptRows, scriptKeys, type ScriptKeys } from './script-rows.ts';
import type { ScriptRow } from './scripts.ts';

/**
 * What is written over the chart's top left corner: the candle pointed at, and a line for each curve over the price with what it stands at that
 * day, the multiple it is drawn at and its keys. Its words change with the pointer; its elements only when the curves do.
 */
export interface LegendHost {
  coin(): string; title(): string;
  /** Of one divided by another, what each of the two was at the end of day `at`, and how far it went in the candle of the days from `first` to `last`; none of a chart of one. */
  parts(first: number, last: number, at: number): readonly SideLine[];
  /** The indicator a curve belongs to, its name and how many of its days the price closed above it. */
  about(at: HTMLElement, id: string): void; remove(id: string): void; measure(id: string): void; multiple(at: HTMLElement, id: string): void;
  /** Put a line that was pulled away back in its own place; and all of the chart as it opens. */
  home(id: string): void; reset(): void;
  measuring(): string;
  /** The row the pointer is on: its lines light up on the chart; null when it leaves. */
  light(id: string | null): void;
  /** Where the prices and the on-chain figures are from, in a line; `short`: their names alone. */
  sources(short: boolean): string;
  /** The day the chart is cut at, in words; null: today. */
  asOf(): string | null;
  /** Whether Horizon has a row under the lines; and told when the names are folded away or brought back. */
  horizon(): boolean; folds(): void;
  /** What the keys of a person's own script do. */
  readonly scripts: ScriptKeys;
}
export interface SideLine { readonly name: string; readonly value: string; readonly change: number }
export interface LegendLine { readonly id: string; readonly name: string; readonly short: string; readonly by: number; /** Off its own place. */ readonly moved: boolean; readonly lines: readonly ChartLine[]; readonly early: boolean }

/** Whether the names were left open on this phone: kept in this browser, never in a layout. */
const OPEN_KEY = 'lmf.macroNamesOpen';
const readOpen = (): boolean => { try { return localStorage.getItem(OPEN_KEY) === '1'; } catch { return false; } };

export class Legend {
  readonly root = el('div', { class: 'mc-legend' });
  #candle = el('div', { class: 'mc-candle' });
  /**
   * A phone's second line. Its key folds the lines' names away and brings them back, with a mark in each line's colour: open, they cover much of so
   * small a chart, so they lie behind it until they are asked for. Then how far the price is from its high, or what the two of a pair are at; and a third, the four prices of a candle under a finger.
   */
  #fold = el('button', { type: 'button', class: 'mc-namekey', hidden: true, ariaLabel: t('Line names and values'), tip: t('Line names and values') });
  #off = el('span', { class: 'mc-candle mc-high' }); #whole = el('span', { class: 'mc-candle mc-four', hidden: true });
  #under = el('div', { class: 'mc-under', hidden: true }, this.#fold, this.#off);
  #open = readOpen(); #calm = 0;
  #rows = el('div', { class: 'mc-lines' });
  /** The person's own scripts, under the curves, and under everything the tables they fill. */
  readonly scripts: ScriptRows;
  /** Horizon's row, under the curves' (horizon-view.ts writes it). */
  readonly horizon = el('div', { class: 'mc-hz', hidden: true });
  /** The row of what followed the earlier times, while that is up (followed-view.ts writes it). */
  readonly followed = el('div', { class: 'mc-hz mc-fw', hidden: true });
  /** Room under the lines for a word of the page's own that holds for this chart too (Argus's warning, inner/argus). */
  readonly guest = el('div', { class: 'mc-guest' });
  #sides = el('div', { class: 'mc-sides' }); #cut = el('span'); #from = el('span'); #note = el('div', { class: 'mc-note' }, this.#cut, this.#from);
  #reset = el('button', { type: 'button', class: 'mc-reset', hidden: true, tip: t('Returns every line and strip to its place, fits prices to the candles, and resets the time range to how the chart opens. Your drawings stay.') }, el('span', { textContent: t('Reset the chart') }));
  #built = ''; #values = new Map<string, { value: HTMLElement; by: HTMLButtonElement; home: HTMLButtonElement; row: HTMLElement; measure: HTMLButtonElement; data?: Float64Array }>();
  /** The row of an indicator, for what opens beside it; folded away, the key they lie behind. */
  at(id: string): HTMLElement | null { const row = this.#values.get(id)?.row; return !row ? null : this.folded ? this.#fold : row; }
  constructor(private chart: MacroChart, private host: LegendHost) { this.scripts = new ScriptRows(host.scripts); this.#reset.onclick = () => this.host.reset(); this.#fold.onclick = () => this.#turn(); this.root.append(el('div', { class: 'mc-lead' }, this.#candle, this.#under, this.#whole), this.#sides, this.#rows, this.scripts.root, this.horizon, this.followed, this.guest, this.#note, this.#reset, this.scripts.tables); }
  /** The words that say where the figures are from. */
  get note(): HTMLElement { return this.#from; }
  /** Whether the names lie behind their key. */
  get folded(): boolean { return !this.#open && !this.#under.hidden && !this.#fold.hidden; }
  #turn(): void {
    this.#open = !this.#open; try { localStorage.setItem(OPEN_KEY, this.#open ? '1' : '0'); } catch { /* a browser that keeps nothing has them open for this visit */ }
    this.host.folds();
  }
  /** As wide as the chart has room for it (px), or 0: as wide as its style lets it be. */
  fit(room: number): void { const to = room ? `${room}px` : ''; if (this.root.style.maxWidth !== to) this.root.style.maxWidth = to; }
  /** How far down the chart leaves room for it. The key at its foot comes and goes, as the prices of a candle under a finger do, and the candles do not make way for them. */
  get height(): number { const h = this.#end; if (this.#whole.hidden || !this.#calm) this.#calm = h; return Math.min(h, this.#calm); }
  get #end(): number { const last = [this.#note, this.guest, this.followed, this.horizon, this.scripts.root, this.#rows, this.#sides, this.#whole, this.#under, this.#candle].find(e => e.offsetHeight > 0); return last ? last.offsetTop + last.offsetHeight : 0; }
  /** Where it ends with the button under it, while that is there: the candles do not make room for it, words over the plot do. */
  get foot(): number { return this.#reset.hidden ? this.#end : this.#reset.offsetTop + this.#reset.offsetHeight; }

  /** The figures of the candle and the curves on the day pointed at. */
  say(lines: readonly LegendLine[], day: number, moved: boolean, scripts: readonly ScriptRow[] = []): void {
    const { chart, host } = this, days = chart.days; setHidden(this.#reset, !moved || !days.n); setHidden(this.#rows, !days.n); setHidden(this.#note, !days.n);
    // While another coin is on its way nothing of the one before it is said.
    if (!days.n) { this.#candle.textContent = ''; setHidden(this.#sides, true); setHidden(this.#under, true); setHidden(this.#whole, true); this.scripts.say([], false); return; }
    const q = chart.pointer, under = q && q.region !== 'ladder' && q.region !== 'axis' ? chart.barUnder(q.x) : null, bars = under?.bars ?? chart.bars(), i = under?.i ?? bars.n - 1;
    const o = bars.o[i]!, h = bars.h[i]!, l = bars.l[i]!, c = bars.c[i]!, flat = chart.flat === 1, say = (v: number): string => flat ? multipleText(v / chart.unit) : macroPrice(v), up = c >= o;
    const part = (label: string, text: string, cls = ''): HTMLElement => el('span', { class: `mc-part ${cls}` }, el('i', { textContent: label }), el('b', { textContent: text }));
    // A phone has no room for the whole candle. First the day, the one every gauge and line is read on, and its price; then what the candle that holds it has
    // changed, called by its length (Karl, 2026-12-23: a month's name and candle stood over one day's readings). While a finger rests on one, its four prices
    // are a line under that, bare: the price over them has the dollar.
    const slim = compactBar(), bare = (label: string, v: number): HTMLElement => part(label, say(v).replace(/^\$/, '')), sides = host.parts(bars.first[i]!, bars.last[i]!, slim ? day : bars.last[i]!).map(s => el('span', { class: 'mc-part mc-side' }, el('i', { textContent: s.name }), el('b', { textContent: s.value }), el('b', { textContent: changeText(s.change) })));
    setHidden(this.#under, !slim); if (!slim) setHidden(this.#whole, true);
    if (slim) {
      this.#candle.replaceChildren(el('b', { class: 'mc-day', textContent: dayWords(days.from + day * DAY) }), part('', say(chart.closeOn(day))), part(grainName(bars.grain), changeText(c / o - 1), up ? 'up' : 'down'));
      const off = sides.length ? sides : this.#fromHigh(day); this.#off.replaceChildren(...off); setHidden(this.#off, !off.length); this.#whole.replaceChildren(...(under ? [bare(t('O'), o), bare(t('H'), h), bare(t('L'), l), bare(t('C'), c)] : [])); setHidden(this.#whole, !under);
    } else this.#candle.replaceChildren(el('strong', { textContent: host.coin() }), el('span', { class: 'mc-grain', textContent: `${grainName(bars.grain)} · ${barWords(bars.t[i]!, bars.grain)}` }),
      part(t('O'), say(o)), part(t('H'), say(h)), part(t('L'), say(l)), part(t('C'), say(c)), part('', changeText(c / o - 1), up ? 'up' : 'down'), ...this.#fromHigh(day));
    const far = host.horizon(), own = scripts.filter(x => !x.strip), key = `${slim}|${far}|${lines.map(x => `${x.id}:${x.name}`).join('|')}|${own.map(x => x.colors[0] ?? '-').join()}`; this.scripts.say(scripts, slim);
    if (key !== this.#built) { this.#built = key; this.#build(lines, slim, far, own); }
    const folded = this.folded; this.root.classList.toggle('folded', folded); this.#fold.setAttribute('aria-expanded', String(!folded));
    for (const x of lines) {
      const at = this.#values.get(x.id); if (!at) continue;
      const { data } = x.lines[0]!, v = data[knownDay(data, day)], text = v !== undefined && Number.isFinite(v) ? macroPrice(v) : '–', by = x.by === 1 ? '×1' : multipleText(x.by);
      if (at.value.textContent !== text) at.value.textContent = text; if (at.data !== data) { at.data = data; at.value.dataset.room = roomOf(data); }
      if (at.by.textContent !== by) at.by.textContent = by;
      at.row.classList.toggle('moved', x.moved); setHidden(at.home, !x.moved); at.row.classList.toggle('early', x.early); at.measure.setAttribute('aria-pressed', String(host.measuring() === x.id));
    }
    // Folded, it says no more than that the chart is cut off, where it is.
    const asOf = host.asOf(), cut = asOf ? t('Cut off at {day}: only what was known by then', { day: asOf }) : '', from = folded ? '' : `${cut ? ' · ' : ''}${host.sources(slim)}`;
    this.#sides.replaceChildren(...(slim ? [] : sides)); setHidden(this.#sides, slim || !sides.length); if (this.#cut.textContent !== cut) this.#cut.textContent = cut; if (this.#from.textContent !== from) this.#from.textContent = from;
    this.#note.classList.toggle('cut', asOf !== null); setHidden(this.#note, !cut && !from);
  }
  #fromHigh(day: number): HTMLElement[] {
    const { days } = this.chart; let top = 0, at = 0; for (let i = 0; i <= day && i < days.n; i++) if (days.h[i]! > top) { top = days.h[i]!; at = i; }
    if (!top || at === day) return [];
    return [el('span', { class: 'mc-part mc-off', tip: t('How far below the highest price up to that day, and how long after') }, el('i', { textContent: t('from the high') }), el('b', { textContent: changeText(days.c[day]! / top - 1) }), el('i', { textContent: lengthWords(day - at) }))];
  }
  #build(lines: readonly LegendLine[], slim: boolean, far: boolean, own: readonly ScriptRow[]): void {
    this.#values.clear(); const mark = (l: Pick<ChartLine, 'color' | 'dashed'>): HTMLElement => { const k = el('span', { class: `mc-key${l.dashed ? ' dashed' : ''}` }); k.style.setProperty('--key', l.color); return k; };
    this.#fold.replaceChildren(...lines.map(x => mark(x.lines[0]!)), ...own.map(x => mark({ color: x.colors[0] ?? 'var(--muted)', dashed: false })), ...(far ? [el('span', { class: 'mc-hz-key' })] : [])); this.#fold.classList.toggle('many', lines.length + own.length > 6); setHidden(this.#fold, !slim || !lines.length && !own.length && !far);
    this.#rows.replaceChildren(...lines.map(x => {
      const value = el('span', { class: 'mc-value' }), by = el('button', { type: 'button', class: 'mc-by', tip: t('The multiple it is drawn at. Drag the line, or its tag on the price axis, to change it') }), home = el('button', { type: 'button', class: 'mc-home', hidden: true, ariaLabel: `${t('Put the line back in its place')}: ${x.name}`, tip: t('Put the line back in its place. Double-clicking the line does the same.') });
      const help = el('button', { type: 'button', class: 'script-row-about', ariaLabel: `${t('What this shows')}: ${x.name}`, tip: t('What this shows') }), measure = el('button', { type: 'button', class: 'mc-measure lone', ariaLabel: `${x.name}: ${t('Measure the price against this line: it lies flat, and the axis shows multiples of it')}`, tip: t('Measure the price against this line: it lies flat, and the axis shows multiples of it') }), off = el('button', { type: 'button', class: 'script-row-off', ariaLabel: `${t('Remove')}: ${x.name}`, tip: t('Remove') });
      by.onclick = () => this.host.multiple(by, x.id); home.onclick = () => this.host.home(x.id); help.onclick = () => this.host.about(help, x.id); measure.onclick = () => this.host.measure(x.id); off.onclick = () => this.host.remove(x.id);
      // On a phone the name opens the card, which holds the rest.
      const name = slim ? el('button', { type: 'button', class: 'mc-name', textContent: x.short, ariaLabel: `${t('What this shows')}: ${x.name}` }) : el('span', { class: 'mc-name', textContent: x.name }); if (slim) name.onclick = () => this.host.about(name, x.id);
      const row = el('div', { class: 'mc-line' }, mark(x.lines[0]!), name, el('span', { class: 'mc-place' }, by, home), value, ...(slim ? [] : [el('span', { class: 'script-row-tool mc-tools' }, help, measure, off)]));
      row.onpointerenter = e => { if (e.pointerType !== 'touch') this.host.light(x.id); }; row.onpointerleave = () => this.host.light(null);
      this.#values.set(x.id, { value, by, home, row, measure }); return row;
    }));
    setHidden(this.#rows, !lines.length);
  }
}

/** How far under a strip's top edge its keys stand (px). */
const KEYS_TOP = 4;
/** The bell on its key (px, for the 24 of its grid). */
const BELL_KEY = 13;
/** The keys beside a strip's name: what it shows, and putting it away. One set a strip, placed as the chart draws. */
export class StripTools {
  readonly root = el('div', { class: 'mc-striptools' });
  #built = '';
  constructor(private chart: MacroChart, private host: Pick<LegendHost, 'about' | 'remove'> & { /** Make a strip tall, or let it stand as it would again. */ tall(id: string): void; isTall(id: string): boolean; /** Whether the price can be drawn in a strip's colours, whether it is, and to change it. */ dyes(id: string): boolean; dyed(): boolean; dye(): void; /** Whether bells hang on a strip, whether one is on, whether one rang that nobody has read of, and their list. */ rings(id: string): boolean; ringing(): boolean; untold(): boolean; bells(at: HTMLElement): void; /** What the keys of a script's strip do. */ readonly scripts: ScriptKeys }) {}
  /** A strip's key: the one that opens its card, or another. */
  at(id: string, key = '.script-row-about'): HTMLElement | null { const i = this.chart.strips.findIndex(s => s.id === id); return this.root.children[i]?.querySelector<HTMLElement>(key) ?? null; }
  place(): void {
    const c = this.chart, key = c.strips.map(s => { const id = scriptOf(s.id); return id ? `${s.id} ${s.name} ${this.host.scripts.hasTable(id)}` : s.id + (this.host.rings(s.id) ? '*' : ''); }).join();
    if (key !== this.#built) {
      this.#built = key;
      this.root.replaceChildren(...c.strips.map(s => { const script = scriptOf(s.id); const help = el('button', { type: 'button', class: 'script-row-about', ariaLabel: `${t('What this shows')}: ${s.name}`, tip: t('What this shows') }), off = el('button', { type: 'button', class: 'script-row-off', ariaLabel: `${t('Remove')}: ${s.name}`, tip: t('Remove') }); help.onclick = () => this.host.about(help, s.id); off.onclick = () => this.host.remove(s.id); const tall = el('button', { type: 'button', class: 'mc-tall', ariaLabel: `${t('Taller')}: ${s.name}`, tip: t('Taller, or back to normal. Drag its top edge for any height.') }); tall.onclick = () => this.host.tall(s.id);
        const dye = this.host.dyes(s.id) ? el('button', { type: 'button', class: 'mc-dye', ariaLabel: t('Show the price in these colours'), tip: t('Show the price in these colours, as one line instead of candles') }) : null; if (dye) dye.onclick = () => this.host.dye();
        const bell = this.host.rings(s.id) ? bellKey(el('button', { type: 'button', class: 'mc-belling', ariaLabel: t('Bells'), tip: t('Bells that ring when a day ends past a line') }), false, BELL_KEY) : null; if (bell) bell.onclick = () => this.host.bells(bell); return el('span', { class: 'script-row-tool mc-tools' }, ...(dye ? [dye] : []), ...(bell ? [bell] : []), tall, ...(script ? scriptKeys(script, s.name, this.host.scripts, this.host.scripts.hasTable(script)) : [help, off])); }));
    }
    // How much of each strip's right end they cover, for what the chart writes there: a phone's are made for a finger.
    const phone = document.documentElement.dataset.layout?.startsWith('phone'), each = phone ? 28 : 20; c.keysWide = [...this.root.children].map(n => n.childElementCount * each + 10); c.keysFoot = KEYS_TOP + (phone ? 22 : 16);
    [...this.root.children].forEach((n, i) => { const top = `${c.stripTop(i) + KEYS_TOP}px`, right = `${c.width - c.plotW + 6}px`, s = (n as HTMLElement).style, press = (cls: string, on: boolean): void => { const b = n.querySelector<HTMLElement>(cls); if (b && b.ariaPressed !== String(on)) b.ariaPressed = String(on); }; press('.mc-tall', this.host.isTall(c.strips[i]!.id)); press('.mc-dye', this.host.dyed()); const bell = n.querySelector<HTMLElement>('.mc-belling'), rings = this.host.ringing(), told = this.host.untold() ? 'yes' : 'no'; if (bell && bell.ariaPressed !== String(rings)) { bell.ariaPressed = String(rings); bellKey(bell, rings, BELL_KEY); } if (bell && bell.dataset.untold !== told) bell.dataset.untold = told; const own = scriptOf(c.strips[i]!.id); if (own) for (const b of n.querySelectorAll<HTMLButtonElement>('.script-row-about, .script-row-table')) this.host.scripts.dress(b, own); if (s.top !== top) s.top = top; if (s.right !== right) s.right = right; });
  }
}

/** One figure of each length a line has had, under one another. A figure takes the room of the longest, so the keys beside it stand still whatever day is pointed at. */
export function roomOf(data: Float64Array): string {
  let lo = Infinity, hi = 0; for (const v of data) if (v > 0 && v < Infinity) { if (v < lo) lo = v; if (v > hi) hi = v; }
  const said: string[] = []; if (hi) for (let k = Math.floor(Math.log10(lo)), to = Math.floor(Math.log10(hi)); k <= to; k++) said.push(macroPrice(8.888888 * 10 ** k)); return said.join('\n');
}

const grainName = (g: Grain): string => ({ day: t('Day'), week: t('Week'), month: t('Month') })[g];
