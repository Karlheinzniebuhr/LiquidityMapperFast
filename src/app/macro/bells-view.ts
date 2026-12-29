import { el, setHidden } from '../dom.ts';
import { HoverCard } from '../hovercard.ts';
import { t, tn } from '../i18n.ts';
import type { InfoLine } from '../infobox.ts';
import { toast } from '../toast.ts';
import { finished } from './bell-figures.ts';
import { bellsWide, holdsOf, paintHeights, paintHold, paintLine, paintThreads, type BellLine, type BellMark, type Hold } from './bell-paint.ts';
import { bellWatch, type BellHost, type BellWatch } from './bell-watch.ts';
import { rangOn, rangSays, whenRings, whenShort } from './bell-words.ts';
import { openBells } from './bells-card.ts';
import { ENDS, REACH, pastOf, rangOf, withBell, withLine, type Bells, type End, type Figures, type Past } from './bells.ts';
import { DAY } from './candles.ts';
import type { ChartBells, GuestRoom, Pointer, StripRoom } from './chart.ts';
import { dayWords, isoDay, macroPrice } from './dates.ts';
import type { Key } from './followed-view.ts';
import type { MacroPage } from './page.ts';
import { MACRO_KEY } from './state.ts';
import { pressSays } from './streak-card.ts';
import { BACK } from './streaks.ts';
import { TOGETHER } from './together.ts';
import { heatInks } from './together-map.ts';
import type { AllStrip } from './together-strip.ts';

/** A hand that moved this far (px) pulls a line; less is a press. A line is taken this near it with a mouse; a finger takes it by its bell, for along the line it moves the chart. */
const PULLS = 3, PULLS_TOUCH = 6, NEAR = 4;
/** What a finger's way counts of a mouse's: it is as wide as many steps of the scale are high. */
const FINGER = 0.4;
/** How near a bell on the price, or its day's dot on the line, a mouse and a finger press it, and how near its thread a mouse is on it (px). */
const ON_BELL = 10, ON_BELL_TOUCH = 20, ON_DOT = 6, ON_DOT_TOUCH = 14, ON_THREAD = 3;
/** How long a bell's days stay once the mouse has left it, for a hand on its way to one of them (ms). */
const LINGERS_MS = 1600;

/** How long a bell swings once it is struck (ms), how far to each side at first (radians), and how often a second. */
const SWINGS_MS = 1500, LEANS = 0.5, BEATS = 2.6;

const HOW = (): string => t('Drag to move the line. Press to turn the bell on or off.');
/** A day a bell rang on, as it was drawn last: where its bell stands over the price, and where its thread begins. */
interface Spot { readonly day: number; readonly x: number; readonly top: number; readonly foot: number }
interface Under { readonly end: End; /** The day pointed at, or -1 on the line between them. */ readonly day: number }

/**
 * The bells on Bitcoin's chart. Across the strip of all signals lie two lines, one for a high reading and one for a low, each with its bell at its right end.
 * The bell or line the pointer or the keyboard is on shows every day it rang on, or would have: a thread goes up from the strip to the price of that day, with
 * a bell there. Such a day can be pressed, and shows what followed the earlier ones (followed-view.ts). The days stay for a hand on its way to one of them;
 * after a line was pulled, and under a finger, until something else on the chart is pressed.
 */
export class BellsView implements ChartBells {
  readonly root = el('div', { class: 'mc-bells' });
  readonly #hands: Readonly<Record<End, HTMLElement>>;
  /** The bell the pointer is on; what of its line and days it is on, on the chart; the one the keyboard is on; the one its list points at; the one whose days are kept; and the one the pointer has just left. */
  #over: End | null = null; #under: Under | null = null; #held: End | null = null; #listed: End | null = null; #kept: End | null = null; #left: End | null = null;
  #was: End | null = null; #leaves = 0; #asked: 'asked' | 'seen' | '' = ''; /** The day the keyboard is on; -1: on the bell itself. */ #chosen = -1; #spots: readonly Spot[] = []; #card: HoverCard | null = null;
  #pull: { end: End; y: number; at: number; per: number; moved: boolean } | null = null;
  readonly #past = new Map<End, { key: readonly unknown[]; past: Past | null }>(); #struck: { ends: readonly End[]; at: number } | null = null;
  /** What judges the bells and makes them ring, on either view of the page. */
  readonly watch: BellWatch;
  constructor(private page: MacroPage, private strip: AllStrip, host: BellHost) {
    this.watch = bellWatch(host); this.watch.onRing = ends => this.#swing(ends); this.watch.listen(() => { if (page.shown) page.stripKeys(); });
    this.#hands = { high: this.#hand('high'), low: this.#hand('low') }; this.root.append(this.#hands.high, this.#hands.low);
    // Set in another tab: here too, at once, or when somebody looks at this one again.
    window.addEventListener('storage', e => { if (e.key === MACRO_KEY) page.settings.reread(); }); document.addEventListener('visibilitychange', () => { if (!document.hidden) page.settings.reread(); });
  }

  // ---- what there is to tell -------------------------------------------------------------------------------------------------------

  /** Whether the chart is one the bells are for. */
  get here(): boolean { return this.page.coin === 'BTC'; }
  get bells(): Bells { return this.page.settings.state.bells; }
  get lit(): End | null { return this.#pull?.end ?? this.#over ?? this.#under?.end ?? this.#listed ?? this.#held ?? this.#kept ?? this.#left; }
  /** The day of the bell shown that a pointer or the keyboard is on; -1: none. */
  get #on(): number { return this.#pull ? -1 : this.#under?.day ?? (this.#over ? -1 : this.#held ? this.#chosen : -1); }
  /** What the bells are judged by on the days the chart shows: up to the last that is over, or to the one it is cut at. */
  get figures(): Figures { const { page } = this, { days } = page; return { from: days.from, n: page.asOf === null ? finished(days, Date.now()) : days.n, read: page.votes?.read ?? null }; }
  /** All a bell would have done on those days; kept until something it is made of changes. */
  past(end: End): Past | null {
    const b = this.bells, f = this.figures, held = this.#past.get(end), key: readonly unknown[] = [f.read, f.n, b[end]];
    if (held && held.key.every((v, i) => v === key[i])) return held.past; const past = pastOf(end, b, f); this.#past.set(end, { key, past }); return past;
  }
  /** Whether a bell was on when a day that rings it was over: on the days before that it only would have rung. */
  rang(end: End, day: number): boolean { const from = this.bells.on[end]; return !!from && isoDay(this.page.days.from + day * DAY) >= from; }
  #set(next: Bells): void { if (next !== this.bells) this.page.settings.set({ bells: next }); }
  turn(end: End): void { this.#set(withBell(this.bells, end, !this.bells.on[end], Date.now())); }
  /** Turned by its bell on the chart: where it rings is said there, as its list does. */
  #pressBell(end: End): void { this.turn(end); if (this.bells.on[end]) toast(t('The bell is on. It rings while this page is open.'), { ms: 5000 }); }
  /** The bells were set anew: drawn again, and one that has just come on is looked at. */
  changed(): void { this.#chosen = -1; this.place(); this.page.chart.invalidateOver(); this.watch.changed(); }
  /** Whether one is on. */
  get any(): boolean { return Object.keys(this.bells.on).length > 0; }
  /** The list of them, beside the key it is opened with. Asked for by a message that one rang (no key), it brings Bitcoin's chart with it. */
  open(at?: HTMLElement): void { const { page } = this; void (this.here ? Promise.resolve() : page.setCoin('BTC')).then(() => { openBells(page, at ?? page.bellKey); }); }
  /** The Test key: one that is on, or either, is heard, seen and told as on the last day it would have rung. */
  test(): void {
    const on = ENDS.filter(end => this.bells.on[end]), ends = on.length ? on : ENDS, last = ends.map(end => ({ end, day: this.past(end)?.rings.at(-1) ?? -1 })).sort((a, b) => b.day - a.day)[0]!;
    this.watch.sound(ends); toast(last.day >= 0 ? `${t('This is a test.')} ${rangOn(rangOf(last.end, this.bells, this.figures, last.day))}` : t('This is how a bell rings.'), { ms: 9000 });
  }
  /** Struck, a bell swings for a moment. */
  #swing(ends: readonly End[]): void { if (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches) return; const own = this.#struck = { ends, at: performance.now() }, tick = (): void => { if (this.#struck !== own) return; if (performance.now() - own.at > SWINGS_MS) this.#struck = null; else requestAnimationFrame(tick); this.page.chart.invalidateOver(); }; tick(); }
  #leans(end: End): number { const s = this.#struck; if (!s?.ends.includes(end)) return 0; const q = (performance.now() - s.at) / SWINGS_MS; return q >= 1 ? 0 : LEANS * (1 - q) ** 2 * Math.sin(q * SWINGS_MS / 1000 * BEATS * 2 * Math.PI); }
  /** How often a bell would have rung so far, and when last. */
  often(end: End): string { const last = this.past(end)?.rings.at(-1), times = this.#times(end); return last === undefined ? times : `${times} · ${t('last on {day}', { day: dayWords(this.page.days.from + last * DAY) })}`; }
  #times(end: End): string { const p = this.past(end); return !p ? '' : p.rings.length ? tn(p.rings.length, 'once so far', '{n} times so far') : t('never so far'); }
  /** What the strip's heading says while one of its bells is shown, the fullest first: there is not always room. */
  get said(): string[] { const { lit } = this; if (!lit) return []; const at = this.bells[lit], short = whenShort(lit, at), often = this.often(lit); return often ? [`${whenRings(lit, at)} · ${often}`, `${short} · ${often}`, `${short} · ${this.#times(lit)}`, short] : [whenRings(lit, at), short]; }

  // ---- on the chart ----------------------------------------------------------------------------------------------------------------

  /** They hang on the strip of all signals while it is drawn, and not in the course's own pictures. */
  get shown(): boolean { const { page } = this; return this.here && page.mapped && !page.chart.led; }
  #room(): StripRoom | null { return this.shown ? this.page.chart.roomOf(TOGETHER) : null; }
  /** How much of the plot's right end is theirs (px): a place led about right of today keeps clear of it. */
  get room(): number { return this.#room() ? bellsWide(this.page.chart.narrow) : 0; }
  get column(): number { return this.shown ? bellsWide(this.page.chart.narrow) : 0; }
  /** Where the two lines' bells hang in it. */
  #holds(r: StripRoom, y = this.strip.lineY(r)): Readonly<Record<End, Hold>> { return holdsOf(r, { high: y(this.bells.high / 100), low: y(this.bells.low / 100) }, r.top + this.page.chart.keysFoot); }
  /** The parts of the page that a hand and the keyboard take hold of, over what the chart draws. */
  place(): void {
    const r = this.#room(), holds = r && this.#holds(r), b = this.bells; if (!r) this.#kept = this.#left = null;
    for (const end of ENDS) {
      const n = this.#hands[end]; setHidden(n, !holds); if (!holds) continue; const at = b[end], h = holds[end], box = { left: h.x, top: h.y, width: h.w, height: h.h };
      for (const k of ['left', 'top', 'width', 'height'] as const) { const v = `${box[k]}px`; if (n.style[k] !== v) n.style[k] = v; }
      if (n.ariaValueNow !== String(at)) n.ariaValueNow = String(at); const said = [`${at}, ${b.on[end] ? t('bell on') : t('bell off')}`, ...(this.#held === end && this.#chosen >= 0 ? [dayWords(this.page.days.from + this.#chosen * DAY)] : [])].join(', '); if (n.ariaValueText !== said) n.ariaValueText = said;
    }
  }
  #again(): void { this.page.chart.invalidateOver(); }
  /** The bells' list points at one. */
  point(end: End | null): void { if (end !== this.#listed) { this.#listed = end; this.#again(); } }
  /** Its days stay until they are let go. `asked`: for as long as what followed one of them is shown. */
  #keep(end: End | null, asked: 'asked' | 'seen' | '' = ''): void { this.#kept = end; this.#asked = asked; if (!end) this.#left = null; this.#again(); }
  /** Escape. `lines`: it has just let go of what followed, and with it go the days that were kept for that. */
  letGo(lines = false): boolean { if (!this.#kept || (lines && !this.#asked)) return false; this.#keep(null); return true; }
  /** What followed was taken away, by whatever hand: the days kept for it go too. */
  #abide(): void { if (!this.#asked) return; if (this.page.followed.shown) this.#asked = 'seen'; else if (this.#asked === 'seen') { this.#kept = null; this.#asked = ''; } }
  /** The pointer came to a bell or left it: its days stay for a moment. */
  #hover(): void {
    const on = this.#over ?? this.#under?.end ?? null; if (on) { this.#was = on; this.#left = null; window.clearTimeout(this.#leaves); return; }
    if (!this.#was) return; this.#left = this.#was; this.#was = null; window.clearTimeout(this.#leaves); this.#leaves = window.setTimeout(() => { this.#left = null; this.#again(); }, LINGERS_MS);
  }

  #hand(end: End): HTMLElement {
    const [lo, hi] = REACH[end], n = el('div', { class: 'mc-bell-hand', tabIndex: 0, role: 'slider', ariaLabel: end === 'high' ? t('Bell for a high reading of all signals') : t('Bell for a low reading of all signals'), tip: HOW() }); n.ariaValueMin = String(lo); n.ariaValueMax = String(hi); n.ariaOrientation = 'vertical'; n.dataset.end = end;
    const over = (on: End | null): void => { this.#over = on; this.#hover(); this.#again(); }, focus = (on: End | null): void => { this.#held = on; this.#chosen = -1; this.place(); this.#again(); };
    n.onpointerenter = e => { if (e.pointerType !== 'touch') over(end); }; n.onpointerleave = () => { if (!this.#pull) over(null); }; n.onfocus = () => { if (!n.dataset.hand) focus(end); }; n.onblur = () => { delete n.dataset.hand; focus(null); };
    // In the hand it says how often it would have rung: its tip, which a finger held still would bring, is out of the way until it is let go.
    n.onpointerdown = e => { if (e.button > 0 || !this.#take(end, e.clientY, e.pointerType === 'touch')) return; n.setPointerCapture(e.pointerId); n.dataset.hand = 'yes'; delete n.dataset.tip; n.focus({ preventScroll: true }); e.preventDefault(); };
    n.onpointermove = e => this.#move(e.clientY, e.pointerType === 'touch');
    const up = (e: PointerEvent): void => { n.dataset.tip = HOW(); const g = this.#pull; if (!g) return; if (e.pointerType === 'touch') { this.#over = null; this.#keep(end); } this.#let(); if (e.type === 'pointerup' && !g.moved) this.#pressBell(end); }; n.onpointerup = n.onpointercancel = up;
    n.onkeydown = e => {
      if (e.altKey || e.ctrlKey || e.metaKey) return; if (this.#held !== end) { delete n.dataset.hand; focus(end); }
      const at = this.bells[end], to = e.key === 'ArrowUp' ? at + 1 : e.key === 'ArrowDown' ? at - 1 : e.key === 'PageUp' ? at + 5 : e.key === 'PageDown' ? at - 5 : e.key === 'Home' ? lo : e.key === 'End' ? hi : null, along = e.key === 'ArrowLeft' ? -1 : e.key === 'ArrowRight' ? 1 : 0, press = e.key === 'Enter' || e.key === ' ';
      if (e.key === 'Escape' && this.#chosen >= 0) this.#choose(-1); else if (to !== null) this.#set(withLine(this.bells, end, to, Date.now())); else if (along) this.#step(along); else if (press && this.#chosen >= 0) this.#follow(end, this.#chosen, false); else if (press) this.#pressBell(end); else return;
      e.preventDefault(); e.stopPropagation();
    };
    return n;
  }
  /** The keyboard goes along the days in sight, from the bell to the newest first. */
  #step(along: 1 | -1): void { const days = this.#spots.map(s => s.day), at = days.indexOf(this.#chosen); this.#choose(at < 0 ? (along < 0 ? days.at(-1) ?? -1 : -1) : days[Math.max(0, at + along)] ?? -1); }
  #choose(day: number): void { this.#chosen = day; this.place(); this.#again(); }

  // ---- a line in the hand ----------------------------------------------------------------------------------------------------------

  #take(end: End, y: number, touch: boolean): boolean { const r = this.#room(); if (!r) return false; const f = this.strip.lineY(r); this.#pull = { end, y, at: this.bells[end], per: 100 / (f(0) - f(1)) * (touch ? FINGER : 1), moved: false }; this.#again(); return true; }
  #move(y: number, touch: boolean): void { const g = this.#pull; if (!g || (!g.moved && Math.abs(g.y - y) < (touch ? PULLS_TOUCH : PULLS))) return; g.moved = true; this.#set(withLine(this.bells, g.end, g.at + (g.y - y) * g.per, Date.now())); }
  /** Pulled, its days stay to be looked at. */
  #let(): void { const g = this.#pull; this.#pull = null; if (g?.moved) this.#keep(g.end); else this.#again(); }
  /** What of the bells is at a place of the chart itself: a day of the one shown, by its bell, its dot on the line or its thread; or a line where it is drawn across, up to today. Right of today the room is for a price supposed there. */
  #at(x: number, y: number, touch: boolean): Under | null {
    const r = this.#room(); if (!r || x >= r.plotW) return null; const { lit } = this;
    if (lit) {
      const [bell, dot] = touch ? [ON_BELL_TOUCH, ON_DOT_TOUCH] : [ON_BELL, ON_DOT]; let best: Spot | null = null, near = 1;
      for (const s of this.#spots) { const d = Math.min(Math.hypot(s.x - x, s.top - y) / bell, Math.hypot(s.x - x, s.foot - y) / dot); if (d <= near) { near = d; best = s; } } best ??= touch ? null : this.#spots.find(s => Math.abs(s.x - x) <= ON_THREAD && y > s.top && y < s.foot) ?? null; if (best) return { end: lit, day: best.day };
    }
    if (touch || y < r.top || y >= r.top + r.h || x >= r.view.xOf(r.days.from + r.days.n * DAY, r.plotW)) return null; const f = this.strip.lineY(r), holds = this.#holds(r, f);
    const end = ENDS.find(end => x < holds[end].x && (this.bells.on[end] || lit === end) && Math.abs(f(this.bells[end] / 100) - y) <= NEAR); return end ? { end, day: -1 } : null;
  }
  heed(q: Pointer | null): boolean { this.#under = q && !q.touch && !this.#pull ? this.#at(q.x, q.y, false) : null; this.#hover(); return this.#under !== null || this.#pull !== null; }
  /** A mouse takes the line itself. From a bell over the price, or its thread, the chart is moved as from anywhere. */
  grab(x: number, y: number, touch: boolean): boolean { const r = touch ? null : this.#room(), at = r && y >= r.top ? this.#at(x, y, false) : null; if (at) this.#take(at.end, y, false); return at !== null; }
  pull(_x: number, y: number): void { this.#move(y, false); }
  drop(): void { this.#let(); }
  /** A press on one of its days shows what followed the earlier ones, and again lets go of it; on the line, what followed at that height, as anywhere in the strip. Anything else pressed on the chart lets go of the days kept. */
  click(x: number, y: number, touch: boolean): boolean {
    const at = this.#at(x, y, touch); if (!at) { if (this.#kept) this.#keep(null); return false; } if (!touch) this.#keep(null);
    if (at.day >= 0) { this.#follow(at.end, at.day, touch); if (this.page.followed.does(this.#asks(at.end, at.day)) === 'hide') this.#keep(at.end, 'asked'); } else { const { page } = this, { chart, days } = page; page.followed.press(page.followed.aim({ id: TOGETHER, at: this.bells[at.end] / 100, day: Math.min(days.n - 1, Math.floor((chart.view.tOf(x, chart.plotW) - days.from) / DAY)), color: heatInks(page.palette)[at.end], touch }), { x, touch }); } return true;
  }
  /** What such a press asks: of the days the bell rang on, by the same rule. */
  #asks(end: End, day: number): Key { return { id: TOGETHER, at: this.bells[end] / 100, day, color: heatInks(this.page.palette)[end], way: { kind: 'cross', side: end === 'high' ? 'above' : 'below', days: 0 }, least: BACK }; }
  #follow(end: End, day: number, touch: boolean): void { this.page.followed.press(this.#asks(end, day), { x: this.#spots.find(s => s.day === day)?.x ?? 0, touch }); }
  cursor(x: number, y: number): string { if (this.#pull) return 'ns-resize'; const at = this.#at(x, y, false); return !at ? '' : at.day >= 0 ? 'pointer' : 'ns-resize'; }

  // ---- what is drawn ---------------------------------------------------------------------------------------------------------------

  /** The two lines as they are drawn: `y` is the reading's scale. On a picture of the page a bell that is off says nothing. */
  #lines(r: StripRoom, y: (v: number) => number): BellLine[] {
    const b = this.bells, { lit } = this, x = this.#x(r, r.plotW), holds = this.#holds(r, y);
    return (['low', 'high'] as const).filter(end => b.on[end] || lit === end || !this.page.chart.pictured).map(end => ({ end, at: b[end], y: y(b[end] / 100), on: !!b.on[end], lit: lit === end, swing: this.#leans(end), hold: holds[end], today: r.view.xOf(r.days.from + r.days.n * DAY, r.plotW), days: (this.past(end)?.rings ?? []).map(day => ({ x: x(day), rang: this.rang(end, day) })) }));
  }
  /** The readings whose heights stand on the scale: those of the lines drawn across. */
  get told(): number[] { const { lit } = this; return this.shown ? ENDS.filter(end => this.bells.on[end] || lit === end).map(end => this.bells[end] / 100) : []; }
  /** The bells of the two lines, once the strip has drawn all else of its own. */
  hang(ctx: CanvasRenderingContext2D, r: StripRoom, y: (v: number) => number): void { if (!this.shown) return; const inks = heatInks(r.p); const lines = this.#lines(r, y); for (const l of lines) paintHold(ctx, l, inks[l.end], r.p); paintHeights(ctx, lines, inks, r.p, r); }
  /** The lines across the strip of all signals. */
  across(ctx: CanvasRenderingContext2D, r: StripRoom, y: (v: number) => number): void { if (!this.shown) return; const inks = heatInks(r.p); for (const l of this.#lines(r, y)) paintLine(ctx, l, inks[l.end], r.p); }
  #x(r: Pick<StripRoom, 'view' | 'days'>, wide: number): (day: number) => number { return d => r.view.xOf(r.days.from + (d + 0.5) * DAY, wide); }
  /** From every day the bell shown rang on, or would have, a thread from its line up to the price of that day; and what is told of the one pointed at. */
  threads(ctx: CanvasRenderingContext2D, r: GuestRoom): void {
    this.#abide(); const { lit } = this, past = lit && this.here && !this.page.chart.led ? this.past(lit) : null; if (!lit || !past) { this.#spots = []; this.#card?.hide(); return; }
    // Where the strip is not drawn (the list is open, and it is folded away), they begin at the plot's foot.
    const room = this.#room(), foot = room ? this.strip.lineY(room)(this.bells[lit] / 100) : r.h, x = this.#x(r, r.w), ink = heatInks(r.p)[lit], on = this.#on;
    const marks = past.rings.flatMap((day): BellMark[] => { const at = x(day); return at < -6 || at > r.w + 6 ? [] : [{ day, x: at, from: foot, price: this.#priceAt(r, lit, day, at), end: lit, ink, rang: this.rang(lit, day) }]; }), tops = paintThreads(ctx, marks, this.page.chart.named, r.p, r.h, r.narrow, on);
    this.#spots = marks.map((m, i) => ({ day: m.day, x: m.x, top: tops[i]!, foot })); const spot = this.#spots.find(s => s.day === on); if (!spot) { this.#card?.hide(); return; }
    const box = this.page.chart.over.getBoundingClientRect(); (this.#card ??= new HoverCard()).show(this.#daySays(lit, on), box.left + spot.x, box.top + spot.top, lit === 'low');
  }
  #daySays(end: End, day: number): InfoLine[] {
    const { page } = this; return [{ text: dayWords(page.days.from + day * DAY), bold: true }, { text: rangSays(rangOf(end, this.bells, this.figures, day)), wrap: true }, { label: t('Price'), text: macroPrice(page.days.c[day]!) },
      { text: this.rang(end, day) ? t('The bell was on and rang.') : t('The bell was not on: it would have rung.'), wrap: true }, ...pressSays(page.followed.does(this.#asks(end, day)), false)];
  }
  /** The price a day's bell stands at: over the candle that holds the day for a high, under it for a low. */
  #priceAt(r: GuestRoom, end: End, day: number, x: number): number { const { chart } = this.page, under = chart.barUnder(x), k = under?.bars; return r.view.yOf(k ? (end === 'high' ? k.h[under.i]! : k.l[under.i]!) : chart.closeOn(day), r.h); }
}
