import { t, tc, tn } from '../i18n.ts';
import { el, setHidden } from '../dom.ts';
import { LANDSCAPE_MAX_HEIGHT, compactBar, isHandset } from '../device.ts';
import { glyph } from '../draw/bar.ts';
import type { Palette } from '../theme.ts';
import { closePanel, heading, openPanel, segmented } from '../ui.ts';
import { GROUPS, INDICATORS, groupAsks, groupName, hasFor, indicator, leansOf, type Group, type Indicator } from './catalog.ts';
import type { Grain } from './candles.ts';
import type { FoldBy } from './fold.ts';
import type { HorizonKey } from './horizon-key.ts';
import { HIGH, LOW, gauge, lampInks, sameGaugeLook, turnGauge, type GaugeLook, type Reading } from './meter.ts';
import { viewDeck } from './switch.ts';
import { COIN_KEYS, MACRO_COINS, dividedBy, isShare, measureOf, nameOf, partsOf, phoneOrder, type Coin, type MacroCoin, type MacroSettings } from './state.ts';
import { pixelRatio } from '../pixel-ratio.ts';
import { shotKey } from '../screenshot/button.ts';

/**
 * The Macro view's top bar: the same framed decks, lamps and keys as the live view's, but its indicators are instruments. Each is a button whose
 * lamp says it is drawn and whose gauge (meter.ts) says where its reading stands among all its own days up to the one pointed at: at the left end
 * it is the lowest it has ever been, at the right the highest, and near either the gauge is lit. The panel of lamps beside them holds every
 * indicator there is, so the state of all of them is seen at once, on any day the pointer rests on.
 */
export type SpanChoice = 'all' | 8 | 4 | 1;
/**
 * The stretch of time a coin opens on: all it has, and on a phone, where sixteen years leave no candle to be seen, the last eight (Karl, 2026-12-23), as long
 * as there are more. A tablet has the room.
 */
export const opensOn = (days: number, phone: boolean): SpanChoice => phone && days > 8.2 * 365.25 ? 8 : 'all';
export interface BarHost {
  state(): MacroSettings; set(patch: Partial<MacroSettings>): void; palette(): Palette;
  coin(): MacroCoin; setCoin(coin: MacroCoin): void;
  /** Open the window with every coin, and what it can be divided by (coin-pick.ts). */
  coins(at: HTMLElement): void;
  /** The switch between the page's two views, the same one each time. */
  knob(): HTMLElement;
  span(to: SpanChoice): void; spanNow(): SpanChoice | null;
  /** An indicator's reading on the day shown, or some days before it. */
  reading(id: string, back?: number): Reading | null;
  /** How the gauges look: as set, or as they are tried in the Design Studio. */
  look(): GaugeLook;
  /** The day the needles stand on, in words. */
  dayWords(): string;
  /** The card of an instrument under the pointer (null: none), and its pop-up. */
  hover(id: string | null, at: HTMLElement | null): void;
  /** The card of the panel of lamps: what it says as a whole. */
  sayAll(lines: readonly string[] | null, at: HTMLElement): void;
  open(id: string, at: HTMLElement): void;
  catalogue(at: HTMLElement): void;
  toggleReplay(): void; replaying(): boolean;
  /** Whether the history can be folded at the Compass's Value signals. */
  valueFold(): boolean;
  foldMenu(at: HTMLElement): void; costMenu(at: HTMLElement): void; marksMenu(at: HTMLElement): void; magnetMenu(at: HTMLElement): void;
  toggleDraw(): void; drawing(): boolean;
  /** The list of the bells. */
  bells(at: HTMLElement): void;
  /** The person's own scripts: open their panel, and whether one runs on this chart. */
  scripts(at: HTMLElement): void; scripted(): boolean;
  myData(at: HTMLElement): void; guide(): void; course(): void;
  /** Open the page's screenshot tool, and the page's Plus key as this bar has it: the same one each time, null where Plus is not offered. */
  shoot(): void; plus(): HTMLElement | null;
  /** The page's Design Studio, which has a part of this view's; on a computer its key is in the bar along the foot. */
  appearance(): void;
  /** The Compass's key (compass-key.ts); null where the coin has none. Turn its dial to what is shown, and open its card. */
  compass(): HTMLElement | null; turnCompass(): void; compassCard(at: HTMLElement): void;
  /** Horizon's, beside it; null where the coin or the page has none. */
  horizon?(): HorizonKey | null;
  /** The gauge of all signals (together-key.ts), beside the panel of lamps; null where the coin has too few of them. */
  all(): HTMLElement | null; turnAll(): void;
}

/** What a lamp of the panel says: the price stands high or low by this measure, the reading is rare but says nothing about the price, or neither. */
export type Lamp = 'high' | 'low' | 'rare' | 'calm' | 'none';
export function lampOf(i: Indicator, r: Reading | null): Lamp {
  if (!r || !r.ready || !Number.isFinite(r.place)) return 'none';
  const end = r.place >= HIGH ? 1 : r.place <= LOW ? -1 : 0, leans = leansOf(i.id); if (!end) return 'calm';
  return leans === 0 ? 'rare' : end * leans > 0 ? 'high' : 'low';
}

/**
 * The panel of lamps: a cell for every indicator, in the order of their questions. The upper third lights where the price stands among the highest
 * twentieth by that measure, the lower third where it stands among the lowest, the middle where the reading is rare but says nothing of the
 * price. They have the colour of a lit gauge, and are an outline on days before their rule was published. At a great low or high the whole panel
 * lights at one edge.
 */
class LampPanel {
  readonly root = el('button', { type: 'button', class: 'mc-lamps', ariaLabel: t('All indicators') });
  #canvas = el('canvas', {}); #under = false; #rows: Indicator[][] = []; #w = 0; #h = 48;
  constructor(private host: BarHost) {
    this.root.append(this.#canvas); this.root.onclick = () => { host.sayAll(null, this.root); host.catalogue(this.root); };
    this.root.onpointerenter = e => { if (e.pointerType !== 'touch') { this.#under = true; host.sayAll(this.#says(), this.root); } }; this.root.onpointerleave = () => { this.#under = false; host.sayAll(null, this.root); };
  }
  get size(): { w: number; h: number } { return { w: this.#w, h: this.#h }; }
  get all(): number { return this.#rows.reduce((n, r) => n + r.length, 0); }
  build(coin: MacroCoin): void {
    const of = (...g: Group[]): Indicator[] => INDICATORS.filter(i => g.includes(i.group) && hasFor(i, coin)), all = of(...GROUPS);
    // Two rows as even as the questions allow; a coin with fewer has them side by side in one.
    this.#rows = coin === 'BTC' ? [of('price', 'cost'), of('moves', 'miners', 'curves')] : [all];
    this.#h = compactBar() ? 32 : 48; this.#w = Math.max(...this.#rows.map(r => width(r))); this.#canvas.style.width = `${this.#w}px`; this.#canvas.style.height = `${this.#h}px`; this.paint();
  }
  paint(): void { this.into(this.#canvas, 1); if (this.#under) this.host.sayAll(this.#says(), this.root); }
  /** Draw the lamps on a canvas, `k` times as large as they are here. `said`: with "high" and "low" beside their rows, where there is the height for words. */
  into(c: HTMLCanvasElement, k: number, said = false): void {
    const rows = this.#rows, tall = rows.length === 1 ? 24 : Math.floor((this.#h - 6) / 2), part = Math.floor((tall - 2) / 3), gap = rows.length === 1 ? 0 : this.#h - 2 * tall, words = said && 2 * (part + 1) * k > 10.5;
    const ratio = pixelRatio() * k, side = words ? 40 : 0, w = Math.round(this.#w * ratio + side * pixelRatio()), h = Math.round(this.#h * ratio); if (c.width !== w) c.width = w; if (c.height !== h) c.height = h;
    if (said || k !== 1) { const wide = `${(this.#w * k + side).toFixed(1)}px`; if (c.style.width !== wide) { c.style.width = wide; c.style.height = `${(this.#h * k).toFixed(1)}px`; } }
    const g = c.getContext('2d')!, p = this.host.palette(), inks = lampInks(this.host.look().light, p);
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, w, h);
    if (words) {
      g.setTransform(pixelRatio(), 0, 0, pixelRatio(), 0, 0); g.font = '11px ui-sans-serif, system-ui, sans-serif'; g.fillStyle = p.muted; g.textAlign = 'right'; g.textBaseline = 'middle';
      rows.forEach((_, q) => { const top = rows.length === 1 ? (this.#h - tall) / 2 : q * (tall + gap); g.fillText(t('high'), side - 8, (top + part / 2) * k + 0.5); g.fillText(t('low'), side - 8, (top + 2 * (part + 1) + part / 2) * k + 0.5); });
    }
    g.setTransform(ratio, 0, 0, ratio, side * pixelRatio(), 0);
    rows.forEach((row, k) => {
      let x = 0, was = ''; const top = rows.length === 1 ? (this.#h - tall) / 2 : k * (tall + gap);
      for (const i of row) {
        if (was && was !== i.group) x += 3; was = i.group;
        const r = this.host.reading(i.id), lamp = lampOf(i, r), lit = lamp === 'high' ? 0 : lamp === 'rare' ? 1 : lamp === 'low' ? 2 : -1;
        for (let q = 0; q < 3; q++) {
          const y = top + q * (part + 1);
          if (q === lit) { g.globalAlpha = 1; if (r!.early) { g.strokeStyle = p.text; g.lineWidth = 1; g.strokeRect(x + 0.5, y + 0.5, 2, part - 1); } else { g.globalAlpha = lamp === 'rare' ? 0.6 : 1; g.fillStyle = inks[lamp as 'high' | 'low' | 'rare']; g.fillRect(x, y, 3, part); } }
          else { g.globalAlpha = lamp === 'none' ? 0.16 : 0.34; g.fillStyle = p.muted; g.fillRect(x, y, 3, part); }
        }
        x += 4;
      }
    });
    g.globalAlpha = 1;
  }
  #says(): string[] {
    const n = { high: 0, low: 0, rare: 0, calm: 0, none: 0 }; for (const row of this.#rows) for (const i of row) n[lampOf(i, this.host.reading(i.id))]++;
    const known = n.high + n.low + n.rare + n.calm; if (!known) return [t('Loading their history…')];
    return [t('{n} indicators on {day}', { n: known, day: this.host.dayWords() }), tn(n.high, '{n} says the price is high: in its highest twentieth of days so far', '{n} say the price is high: in their highest 5 % of days so far'), tn(n.low, '{n} says it is low: in its lowest twentieth of days so far', '{n} say it is low: in their lowest 5 % of days so far'), tn(n.rare, '{n} shows a rare reading, not high or low', '{n} show a rare reading, not high or low'), t('Many use the same prices, so they are not all separate opinions. Press to see them all.')];
  }
}
const width = (row: readonly Indicator[]): number => row.length * 4 - 1 + 3 * (new Set(row.map(i => i.group)).size - 1);

/** Whether the window is a phone's held sideways, with height for one row of keys and width for all of them. */
const oneRow = (): boolean => compactBar() && innerHeight <= LANDSCAPE_MAX_HEIGHT && innerWidth >= 720;

const lamp = (b: HTMLElement | undefined, on: boolean): void => { if (!b) return; const s = on ? 'on' : 'off'; if (b.dataset.state !== s) b.dataset.state = s; };
const deck = (id: string, title: string, ...rows: HTMLElement[][]): HTMLElement => {
  const box = el('fieldset', { class: `deck deck-mc-${id}` }, el('legend', { textContent: title }), ...rows.filter(r => r.length).map(r => el('div', { class: 'deck-row' }, ...r)));
  box.dataset.deck = `mc-${id}`; return box;
};
/** Its two rows end at the same place: each key takes a share of what its row lacks (`deck-flush`, styles.css). */
const even = (box: HTMLElement): HTMLElement => { box.classList.add('deck-flush'); return box; };

export class MacroBar {
  readonly root = el('div', { class: 'toolbar mc-bar' });
  #inst = new Map<string, { button: HTMLButtonElement; gauge: SVGElement }>(); #look: GaugeLook;
  #coins = new Map<Coin, HTMLButtonElement>();
  /** The keys that open the window of coins: on a phone the coin's own; on a computer one beside the first coins for all the others, and one that says what the price is divided by. They outlast the bar's being built again, since that window hangs from them. */
  readonly #face = this.#opener(t('Choose a coin, or divide one by another')); readonly #more = this.#opener(t('More coins with a long history')); readonly #by = this.#opener(t('Divide the price by another coin, as in ETH/BTC'));
  #grains = new Map<string, HTMLButtonElement>(); #spans = new Map<SpanChoice, HTMLButtonElement>();
  #log?: HTMLButtonElement; #fold?: HTMLButtonElement; #replay?: HTMLButtonElement; #cost?: HTMLButtonElement; #draw?: HTMLButtonElement; #magnet?: HTMLButtonElement; #scripts?: HTMLButtonElement; #pen?: HTMLButtonElement; #guide?: HTMLButtonElement;
  readonly #lamps: LampPanel;
  /** The instrument under the pointer: what its card says follows the day. */
  #under = '';
  #built = ''; #one = false; #far: HTMLElement | null = null;
  /** Where a phone's row of instruments stood before the tour slid it, and where it was put. */
  #slid: { was: number; put: number } | null = null;

  constructor(private host: BarHost) {
    this.#lamps = new LampPanel(host); this.#look = host.look();
    if (typeof ResizeObserver === 'function') new ResizeObserver(() => { if (this.#one !== oneRow()) this.sync(); this.fit(); }).observe(this.root);
    this.sync();
  }

  #opener(tip: string): HTMLButtonElement { const b = el('button', { type: 'button', class: 'coin-btn', tip }); b.onclick = () => this.host.coins(b); return b; }
  #key(label: string, tip: string, onclick: (b: HTMLButtonElement) => void, cls = ''): HTMLButtonElement { const b = el('button', { type: 'button', textContent: label, tip, class: cls }); b.onclick = () => onclick(b); return b; }
  #split(main: HTMLButtonElement, name: string, open: (at: HTMLElement) => void): HTMLElement { const label = `${t('Settings')}: ${name}`, cfg = el('button', { type: 'button', class: 'split-cfg', ariaLabel: label, tip: label }); cfg.onclick = () => open(cfg); return el('span', { class: 'split' }, main, cfg); }
  #spanKeys(): HTMLElement {
    const h = this.host, key = (to: SpanChoice, label: string, tip: string): HTMLButtonElement => { const b = this.#key(label, tip, () => h.span(to)); this.#spans.set(to, b); return b; };
    return el('div', { class: 'seg' }, key('all', tc('All', 'the whole history'), t('The whole history')), key(8, t('8Y'), t('The last eight years')), key(4, t('4Y'), t('The last four years')), key(1, t('1Y'), t('The last year')));
  }
  #instrument(id: string): HTMLButtonElement {
    const i = indicator(id)!, dial = gauge(this.#look, 'key', leansOf(id)), b = el('button', { type: 'button', class: 'led-btn mc-inst', ariaLabel: `${i.name()}. ${i.asks()}` }, el('span', { textContent: i.short() }), dial as unknown as Node);
    b.dataset.id = id; b.onclick = () => { const s = this.host.state(), on = s.on.includes(id); this.host.set({ on: on ? s.on.filter(x => x !== id) : [...s.on, id].slice(-12) }); };
    b.oncontextmenu = e => { e.preventDefault(); this.host.open(id, b); };
    b.onpointerenter = e => { if (e.pointerType !== 'touch') { this.#under = id; this.host.hover(id, b); } }; b.onpointerleave = () => { this.#under = ''; this.host.hover(null, null); };
    this.#inst.set(id, { button: b, gauge: dial }); return b;
  }
  /** The instruments of the bar: those pinned; a coin whose chain is not read has a dozen in all, so they are all there, the pinned ones first. */
  #pinned(coin: MacroCoin): string[] {
    const mine = this.host.state().pins.filter(id => { const i = indicator(id); return i !== null && hasFor(i, coin); });
    return coin === 'BTC' ? mine : [...mine, ...INDICATORS.filter(i => hasFor(i, coin) && !mine.includes(i.id)).map(i => i.id)];
  }
  /** The keys that switch what the chart shows, the same in both bars. */
  #switches(): void {
    const h = this.host;
    this.#log = this.#key(t('Log'), t('Equal steps up the chart show equal growth. When off, they show equal dollars'), () => h.set({ scale: h.state().scale === 'log' ? 'linear' : 'log' }), 'led-btn');
    this.#fold = this.#key(t('Fold'), t('Lay the cycles over one another to compare them at the same age'), () => h.set({ fold: h.state().fold ? '' : 'halving' }), 'led-btn');
    this.#replay = this.#key(t('Replay'), t('Go back to any day and see only what was known then: the chart, the coins’ cost and every gauge'), () => h.toggleReplay(), 'led-btn');
    this.#cost = this.#key(t('Coins’ cost'), t('Where every existing coin last moved, by price, behind the candles and in the column at the right'), () => h.set({ holders: h.state().holders === 'off' ? 'all' : 'off' }), 'led-btn');
    this.#scripts = this.#key(t('Scripts'), t('Your own indicators: write them, or start from an example'), b => h.scripts(b), 'led-btn');
    this.#draw = this.#key(t('Draw'), t('The drawing tools on the left side'), () => h.toggleDraw(), 'led-btn');
    this.#magnet = this.#key(t('Magnet'), t('A point you draw snaps to a nearby high, low or line, to the exact day, even on monthly candles'), () => { const d = h.state().draw; h.set({ draw: { ...d, magnet: d.magnet === 'off' ? 'weak' : 'off' } }); }, 'led-btn');
  }

  #build(): void {
    const h = this.host, s = h.state(), coin = h.coin(), chain = coin === 'BTC';
    this.#inst.clear(); this.#coins.clear(); this.#grains.clear(); this.#spans.clear(); this.#switches(); this.#lamps.build(coin);
    this.root.classList.toggle('cockpit', !compactBar());
    if (compactBar()) { this.#buildCompact(coin, s); return; }
    // What it is divided by stays when another coin is pressed, so that one pair after another is a press each.
    const coins = MACRO_COINS.slice(0, COIN_KEYS).map(c => { const b = this.#key(c, t('Show {coin}', { coin: c }), () => h.setCoin(dividedBy(c, partsOf(h.coin())[1], measureOf(h.coin())))); this.#coins.set(c, b); return b; });
    const grain = (id: Grain | 'auto', label: string, tip: string): HTMLButtonElement => { const b = this.#key(label, tip, () => h.set({ grain: id })); this.#grains.set(id, b); return b; };
    // Each deck's two rows hold keys of about the same width together, so that a deck is a block without a ragged edge, whatever the language.
    const marks = this.#key(t('Marks'), t('Great highs and lows by name, halvings, and days when old coins moved'), b => h.marksMenu(b)), fold = this.#split(this.#fold!, t('Fold'), at => h.foldMenu(at));
    const decks: HTMLElement[] = [
      viewDeck(h.knob()),
      even(deck('market', t('Market'), [el('div', { class: 'seg' }, ...coins.slice(0, COIN_KEYS / 2)), this.#more], [el('div', { class: 'seg' }, ...coins.slice(COIN_KEYS / 2)), this.#by])),
      even(deck('time', t('Time'), [el('div', { class: 'seg' }, grain('auto', t('Auto'), t('Candle length adjusts to the zoom: months, weeks, then days')), grain('day', t('D'), t('A candle a day')), grain('week', t('W'), t('A candle a week, starting Monday')), grain('month', t('M'), t('A candle a month')))], [this.#spanKeys()])),
      even(chain ? deck('chart', t('Chart'), [this.#log!, fold, marks], [this.#replay!, this.#split(this.#cost!, t('Coins’ cost'), at => h.costMenu(at))]) : deck('chart', t('Chart'), [this.#log!, fold], [this.#replay!, marks])),
      even(deck('draw', t('Drawing'), [this.#draw!], [this.#split(this.#magnet!, t('Magnet'), at => h.magnetMenu(at))])),
      // What one makes here beside the drawings: the scripts, and all of it to take away.
      even(deck('yours', tc('Yours', 'what you make here'), [this.#scripts!], [this.#key(t('My data'), t('Everything you made here: save it, copy it, bring it back'), b => h.myData(b))])),
    ];
    for (const g of GROUPS) {
      const ids = this.#pinned(coin).filter(id => indicator(id)!.group === g); if (!ids.length) continue;
      const box = el('fieldset', { class: `deck deck-mc-inst deck-mc-${g}` }, el('legend', { textContent: groupName(g), tip: groupAsks(g) }), el('div', { class: 'mc-insts' }, ...ids.map(id => this.#instrument(id)))); box.dataset.deck = `mc-${g}`; decks.push(box);
    }
    const all = h.all(); decks.push(deck('all', t('All {n}', { n: this.#lamps.all }), [this.#lamps.root, ...(all ? [all] : [])])); const compass = h.compass();
    if (compass) decks.push(deck('compass', t('Compass'), [this.#split(compass as HTMLButtonElement, t('Compass'), at => h.compassCard(at))]));
    const horizon = h.horizon?.(); horizon?.turn(); this.#far = horizon ? deck('horizon', t('Horizon'), [el('span', { class: 'split' }, horizon.button, horizon.more)]) : null; if (this.#far) decks.push(this.#far);
    // The page's own deck: Plus and the Guide where the live view's bar has them, and under them the course and the camera.
    const plus = h.plus() ?? null;
    decks.push(el('fieldset', { class: 'deck deck-tools mc-own' }, el('legend', { class: 'tools-legend' }, el('span', { class: 'lmf-plate', textContent: 'LMF', tip: 'LiquidityMapperFast', ariaLabel: 'LiquidityMapperFast' }), el('span', { class: 'tools-legend-rule', ariaHidden: 'true' })),
      el('div', { class: 'deck-row' }, ...(plus ? [plus] : []), this.#guide = this.#key(t('Guide'), t('What the Macro view shows, how to use it, and the tour'), () => h.guide())),
      el('div', { class: 'deck-row' }, this.#key(t('Course'), t('Test what many people believe about Bitcoin, right on this chart'), () => h.course(), 'tour-btn'), shotKey(() => h.shoot()))));
    this.root.replaceChildren(...decks);
  }

  /**
   * A phone's bar: the coin, the span and a sheet with the rest; under them the instruments, which slide sideways, the switch between the views
   * and the drawing tools' pencil. The switch stands where the live view's does, so it goes back under the same finger (macro.css, switch.ts).
   * Of a phone's instruments two are in sight before a finger slides them: the gauge of all signals, which says in a figure and a word what the lamps leave
   * to be counted, and the coins at a loss (Karl, 2026-12-23: the lamps and a cut-off key stood there). The Compass is second where it is one's own; else
   * its key, which can do nothing yet, waits behind the first few. The lamps come last. A tablet has the room for the lamps first. Held sideways, all of
   * that in one row, the panel of lamps in a place of its own.
   */
  #buildCompact(coin: MacroCoin, s: MacroSettings): void {
    const h = this.host;
    const more = this.#key('', t('What the chart shows, drawing, your data and the guide'), b => this.#sheet(b), 'mc-more lone');
    const phone = isHandset(), pinned = this.#pinned(coin), insts = (phone ? phoneOrder(pinned) : pinned).map(id => this.#instrument(id)), first = [h.compass(), h.horizon?.()?.button].filter(b => !!b) as HTMLButtonElement[]; insts.unshift(...first);
    const pen = this.#pen = el('button', { type: 'button', class: 'led-btn mc-pen', ariaLabel: t('Drawing tools') }, glyph('pen')); pen.onclick = () => h.toggleDraw();
    // Plus ends the first row, as it does the live view's.
    const plus = h.plus() ?? null, lamps = this.#lamps.root, panel = this.#one ? [] : [lamps], swipe = el('div', { class: 'mc-swipe' }, ...(phone ? [] : panel), ...(h.all() ? [h.all()!] : []), ...insts, ...(phone ? panel : []));
    this.root.replaceChildren(el('div', { class: this.#one ? 'tb-bar mc-rows mc-one' : 'tb-bar mc-rows' }, el('span', { class: 'mc-coin' }, this.#face), el('div', { class: 'mc-head' }, this.#spanKeys(), el('span', { class: 'mc-ends' }, more, ...(plus ? [plus] : []))), ...(this.#one ? [lamps] : []), swipe, h.knob(), pen));
  }
  #sheet(at: HTMLElement): void {
    const axis = this.#key(t('Price scale in %'), t('Shows how far each price is from the current one: +100 % is twice as much, −50 % half'), b => { this.host.set({ axis: this.host.state().axis === 'away' ? 'price' : 'away' }); lamp(b, this.host.state().axis === 'away'); }, 'led-btn'); lamp(axis, this.host.state().axis === 'away');
    const h = this.host, s = h.state(), row = (...n: HTMLElement[]): HTMLElement => el('div', { class: 'mc-sheet-row' }, ...n), chain = h.coin() === 'BTC';
    openPanel(at, { title: t('Macro view'), width: 340, align: 'right' }, (_tools, body) => {
      body.append(heading(t('Chart')), row(this.#log!, axis, this.#replay!, ...(chain ? [this.#split(this.#cost!, t('Coins’ cost'), a => h.costMenu(a))] : []), this.#key(t('Marks'), '', b => h.marksMenu(b)), ...(h.horizon?.()?.row(closePanel) ?? [])),
        heading(t('Candles')), segmented([['auto', t('Auto')], ['day', t('Day')], ['week', t('Week')], ['month', t('Month')]], s.grain, v => { h.set({ grain: v as Grain | 'auto' }); at.click(); }),
        heading(t('Fold')), segmented([['', t('Off')], ...(chain ? [['halving', t('Halvings')] as [string, string]] : []), ['top', t('Highs')], ['low', t('Lows')], ...(h.valueFold() ? [['value', tc('Value', 'a zone of the Compass')] as [string, string]] : [])], s.fold, v => { h.set({ fold: v as '' | FoldBy }); at.click(); }),
        heading(t('Drawing')), row(this.#draw!, this.#split(this.#magnet!, t('Magnet'), a => h.magnetMenu(a))),
        heading(tc('Yours', 'what you make here')), row(...(chain ? [this.#key(t('Bells'), '', b => h.bells(b))] : []), this.#scripts!, this.#key(t('My data'), '', b => h.myData(b)), this.#key(t('Screenshot'), '', () => { closePanel(); requestAnimationFrame(() => requestAnimationFrame(() => h.shoot())); }), this.#key(t('Guide'), '', () => h.guide()), this.#key(t('Course'), '', () => { closePanel(); h.course(); }, 'tour-btn'), this.#key(t('Appearance'), '', () => { closePanel(); h.appearance(); })));
    });
  }

  /** Make the bar say what is set: rebuilt only where its keys changed. */
  sync(): void {
    const h = this.host, s = h.state(), coin = h.coin(), one = this.#one = oneRow(), key = `${coin}|${s.pins.join()}|${compactBar()}|${one}|${h.compass() !== null}|${!!h.horizon?.()}|${isHandset()}`;
    if (!sameGaugeLook(this.#look, h.look())) { this.#look = h.look(); for (const [id, k] of this.#inst) { const next = gauge(this.#look, 'key', leansOf(id)); k.gauge.replaceWith(next); k.gauge = next; } }
    if (key !== this.#built) { this.#built = key; this.#build(); this.fit(); }
    const [shown, by] = partsOf(coin), say = (b: HTMLButtonElement, text: string, on: boolean): void => { if (b.textContent !== text) b.textContent = text; b.classList.toggle('on', on); };
    const own = this.#coins.has(shown as Coin); for (const [c, b] of this.#coins) b.classList.toggle('on', c === shown); say(this.#more, own ? t('More') : shown, !own); const full = nameOf(coin).replace(' / ', '/'), name = full.length > 13 ? full.replaceAll(' cap', '\u00a0cap').replace('/', ' / ') : full, cap = full.includes(' cap'); say(this.#by, `${cap ? 'cap ' : ''}/ ${by ?? (isShare(shown) ? '–' : 'USD')}`, by !== null || cap); say(this.#face, name, false); for (const [cls, over] of [['mc-two', 5], ['mc-long', 9], ['mc-longest', 13]] as const) this.#face.classList.toggle(cls, name.length > over);
    for (const [g, b] of this.#grains) b.classList.toggle('on', g === s.grain);
    lamp(this.#log, s.scale === 'log'); lamp(this.#fold, s.fold !== ''); lamp(this.#replay, h.replaying()); lamp(this.#cost, s.holders !== 'off'); lamp(this.#draw, h.drawing()); lamp(this.#pen, h.drawing()); lamp(this.#magnet, s.draw.magnet !== 'off'); lamp(this.#scripts, h.scripted());
    for (const [id, { button }] of this.#inst) { const on = s.on.includes(id); lamp(button, on); button.setAttribute('aria-pressed', String(on)); }
    this.spans(); this.needles();
  }
  /** Draw the panel of lamps now, at the pixels it is to have. */
  lampsAgain(): void { this.#lamps.paint(); }
  /** The panel of lamps drawn larger elsewhere (the tour's strip); its size here, in px. */
  lampsInto(c: HTMLCanvasElement, k: number): void { this.#lamps.into(c, k, true); }
  get lampsSize(): { w: number; h: number } { return this.#lamps.size; }
  /** An instrument's dial in the bar, where it has one there. */
  dialOf(id: string): HTMLElement | null { return this.#inst.get(id)?.button ?? null; }
  get lampsAt(): HTMLElement { return this.#lamps.root; }
  /** Slide a phone's row until an instrument is in sight; null: back to where it stood, unless a finger has moved it since. */
  slideTo(node: Element | null): void {
    const row = this.root.querySelector<HTMLElement>('.mc-swipe'), slid = this.#slid; if (!row) return;
    if (!node) { if (slid && Math.abs(row.scrollLeft - slid.put) < 2) row.scrollLeft = slid.was; this.#slid = null; return; }
    if (!row.contains(node)) return; const was = slid?.was ?? row.scrollLeft; node.scrollIntoView({ block: 'nearest', inline: 'center' }); this.#slid = { was, put: row.scrollLeft };
  }
  /** Where the tour can be had again: the Guide's key (a phone's sheet of the rest) rings twice; the tour is the first thing in it. */
  hintTour(): void { const at = this.#guide?.getClientRects().length ? this.#guide : this.root.querySelector<HTMLElement>('.mc-more'); at?.classList.add('mc-hint'); window.setTimeout(() => at?.classList.remove('mc-hint'), 2600); }
  spans(): void { const now = this.host.spanNow(); for (const [k, b] of this.#spans) b.classList.toggle('on', k === now); }
  /** Turn every needle, and light every lamp, to the day pointed at. */
  needles(): void {
    for (const [id, { gauge }] of this.#inst) turnGauge(gauge, back => this.host.reading(id, back)); this.#lamps.paint(); this.host.turnAll(); this.host.turnCompass(); this.host.horizon?.()?.turn();
    const under = this.#under && this.#inst.get(this.#under); if (under) this.host.hover(this.#under, under.button);
  }

  /** The bar at the size its window takes: what must fit is made to (#settle), then the room left over goes to all of it alike, up to its own size. */
  fit(): void {
    const root = this.root; if (!root.clientWidth || compactBar()) { root.style.removeProperty('--bar-zoom'); return; }
    // Measured with every deck at its own width; where it takes several lines, each of them reaches both edges (`wrapped`, as the live view's: styles.css).
    root.classList.remove('wrapped'); this.#settle(); const now = Number(root.style.getPropertyValue('--bar-zoom')) || 1, to = (z: number): void => root.style.setProperty('--bar-zoom', z.toFixed(2)), line = this.#line(); root.classList.toggle('wrapped', !line); if (now >= 1 || !line) return;
    let zoom = now; while (zoom < 0.995) { to(zoom + 0.01); if (!this.#line()) { to(zoom); return; } zoom += 0.01; }
  }
  /** In how many lines the decks in sight stand. */
  #lines(): number { let n = 0, top = -Infinity; for (const d of [...this.root.children] as HTMLElement[]) if (d.offsetWidth > 0 && d.offsetTop > top + 12) { top = d.offsetTop; n++; } return n; }
  #line(): boolean { return this.#lines() <= 1; }
  /**
   * One line of decks where that can be had: a little smaller first, then without the last instruments pinned (the panel of lamps still holds
   * them all). A window too narrow even for that lets the decks wrap, into two lines and no more.
   */
  #settle(): void {
    const root = this.root;
    const keys = this.#pinned(this.host.coin()).reverse().flatMap(id => { const k = this.#inst.get(id); return k ? [k.button] : []; });
    const decks = [...root.children] as HTMLElement[], one = (): boolean => this.#line();
    // The last instrument of a deck with an odd number of them has both rows to itself, as the gauge of all signals has, instead of a hole under it.
    const show = (away: number): void => { keys.forEach((k, i) => setHidden(k, i < away)); for (const d of decks) { const own = [...d.querySelectorAll<HTMLElement>('.mc-inst')], seen = own.filter(k => !k.hidden); if (!own.length) continue; setHidden(d, !seen.length); for (const k of own) k.classList.toggle('mc-tall', seen.length % 2 === 1 && k === seen.at(-1)); } };
    const wrap = (): void => { show(away = 0); while (this.#lines() > 2 && away < keys.length) show(++away); };
    let zoom = 1, away = 0; const to = (z: number): void => { zoom = z; root.style.setProperty('--bar-zoom', z.toFixed(2)); }, smaller = (least: number, by = 0.03): void => { while (!one() && zoom > least) to(zoom - by); }, far = this.#far;
    // Horizon's deck comes last: what stands in the bar without it stands there with it, a little smaller where it must be.
    if (far) setHidden(far, true); to(1); show(0); smaller(0.91); while (!one() && away < keys.length) show(++away); smaller(0.85); if (!one()) wrap(); if (!far) return;
    const was = zoom, line = one(), high = root.offsetHeight, fits = (): boolean => line ? one() : root.offsetHeight <= high; setHidden(far, false); if (fits()) return; if (line) smaller(0.845, 0.01); if (fits()) return;
    // Where that is not enough, a member's last instruments give it their place; whoever has no pass loses nothing for it, and finds it in the guide.
    if (this.host.horizon?.()?.own) { while (!fits() && away < keys.length) show(++away); if (!fits()) wrap(); } else { setHidden(far, true); to(was); }
  }
}
