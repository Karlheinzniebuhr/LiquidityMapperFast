import { compactBar } from '../device.ts';
import { el, setHidden } from '../dom.ts';
import { distToSegment } from '../draw/geometry.ts';
import { HoverCard } from '../hovercard.ts';
import { t, tn } from '../i18n.ts';
import type { InfoLine } from '../infobox.ts';
import { openMenu } from '../menu.ts';
import type { SpanChoice } from './bar.ts';
import { DAY } from './candles.ts';
import type { GuestRoom, MacroChart, Pointer } from './chart.ts';
import { dayWords, macroPrice, monthWords } from './dates.ts';
import { countOn, momentOn, momentsOf, pathsOf, reachOf, type Moment, type Path } from './followed.ts';
import { endsWide, grewText, paintDay, paintDots, paintEnds, paintLevel, paintLitPath, paintMoments, paintPaths, paintStart, strength, xOf, type Figure, type Hand, type Lay } from './followed-paint.ts';
import type { Signal } from './compass-file.ts';
import { signalName } from './compass-view.ts';
import type { MacroPage } from './page.ts';
import { FOLLOWED_MONTHS, type FollowedMonths } from './state.ts';
import type { Asked, Press } from './streak-card.ts';
import type { ByDay, Side } from './streaks.ts';

/** What a press asks about: a line over the price by its id on the chart, or a level across a strip by the strip's; the day pressed on, and the side it had gone to. `mark`: a signal of the Compass, whose own days it is about. */
export interface Key { readonly id: string; readonly at: number | null; readonly day: number; readonly to: Side; readonly color: string; readonly mark?: Signal }
/** The same, from what the card of that place says (streak-card.ts): the side it speaks of while a stretch there is under way, and once that is over the way back. */
export const keyOf = ({ id, at, day, color, streak: { side, now } }: Asked): Key => ({ id, at, day, color, to: now ? side : side === 'below' ? 'above' : 'below' });
interface Asks { readonly name: string; readonly level: string | null; readonly mark: string | null; readonly color: string; readonly read: ByDay; readonly line: ByDay }
/** What is shown: the moment it starts from (null: none by the day the chart is cut at), its price, how many days on the lines run, and the earlier times with what each is called. */
interface Shown extends Asks { readonly moments: readonly Moment[]; readonly at: Moment | null; readonly paths: readonly Path[]; readonly all: number; readonly price: number; readonly days: number; readonly names: readonly string[] }
interface Window { readonly t0: number; readonly t1: number }
/** Where the chart stood before it went to the lines, to go back to; `to`: where it went. */
interface Back extends Window { readonly span: SpanChoice | null; readonly auto: boolean; readonly prices: MacroChart['prices']; readonly to: Window }

/** How far off a line a pointer or a finger still means it (px); and the time the lines take to be drawn (ms). */
const NEAR = 9, NEAR_TOUCH = 18, GROWS_MS = 1100;
/** The price scale makes room for a rise up to this multiple of the price they start from: a time that went further leaves at the top. */
const MOST_UP = 4;
const MONTH = 30.4375;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const still = (): boolean => document.hidden || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
const stands = (v: Window, w: Window): boolean => Math.abs(v.t0 - w.t0) + Math.abs(v.t1 - w.t1) < 0.03 * (w.t1 - w.t0);

/**
 * What followed the earlier times: a press on a line over the price, or on a level in a strip, lays what the price did after each earlier time it had
 * crossed it that way on this time's day and price, months into the days to come. It is no forecast and does not look like one: a line a time, each
 * with its year and how far it had gone, no middle and no range; this time's own candles run among them. With the chart cut at a day of the past
 * it shows what was known on that day. While it is up its row in the legend says what it speaks of; a second press, Escape or the row's × lets it go,
 * and the chart goes back to where it stood unless a hand has moved it since.
 */
export class FollowedView {
  #key: Key | null = null; #now: Shown | null = null; #back: Back | null = null;
  /** Days after the start the pointer is on (-1: none), the line it means, on which side of it that day's figures stand, where the arrows of the other moments are, and since when the lines are being drawn. */
  #day = -1; #lit = -1; #side: 1 | -1 = -1; #spots: readonly { readonly x: number; readonly y: number; readonly m: Moment }[] = []; #begun = 0; #card: HoverCard | null = null;
  #said = ''; #built: boolean | null = null; readonly #words = el('span', { class: 'mc-hz-words' }); readonly #far = el('button', { type: 'button', class: 'mc-by' }); readonly #mark = el('span', { class: 'mc-fw-key' });
  constructor(private page: MacroPage) { this.#far.onclick = () => this.#menu(); }

  // ---- what there is ---------------------------------------------------------------------------------------------------------------

  /** Whether it is up. */
  get on(): boolean { return this.#key !== null; }
  /** While a day of theirs is pointed at the chart does not make way for what the row says of it, or it would move under the pointer. */
  get pointed(): boolean { return this.#day >= 0; }
  /** What a press on something would do: nothing where there was no earlier time. */
  does(q: Key): Press { const made = this.#made(q); return !made?.paths.length ? null : this.#shows(q, made.at!) ? 'hide' : 'see'; }
  #shows(q: Key, at: Moment): boolean { const had = this.#key; return had !== null && this.#now?.at?.day === at.day && had.id === q.id && had.mark === q.mark && (had.at === null) === (q.at === null) && (q.at === null || Math.abs(q.at - had.at!) < 1e-6 * Math.max(1, Math.abs(q.at))); }
  /** What is asked about as it is drawn now; null once it is not. */
  #asks(k: Key): Asks | null {
    const { chart, days: { c } } = this.page; if (k.at === null) { const l = chart.lines.find(q => q.id === k.id); return l ? { name: chart.nameOf(l), level: null, mark: null, color: l.color, read: i => c[i]!, line: i => l.data[i]! > 0 ? l.data[i]! : NaN } : null; }
    const s = chart.strips.find(q => q.id === k.id), v = k.at; return s ? { name: s.name, level: s.say(v), mark: k.mark ? signalName(k.mark) : null, color: s.color || k.color, read: i => { const q = s.data[i]!; return s.log && !(q > 0) ? NaN : q; }, line: () => v } : null;
  }
  #made(k: Key): Shown | null {
    const q = this.#asks(k), { days, settings } = this.page, { from, n, c } = days; if (!q || !n) return null;
    const { months, calm } = settings.state.followed, last = n - 1, moments = k.mark ? this.page.compass.signs(k.mark) : momentsOf(q.read, q.line, n), at = momentOn(moments, Math.min(k.day, last), k.to); if (!at) return { ...q, moments, at, paths: [], all: 0, price: NaN, days: 0, names: [] };
    // They run so many months past today where that was the last time, or past its own day where it is longer ago or was not the last.
    const span = Math.round(months * MONTH), age = last - at.day, ahead = momentOn(moments, last, k.to) === at && age <= span ? age + span : span, { paths, all } = pathsOf({ ...q, close: c, days: ahead, scaled: calm }, moments, at);
    const day = (m: { readonly day: number }): number => from + m.day * DAY, year = (m: { readonly day: number }): number => new Date(day(m)).getUTCFullYear(), others = (m: Path): readonly { readonly day: number }[] => [at, ...paths.filter(o => o !== m)], month = (m: { readonly day: number }): string => monthWords(day(m));
    const names = paths.map(m => !others(m).some(o => year(o) === year(m)) ? String(year(m)) : others(m).some(o => month(o) === month(m)) ? dayWords(day(m)) : month(m));
    return { ...q, moments, at, paths, all, price: c[at.day]!, days: ahead, names };
  }

  // ---- showing it and letting it go ------------------------------------------------------------------------------------------------

  /** A press on something: what followed is shown from the last such moment by the day pressed on, and pressed on again it goes. False where there was no earlier time. */
  press(q: Key): boolean {
    const next = this.#made(q); if (!next?.at || !next.paths.length) return false; if (this.#shows(q, next.at)) { this.letGo(); return true; }
    const from = this.#standing(); this.#key = q; this.#now = null; this.#begin(); this.page.refresh(); this.#look(from); return true;
  }
  #begin(): void { this.#begun = still() ? 0 : performance.now(); }
  /** `ms`: how long the chart takes to go back; 0 where something else moves it next. */
  letGo(ms?: number): boolean {
    if (!this.#key) return false; const back = this.#toGo; this.drop(); this.page.refresh(); if (back) this.#home(back, ms); return true;
  }
  /** Where the chart goes back to: nowhere once a hand has moved it. */
  get #toGo(): Back | null { const back = this.#back; return back !== null && stands(this.page.chart.view, back.to) ? back : null; }
  /** It goes at once, and the chart stays where it is: with the view, the coin, or what the tour and the course bring. */
  drop(): void { this.#key = this.#now = this.#back = null; this.#spots = []; this.page.chart.held = null; this.quiet(); }
  quiet(): void { this.#day = this.#lit = -1; this.#card?.hide(); }

  /** The page draws again, once its lines and strips are in place: the days may have changed, or the line is no longer drawn. */
  refresh(): void {
    const { page } = this, k = this.#key; if (!k) return; if (!page.days.n || page.course.running || page.tour.running) { this.drop(); return; }
    // Under the folded history the chart goes back unseen.
    if (page.folded) { const back = this.#toGo; this.drop(); if (back) queueMicrotask(() => this.#home(back, 0)); return; }
    // While a hand pulls a line they stay as they were, or the prices would move under it; once it lets go they start from the last time at the line's new place, and the chart goes there.
    if (page.pulling && this.#now) return; const was = this.#now?.at, now = page.settings.state.measure ? null : this.#made(k);
    if (!now) { const back = this.#toGo; this.drop(); if (back) queueMicrotask(() => this.#home(back)); return; }
    this.#now = now; page.chart.held = now.at && k.at !== null ? { id: k.id, at: k.at, day: k.mark ? -1 : now.at.day, color: now.color } : null; if (!was || !now.at || was.day === now.at.day) return;
    if (page.replaying) this.#begun = 0; else { this.#begin(); queueMicrotask(() => { if (this.#now === now) this.#look(this.#standing()); }); }
  }

  // ---- where the chart stands ------------------------------------------------------------------------------------------------------

  get #start(): number { return this.page.days.from + (this.#now?.at?.day ?? 0) * DAY; }
  get #wide(): number { return endsWide(this.#now?.names ?? []) + (this.page.chart.striped ? this.page.chart.endRoom : 0); }
  /** The days kept after today for the lines, and the room for the words at their ends. */
  get least(): number { const s = this.#now; return s?.at ? Math.max(0, s.at.day + s.days - (this.page.days.n - 1)) : 0; }
  get spare(): number { return this.least ? this.#wide : 0; }
  #standing(): Omit<Back, 'to'> { const { page } = this, { chart } = page, { t0, t1 } = chart.view; return { span: page.spanNow(), t0, t1, auto: chart.auto, prices: chart.prices }; }
  /** The stretch of time that holds all of them, and some of what came before: less of that where there is little room. */
  get #window(): Window | null {
    const s = this.#now, { chart } = this.page; if (!s?.at) return null; const long = s.days * DAY, lead = Math.max(45 * DAY, long * (chart.narrow ? 0.14 : 0.3)), t0 = this.#start - lead, room = Math.min(0.4, this.#wide / chart.plotW); return { t0, t1: t0 + (long + lead) / (1 - room) };
  }
  /** Go there, unless all of them are in sight already and wide enough; `anew`: from where it went before too. */
  #look(from: Omit<Back, 'to'>, anew = false): void {
    const w = this.#window, v = this.page.chart.view, held = this.#back, mine = held !== null && stands(from, held.to); if (!w) return; const end = this.#start + this.#now!.days * DAY;
    if (!(anew && mine) && v.t0 <= this.#start && v.t1 >= end && end - this.#start > 0.4 * (v.t1 - v.t0)) return; this.#back = { ...(mine ? held : from), to: w }; this.page.chart.go(w.t0, w.t1, 620);
  }
  #home(back: Back, ms?: number): void {
    const { page } = this, { chart } = page; if (!back.auto) { chart.go(back.t0, back.t1, 0); chart.prices = back.prices; chart.auto = false; chart.invalidate(); } else if (back.span) page.span(back.span, ms); else chart.go(back.t0, back.t1, ms);
  }

  // ---- in the legend ---------------------------------------------------------------------------------------------------------------

  /** Its row: what it speaks of, how many earlier times there were, how many stood higher on the day pointed at or at the end, and how many are not as old as that yet. */
  #sayings(s: Shown, slim: boolean): string[] {
    const { name, level, mark, at, paths, all } = s; if (!at) return [t('{name}: not crossed by then', { name })]; const day = dayWords(this.#start), low = at.to === 'below';
    const what = mark !== null ? t('{name}: {signal} on {day}', { name, signal: mark, day }) : level === null ? low ? t('{name}: price went below it on {day}', { name, day }) : t('{name}: price went above it on {day}', { name, day }) : low ? t('{name}: went below {level} on {day}', { name, level, day }) : t('{name}: went above {level} on {day}', { name, level, day });
    if (!paths.length) return [what, t('no earlier time')]; const on = this.#day, { up, of } = countOn(paths, on > 0 ? on : s.days);
    const times = [all > paths.length ? t('the last {k} of {n} earlier times', { k: paths.length, n: all }) : tn(all, '{n} earlier time', '{n} earlier times'), ...(this.page.settings.state.followed.calm ? [t('at today’s swings')] : []), ...(of ? [on > 0 ? tn(on, 'price was higher in {up} of {of} after {n} day', 'price was higher in {up} of {of} after {n} days', { up, of }) : t('price ended higher in {up} of {of}', { up, of })] : []), ...(of && of < paths.length ? [tn(paths.length - of, '{n} too recent', '{n} too recent')] : [])];
    return [what, ...(slim ? [times.join(' · ')] : times)];
  }
  say(): void {
    const s = this.#now, row = this.page.followedLine, slim = compactBar(), months = this.page.settings.state.followed.months, words = s ? this.#sayings(s, slim) : [], key = s ? `${slim}|${months}|${s.color}|${words.join('|')}` : ''; if (key === this.#said) return; this.#said = key;
    setHidden(row, !s); if (!s) return; if (this.#built !== slim) this.#build(row, slim); this.#far.textContent = tn(months, '{n} month', '{n} months'); this.#mark.style.setProperty('--key', s.color); this.#words.replaceChildren(...words.map(w => el('span', { textContent: w })));
  }
  #build(row: HTMLElement, slim: boolean): void {
    this.#built = slim; const name = t('What followed'), help = el('button', { type: 'button', class: 'script-row-about', ariaLabel: `${t('What this shows')}: ${name}`, tip: t('What this shows') }), off = el('button', { type: 'button', class: 'script-row-off', ariaLabel: `${t('Remove')}: ${name}`, tip: t('Remove') });
    help.onclick = () => this.page.toGuide('macro-followed'); off.onclick = () => { this.letGo(); }; this.#far.dataset.tip = t('How far ahead the lines run and how they are scaled'); row.classList.toggle('slim', slim);
    row.replaceChildren(this.#mark, el('span', { class: 'mc-hz-name', textContent: name }), this.#far, el('span', { class: 'script-row-tool mc-tools' }, help, off), this.#words);
  }
  #menu(): void {
    const { settings } = this.page, { followed } = settings.state, set = (next: Partial<typeof followed>): void => { const from = this.#standing(); settings.set({ followed: { ...settings.state.followed, ...next } }); this.#look(from, true); };
    openMenu(this.#far, [{ id: 'far', heading: true, label: t('How far ahead') }, ...FOLLOWED_MONTHS.map(m => ({ id: String(m), label: tn(m, '{n} month', '{n} months'), checked: m === followed.months })),
      { id: 'large', heading: true, label: t('How large') }, { id: 'was', label: t('As it was'), checked: !followed.calm, tip: t('How far the price actually moved each time') }, { id: 'calm', label: t('At today’s swings'), checked: followed.calm, tip: t('Price swings are largest in the early years. Each earlier line is scaled to match the price swings in the year before this crossing.') }], '', {
      onPreview: () => {}, onSelect: id => set(id === 'was' || id === 'calm' ? { calm: id === 'calm' } : { months: Number(id) as FollowedMonths }) }, 'left', { title: t('What followed') });
  }

  // ---- on the plot (for the chart's guest, ahead-view.ts) ---------------------------------------------------------------------------

  #lay(r: GuestRoom): Lay { return { r, from: this.#start, price: this.#now!.price }; }
  /** How much of the lines is drawn, 0 to 1. */
  get #grown(): number { return this.#begun ? clamp((performance.now() - this.#begun) / GROWS_MS, 0, 1) : 1; }
  reach(t0: number, t1: number): { readonly lo: number; readonly hi: number; readonly free: number } | null {
    const s = this.#now, { chart } = this.page, on = (time: number): number => (time - this.#start) / DAY - 0.5, all = s?.at ? reachOf(s.paths, on(t0), on(t1), MOST_UP) : null; if (!all) return null;
    // Only what stands under the legend needs room for it: the lines go apart to the right of that.
    const under = reachOf(s!.paths, on(t0), on(Math.min(t1, chart.view.tOf(chart.legendRight + 6, chart.plotW))), MOST_UP); return { lo: s!.price * all.lo, hi: s!.price * (under?.hi ?? 1), free: s!.price * all.hi };
  }
  /** Where the pointer is: on a day after the start the times are read on that day, and near a line that one is told of. A line of the chart's own under it has a card of its own. */
  heed(q: Pointer | null): void {
    const s = this.#now, { chart } = this.page; this.#day = this.#lit = -1; if (!s?.at || !s.paths.length) { this.#card?.hide(); return; }
    if (q && q.x < chart.plotW && (q.region === 'plot' || q.region === 'strip')) {
      const day = Math.floor((chart.view.tOf(q.x, chart.plotW) - this.#start) / DAY); if (day >= 0 && day <= s.days) this.#day = day;
      if (this.#day >= 0 && q.region === 'plot' && !chart.lineUnder(q.x, q.y, q.touch ? 12 : 5) && !this.#spotAt(q.x, q.y, q.touch)) this.#lit = this.#near(s, q);
    }
    // That day's figures stand left of the pointer and the card right of it; at the plot's left edge both go to the right, and where the card has no room there they change sides.
    this.say(); const path = s.paths[this.#lit], room = endsWide(s.names), close = !!q && q.x < room; this.#side = close ? 1 : -1; if (!path) { this.#card?.hide(); return; }
    const box = chart.over.getBoundingClientRect(), x = box.left + q!.x + (close ? room : 0), card = this.#card ??= new HoverCard(); card.show(this.#cardSays(s, path), x, box.top + q!.y); if (card.right < x) { if (close) card.hide(); else this.#side = 1; }
  }
  #near(s: Shown, { x, y, touch }: Pointer): number {
    const { chart } = this.page, v = chart.view, pw = chart.plotW, ph = chart.plotH, at = (k: number, g: number): { x: number; y: number } => ({ x: v.xOf(this.#start + (k + 0.5) * DAY, pw), y: v.yOf(s.price * g, ph) }); let best = -1, off = touch ? NEAR_TOUCH : NEAR; const wide = Math.max(1, Math.ceil(off * (v.t1 - v.t0) / DAY / pw));
    s.paths.forEach(({ grew }, i) => { for (let k = Math.max(1, this.#day - wide); k <= Math.min(grew.length - 1, this.#day + wide); k++) { const d = distToSegment({ x, y }, { a: at(k - 1, grew[k - 1]!), b: at(k, grew[k]!) }); if (d < off) { off = d; best = i; } } }); return best;
  }
  /** One earlier time: how far it had gone by the day pointed at, its lowest and highest, and when it was over. */
  #cardSays(s: Shown, path: Path): InfoLine[] {
    const { days, settings } = this.page, on = Math.min(this.#day, path.grew.length - 1), far = (n: number): string => tn(n, 'after {n} day', 'after {n} days'), row = (label: string, g: number): InfoLine => ({ label, text: grewText(g), color: g >= 1 ? 'buy' : 'sell' }), low = s.at!.to === 'below';
    return [{ label: dayWords(days.from + path.day * DAY), text: '', bold: true, ink: s.color }, row(far(on), path.grew[on]!), ...(settings.state.followed.calm ? [{ label: t('as it was'), text: grewText(days.c[path.day + on]! / days.c[path.day]!), color: 'muted' as const }] : []),
      ...(path.low ? [{ ...row(t('Lowest close, {when}', { when: far(path.low) }), path.grew[path.low]!), rule: true }] : []), ...(path.high ? [{ ...row(t('Highest close, {when}', { when: far(path.high) }), path.grew[path.high]!), ...(path.low ? {} : { rule: true }) }] : []),
      ...(path.over > 0 ? [{ label: low ? t('Back above the line, {when}', { when: far(path.over) }) : t('Back below the line, {when}', { when: far(path.over) }), text: '' }] : [])];
  }
  behind(ctx: CanvasRenderingContext2D, r: GuestRoom): void {
    const s = this.#now, grown = this.#grown, old = this.#old; if (!s?.at || !s.paths.length) return; paintLevel(ctx, this.#lay(r), s.days); paintPaths(ctx, this.#lay(r), s.paths, s.color, grown < 1 ? s.days * (1 - (1 - grown) ** 2.2) : Infinity, old < s.days ? old : 0); if (grown < 1) this.page.chart.invalidate();
  }
  over(ctx: CanvasRenderingContext2D, r: GuestRoom): void {
    const s = this.#now, { chart, days } = this.page; this.#spots = []; if (!s?.at) return; const up = chart.bodyInk(true), down = chart.bodyInk(false); this.#spots = paintMoments(ctx, r, s.moments, s.at, d => s.level === null ? s.line(d) : days.c[d]!, { up, down }); if (!s.paths.length) return;
    const l = this.#lay(r), lit = s.paths[this.#lit], day = this.#day; if (lit) paintLitPath(ctx, l, lit, s.color); if (day > 0) paintDots(ctx, l, s.paths, day, s.color); paintStart(ctx, l, s.color); if (xOf(l, 0) > r.w) return;
    const { paths, names } = s, old = this.#old, line = (i: number, name: string, on: number): Figure => ({ name, day: on, grew: paths[i]!.grew[on]!, lit: i === this.#lit, faint: strength(i, paths.length) }), own = (name: string, on: number): Figure => ({ name, day: on, grew: days.c[s.at!.day + on]! / s.price }), sofar = (name: string): string => t('{name} so far', { name });
    // At the ends stands what each had come to there, or at the plot's edge where they run on past it; a time that is not that old yet is called so.
    const sights = Math.min(s.days, Math.floor((r.view.tOf(r.w, r.w) - this.#start) / DAY - 0.5)), under = (x: number): number => x < chart.legendRight ? chart.legendBottom : 0, room = this.#wide, hand: Omit<Hand, 'top'> = { color: s.color, up, down, shown: clamp((this.#grown - 0.75) / 0.25, 0, 1) }, at = xOf(l, day), beside = day > 0 && this.#side > 0 && at + room > Math.min(xOf(l, sights), r.w - room);
    if (sights > 0 && !beside) paintEnds(ctx, l, [...paths.map((q, i) => { const end = q.grew.length - 1; return line(i, end < s.days ? sofar(names[i]!) : names[i]!, Math.min(end, sights)); }), ...(old > 0 ? [own(old < s.days ? sofar(t('this time')) : t('this time'), Math.min(old, sights))] : []), { name: '', day: sights, grew: 1, said: t('from {price}', { price: macroPrice(s.price) }) }], { ...hand, shown: hand.shown * (day > 0 ? 0.45 : 1), top: under(Math.min(xOf(l, sights), r.w - room)) });
    if (day > 0) paintDay(ctx, l, [...names.flatMap((name, i) => paths[i]!.grew[day] === undefined ? [] : [line(i, name, day)]), ...(day <= old ? [own(t('this time'), day)] : [])], this.#side, { ...hand, shown: 1, top: under(this.#side < 0 ? at - room : at) });
  }
  /** How many days of this time there are among theirs. */
  get #old(): number { const s = this.#now; return s?.at ? Math.min(s.days, this.page.days.n - 1 - s.at.day) : 0; }
  #spotAt(x: number, y: number, touch: boolean): Moment | null { let best: Moment | null = null, off = touch ? 20 : 9; for (const q of this.#spots) { const d = Math.hypot(q.x - x, q.y - y); if (d < off) { off = d; best = q.m; } } return best; }
  /** A press on another moment's arrow goes there. */
  click(x: number, y: number, touch: boolean): boolean { const m = this.#key && this.#spotAt(x, y, touch); if (!m) return false; this.press({ ...this.#key!, day: m.day, to: m.to }); return true; }
  cursor(x: number, y: number): string { return this.#key && this.#spotAt(x, y, false) ? 'pointer' : ''; }
}
