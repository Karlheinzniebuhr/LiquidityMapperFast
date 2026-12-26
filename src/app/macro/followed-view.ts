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
import { anyOn, countOn, momentOn, momentsOf, pathsOf, reachOf, type Moment, type Path } from './followed.ts';
import { endsWide, grewText, paintDay, paintDots, paintEnds, paintLevel, paintLitPath, paintPaths, paintPins, paintStart, paintStartName, paintToday, strength, xOf, type Figure, type Hand, type Lay, type Pin, type Spot } from './followed-paint.ts';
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
interface Asks { readonly name: string; readonly level: string | null; readonly mark: string | null; readonly color: string; readonly read: ByDay; readonly line: ByDay; /** A reading in the strip's words; null for a price. */ readonly say: ((v: number) => string) | null }
/** What is shown: the moment it starts from (null: none by the day the chart is cut at), its price, how many days on the lines run, and the earlier times with what each is called. */
interface Shown extends Asks {
  readonly moments: readonly Moment[]; readonly at: Moment | null; readonly paths: readonly Path[]; readonly all: number;
  /** The day the lines are laid on, so many days after it began (0: that day itself), and the price there; how many days on they run; `sofar`: no further than this time has come itself; `live`: on past today. */
  readonly since: number; readonly price: number; readonly days: number; readonly sofar: boolean; readonly live: boolean; readonly names: readonly string[];
}
interface Window { readonly t0: number; readonly t1: number }
/** Where the chart stood before it went to the lines, to go back to; `to`: where it went. */
interface Back extends Window { readonly span: SpanChoice | null; readonly auto: boolean; readonly prices: MacroChart['prices']; readonly to: Window }

/** How far off a line a pointer or a finger still means it (px); and the time the lines take to be drawn (ms). */
const NEAR = 9, NEAR_TOUCH = 18, GROWS_MS = 1100, CARD = 184;
/** The price scale makes room for a rise up to this multiple of the price they start from: a time that went further leaves at the top. */
const MOST_UP = 4;
const MONTH = 30.4375;
/** The days this time needs behind it before it can be set beside the others alone, and the months the lines run where it has fewer. */
const SOFAR = 10, USUAL = 12;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
const still = (): boolean => document.hidden || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
/** A figure in the colour of the way it went, inside a sentence: between signs no language writes, which `wordsOf` takes out again; and the words of a sentence that name the leading side stand between two stars. */
const inked = (g: number): string => `${g >= 1 ? '\u0002' : '\u0003'}${grewText(g)}\u0004`, leading = (s: string, up: boolean): string => s.replace(/\*([^*]*)\*/, `${up ? '\u0002' : '\u0003'}$1\u0004`);
const wordsOf = (s: string): (HTMLElement | string)[] => s.split(/([\u0002\u0003][^\u0004]*)\u0004/).filter(Boolean).map(q => q[0] === '\u0002' || q[0] === '\u0003' ? el('b', { class: q[0] === '\u0002' ? 'up' : 'down', textContent: q.slice(1) }) : q);
const stands = (v: Window, w: Window): boolean => Math.abs(v.t0 - w.t0) + Math.abs(v.t1 - w.t1) < 0.03 * (w.t1 - w.t0);

/**
 * What followed the earlier times: a press on a line over the price, or on a level in a strip, lays what the price did after each earlier time it had
 * crossed it that way on this time's day and price, months into the days to come. It is no forecast and does not look like one: a line a time, each
 * with its year and how far it had gone, no middle and no range; this time's own candles run among them. Where each of those times lies on the chart
 * a pin has the same name, and a strip a dot on the level: one pointed at lights its line, the line its pin, and both the days they are of. With the
 * chart cut at a day of the past it shows what was known on that day. While it is up its row in the legend says what it speaks of; a second press, Escape or the row's × lets it go,
 * and the chart goes back to where it stood unless a hand has moved it since.
 */
export class FollowedView {
  #key: Key | null = null; #now: Shown | null = null; #back: Back | null = null;
  /** Days after the start the pointer is on (-1: none), the line it means, on which side of it that day's figures stand, and since when the lines are being drawn. */
  #day = -1; #lit = -1; #side: 1 | -1 = -1; #begun = 0; #card: HoverCard | null = null;
  /** Where the pins of the other times stand, the day of the one pointed at (-1: none), whether by its dot in the strip, whether a finger tapped it, which keeps it, and whether it is a finger that is told. */
  #spots: readonly Spot[] = []; #pin = -1; #low = false; #tapped = false; #finger = false;
  /** Where on a level with nothing before it that is told of (px), and the names the lines had at their right ends, whose room is kept while the chart stands where it went for them. */
  #x = 0; #ends: readonly string[] = [];
  #said = ''; #built: boolean | null = null; readonly #words = el('span', { class: 'mc-hz-words' }); readonly #far = el('button', { type: 'button', class: 'mc-by' }); readonly #mark = el('span', { class: 'mc-fw-key' });
  /** The tour put it up (tour/scenes.ts), so it stays while that runs. */
  #shown = false;
  constructor(private page: MacroPage) { this.#far.onclick = () => this.#menu(); }

  // ---- what there is ---------------------------------------------------------------------------------------------------------------

  /** Whether it is up. */
  get on(): boolean { return this.#key !== null; }
  /** While a day of theirs is pointed at the chart does not make way for what the row says of it, or it would move under the pointer. */
  get pointed(): boolean { return this.#day >= 0; }
  /** What a press on something would do: nothing where there was no earlier time. */
  does(q: Key): Press { const made = this.#made(q); return !made?.paths.length ? null : this.#shows(q, made.at) ? 'hide' : 'see'; }
  #shows(q: Key, at: Moment | null): boolean { const had = this.#key, now = this.#now; return had !== null && now !== null && now.at?.day === at?.day && had.id === q.id && had.mark === q.mark && (had.at === null) === (q.at === null) && (q.at === null || Math.abs(q.at - had.at!) < 1e-6 * Math.max(1, Math.abs(q.at))); }
  /** What is asked about as it is drawn now; null once it is not. */
  #asks(k: Key): Asks | null {
    const { chart, days: { c } } = this.page; if (k.at === null) { const l = chart.lines.find(q => q.id === k.id); return l ? { name: chart.nameOf(l), level: null, mark: null, color: l.color, read: i => c[i]!, line: i => l.data[i]! > 0 ? l.data[i]! : NaN, say: null } : null; }
    const s = chart.strips.find(q => q.id === k.id), v = k.at; return s ? { name: s.name, level: s.say(v), mark: k.mark ? signalName(k.mark) : null, color: s.color || k.color, read: i => { const q = s.data[i]!; return s.log && !(q > 0) ? NaN : q; }, line: () => v, say: q => s.say(q) } : null;
  }
  #made(k: Key): Shown | null {
    const q = this.#asks(k), { days, settings } = this.page, { from, n, c } = days; if (!q || !n) return null;
    const { months, calm, today } = settings.state.followed, last = n - 1, moments = k.mark ? this.page.compass.signs(k.mark) : momentsOf(q.read, q.line, n), at = momentOn(moments, Math.min(k.day, last), k.to); if (!at) return { ...q, moments, at, paths: [], all: 0, since: 0, price: NaN, days: 0, sofar: false, live: false, names: [] };
    // They run so many months past today where that was the last time, or past its own day where it is longer ago or was not the last; or only as far as this time has come.
    const age = last - at.day, latest = momentOn(moments, last, k.to) === at, sofar = !months && latest && age >= SOFAR, span = Math.round((months || USUAL) * MONTH), live = latest && age <= span && !sofar, since = live && today ? age : 0, ahead = sofar ? age : live && !since ? age + span : span, { paths, all } = pathsOf({ ...q, close: c, days: ahead, scaled: calm, since }, moments, at);
    const day = (m: { readonly day: number }): number => from + m.day * DAY, year = (m: { readonly day: number }): number => new Date(day(m)).getUTCFullYear(), others = (m: Path): readonly { readonly day: number }[] => [at, ...paths.filter(o => o !== m)], month = (m: { readonly day: number }): string => monthWords(day(m));
    const names = paths.map(m => !others(m).some(o => year(o) === year(m)) ? String(year(m)) : others(m).some(o => month(o) === month(m)) ? dayWords(day(m)) : month(m));
    // With nothing to start anywhere else, its own day is the crossing.
    const base = paths.length ? since : 0; return { ...q, moments, at, paths, all, since: base, price: c[at.day + base]!, days: ahead, sofar, live, names };
  }

  // ---- showing it and letting it go ------------------------------------------------------------------------------------------------

  /**
   * A press on something: what followed is shown from the last such moment by the day pressed on, and pressed on again it goes. Where there was no earlier time
   * a press may mean something else there: false; but a level in a strip is pressed for itself, and that is said of it (`level`: where it was pressed, and
   * whether by a finger, which leaves no pointer there). The chart stays where it is then, and goes back from there once that is let go.
   */
  press(q: Key, level: { readonly x: number; readonly touch: boolean } | null = null): boolean {
    const next = this.#made(q); if (!next || (!next.paths.length && !level)) return false; if (this.#shows(q, next.at)) { this.letGo(); return true; }
    const from = this.#standing(); this.#key = q; this.#now = null; this.#begin(); this.page.refresh(); if (level && !next.paths.length) this.#x = level.x;
    if (level?.touch && next.at && !next.paths.length) { this.#pin = next.at.day; this.#low = this.#tapped = this.#finger = true; } this.#look(from); return true;
  }
  #begin(): void { this.#begun = still() ? 0 : performance.now(); }
  /** For the tour: what a press on a line asks, of the last time it was crossed either way that had others before it; null where there was none. */
  latest(id: string): Key | null {
    const day = this.page.days.n - 1, both = (['below', 'above'] as const).map(to => { const q: Key = { id, at: null, day, to, color: '' }, made = this.#made(q); return { q, since: made?.paths.length ? made.at!.day : -1 }; }).filter(o => o.since >= 0); return both.sort((a, b) => b.since - a.since)[0]?.q ?? null;
  }
  /** The same press by the tour's hand, and a choice of the menu's: what it is drawn with is lent. */
  show(q: Key): void { this.drop(); this.#shown = true; if (!this.press(q)) this.#shown = false; }
  /** For its way along the lines: the days they run from and to, whether that is past today, and where the newest of them stood on one. */
  get shown(): { readonly to: number; readonly live: boolean; at(day: number): number } | null {
    const s = this.#now, grew = s?.paths.at(-1)?.grew; if (!s?.at || !grew) return null; const from = s.at.day + s.since; return { to: from + grew.length - 1, live: s.live, at: day => s.price * grew[clamp(Math.round(day - from), 0, grew.length - 1)]! };
  }
  turn(next: Partial<MacroPage['settings']['state']['followed']>): void { const { settings } = this.page, from = this.#standing(); settings.lend({ followed: { ...settings.state.followed, ...next } }); this.#look(from, true); }
  /** `ms`: how long the chart takes to go back; 0 where something else moves it next. */
  letGo(ms?: number): boolean {
    if (!this.#key) return false; const back = this.#toGo; this.drop(); this.page.refresh(); if (back) this.#home(back, ms); return true;
  }
  /** Where the chart goes back to: nowhere once a hand has moved it. */
  get #toGo(): Back | null { const back = this.#back; return back !== null && stands(this.page.chart.view, back.to) ? back : null; }
  /** It goes at once, and the chart stays where it is: with the view, the coin, or what the tour and the course bring. */
  drop(): void { this.#key = this.#now = this.#back = null; this.#shown = false; this.#spots = []; this.page.chart.held = null; this.#yield(); this.quiet(); }
  /** The rest of the chart steps back for the lines, and far back where only the days this time has behind it are shown. */
  #yield(): void { const { chart } = this.page, s = this.#now, on = s?.paths.length ? s.sofar ? 'days' : 'on' : 'off'; chart.hush('earlier', on !== 'off', on === 'days' ? 0.16 : 0.5); chart.earlier = on; }
  /** A finger touched something else than the chart: it is done with the pin it tapped. */
  untap(): void { if (this.#tapped) { this.quiet(); this.page.chart.invalidateOver(); } }
  quiet(): void { this.#day = this.#lit = this.#pin = -1; this.#tapped = false; this.#card?.hide(); }

  /** The page draws again, once its lines and strips are in place: the days may have changed, or the line is no longer drawn. */
  refresh(): void {
    const { page } = this, k = this.#key; if (!k) return; if (!page.days.n || page.course.running || (page.tour.running && !this.#shown)) { this.drop(); return; }
    // Under the folded history the chart goes back unseen.
    if (page.folded) { const back = this.#toGo; this.drop(); if (back) queueMicrotask(() => this.#home(back, 0)); return; }
    // While a hand pulls a line they stay as they were, or the prices would move under it; once it lets go they start from the last time at the line's new place, and the chart goes there.
    if (page.pulling && this.#now) return; const was = this.#now?.at, now = page.settings.state.measure ? null : this.#made(k);
    if (!now) { const back = this.#toGo; this.drop(); if (back) queueMicrotask(() => this.#home(back)); return; }
    this.#now = now; if (now.paths.length) this.#ends = now.names; if (this.#tapped && !now.moments.some(m => m.day === this.#pin)) this.quiet(); page.chart.held = now.at && k.at !== null ? { id: k.id, at: k.at, day: k.mark ? -1 : now.at.day, color: now.color, others: k.mark ? [] : this.#others(now).map(m => ({ day: m.day, on: now.paths.some(q => q.day === m.day) })), lit: -1 } : null; this.#yield(); if (!was || !now.at || was.day === now.at.day) return;
    if (page.replaying) this.#begun = 0; else { this.#begin(); queueMicrotask(() => { if (this.#now === now) this.#look(this.#standing()); }); }
  }

  /** The other times it went the same way, those to come after this one too. */
  #others(s: Shown): Moment[] { return s.moments.filter(m => m.to === s.at!.to && m.day !== s.at!.day); }

  // ---- where the chart stands ------------------------------------------------------------------------------------------------------

  get #start(): number { const s = this.#now; return this.page.days.from + ((s?.at?.day ?? 0) + (s?.since ?? 0)) * DAY; }
  get #tall(): boolean { return this.page.chart.narrow; }
  get #wide(): number { return endsWide(this.#ends, this.#tall) + (this.page.chart.striped ? this.page.chart.endRoom : 0); }
  /** The days kept after today for the lines, and the room for the words at their ends: without a line none, but where the chart has gone there for others, or a replay may still bring some. */
  get least(): number { const s = this.#now; return s?.at && (s.paths.length || this.#back || this.page.replaying) ? Math.max(s.sofar ? 1 : 0, s.at.day + s.since + s.days - (this.page.days.n - 1)) : 0; }
  get spare(): number { return this.least ? this.#wide : 0; }
  #standing(): Omit<Back, 'to'> { const { page } = this, { chart } = page, { t0, t1 } = chart.view; return { span: page.spanNow(), t0, t1, auto: chart.auto, prices: chart.prices }; }
  /** The stretch of time that holds all of them, and some of what came before: less of that where there is little room. */
  get #window(): Window | null {
    const s = this.#now, { chart } = this.page; if (!s?.paths.length) return null; const long = s.days * DAY, lead = s.sofar ? 0.08 * long : Math.max((s.since + 45) * DAY, long * (chart.narrow ? 0.14 : 0.3)), t0 = this.#start - lead, room = Math.min(0.4, this.#wide / chart.plotW); return { t0, t1: t0 + (long + lead) / (1 - room) };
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

  /** What happened on the day of one of them. */
  #crossed({ name, level, mark }: Asks, { day, to }: Moment, gap = ' '): string {
    const when = dayWords(this.page.days.from + day * DAY).replaceAll(' ', gap), low = to === 'below'; if (mark !== null) return t('{name}: {signal} on {day}', { name, signal: mark, day: when });
    return level === null ? low ? t('{name}: price went below it on {day}', { name, day: when }) : t('{name}: price went above it on {day}', { name, day: when }) : low ? t('{name}: went below {level} on {day}', { name, level, day: when }) : t('{name}: went above {level} on {day}', { name, level, day: when });
  }
  /**
   * Its row: what it speaks of; how far this time had come by today, or by the day pointed at, and how far the earlier ones had by then; and how many of
   * those stood higher, or lower where that were more, on the day pointed at or at the end, beside how often that is so of any day of these years. All days
   * are counted from the crossing.
   */
  #sayings(s: Shown): string[] {
    const { at, paths, all, since } = s; if (!at) return [t('{name}: not crossed by then', { name: s.name })]; const what = this.#crossed(s, at);
    if (!paths.length) return [what, ...this.#first(s)]; const { days: { from, c } } = this.page, on = this.#day, old = this.#old, out = [what], onDay = (day: number, said: string): string => t('Day {day}: {said}', { day, said });
    const day = since || (on > 0 && on <= old ? on : old), then = since ? [] : paths.flatMap(q => q.grew[day] === undefined ? [] : [q.grew[day]!]);
    if (since) out.push(onDay(since, t('all lines start at today’s {price}', { price: macroPrice(s.price) })));
    else if (day > 0 && then.length) {
      const own = c[at.day + day]! / c[at.day]!, lo = Math.min(...then), hi = Math.max(...then), w = { own: inked(own), n: then.length, low: inked(lo), high: inked(hi) };
      out.push(onDay(day, then.length < 2 ? t('this time {own}, the earlier one {low}', w) : all > then.length ? t('this time {own}, the {n} before: {low} to {high}', w) : own < lo ? t('this time {own}, below all earlier ones ({low} to {high})', w) : own > hi ? t('this time {own}, above all earlier ones ({low} to {high})', w) : t('this time {own}, earlier ones {low} to {high}', w)));
    }
    const h = on > 0 ? on : s.days, { up, down, of } = countOn(paths, h);
    if (of) {
      const any = anyOn(c, paths[0]!.day, at.day, h), more = up >= down, w = { k: more ? up : down, of, day: since, year: new Date(from + paths[0]!.day * DAY).getUTCFullYear(), share: Math.round(100 * (more ? any.up : any.of - any.up) / Math.max(1, any.of)) };
      const said = leading(since ? more ? t('*{k} of {of} higher* than on day {day}, usual since {year}: {share} in 100', w) : t('*{k} of {of} lower* than on day {day}, usual since {year}: {share} in 100', w) : more ? t('*{k} of {of} higher*, usual since {year}: {share} in 100', w) : t('*{k} of {of} lower*, usual since {year}: {share} in 100', w), more); out.push(!since && h === day && out.length > 1 ? said : onDay(since + h, said));
    }
    if (this.page.settings.state.followed.calm) out.push(t('scaled to today’s swings')); return out;
  }
  /** Where there was no earlier time: that the reading had never been so low, or so high, and how far it had gone until then. */
  #first({ at, mark, read, say }: Shown): string[] {
    const none = [t('no earlier time')], v = this.#key?.at; if (!at || mark !== null || !say || typeof v !== 'number') return none; const low = at.to === 'below'; let far = NaN, on = -1;
    for (let i = 0; i < at.day; i++) { const q = read(i); if (q === q && (on < 0 || (low ? q < far : q > far))) { far = q; on = i; } } if (on < 0 || (low ? far <= v : far >= v)) return none;
    const w = { level: say(far), day: dayWords(this.page.days.from + on * DAY) }; return low ? [t('First time this low'), t('Previous record low: {level} on {day}', w)] : [t('First time this high'), t('Previous record high: {level} on {day}', w)];
  }
  /** How far the lines run, as the row's key and the menu say it: more months than there are days yet, or so many days alone. */
  #farSays(months: FollowedMonths, age: number, live: boolean): string { return !months ? tn(age, 'First {n} day', 'First {n} days') : live ? tn(months, '{n} more month', '{n} more months') : tn(months, '{n} month', '{n} months'); }
  say(): void {
    const s = this.#now, row = this.page.followedLine, slim = compactBar(), months = this.page.settings.state.followed.months, words = s ? this.#sayings(s) : [], key = s ? `${slim}|${months}|${s.sofar}|${s.live}|${s.color}|${words.join('|')}` : ''; if (key === this.#said) return; this.#said = key;
    setHidden(row, !s); if (!s) return; if (this.#built !== slim) this.#build(row, slim); setHidden(this.#far, !s.paths.length); this.#far.textContent = s.since ? tn(months || USUAL, '{n} month from today', '{n} months from today') : this.#farSays(s.sofar ? 0 : months || USUAL, s.days, s.live); this.#mark.style.setProperty('--key', s.color);
    // The sentence of today's day is a key to those days alone, and back: a finger finds no menu behind the word it is about.
    const alone = this.#alone && !s.since, at = document.activeElement, held = at instanceof HTMLElement && at.classList.contains('mc-fw-days') && this.#words.contains(at); this.#words.replaceChildren(...words.map((w, i) => alone && i === 1 ? el('button', { type: 'button', class: 'mc-fw-days mc-flat', ariaPressed: String(s.sofar), tip: s.sofar ? t('Back to the months ahead') : t('Show only these days across the whole chart'), onclick: () => this.#set({ months: s.sofar ? this.#long : 0 }) }, ...wordsOf(w)) : el('span', {}, ...wordsOf(w)))); if (held) this.#words.querySelector<HTMLElement>('.mc-fw-days')?.focus({ preventScroll: true });
  }
  /** Whether this time is the last there was and has days enough behind it to be set beside the others alone; and the months to go back to from there. */
  get #alone(): boolean { const s = this.#now, last = this.page.days.n - 1; return !!s?.at && momentOn(s.moments, last, s.at.to) === s.at && last - s.at.day >= SOFAR; }
  #long: FollowedMonths = USUAL;
  #set(next: Partial<MacroPage['settings']['state']['followed']>): void { const { settings } = this.page, was = settings.state.followed, from = this.#standing(); if (was.months) this.#long = was.months; settings.set({ followed: { ...was, ...next } }); this.#look(from, true); }
  #build(row: HTMLElement, slim: boolean): void {
    this.#built = slim; const name = t('What followed'), help = el('button', { type: 'button', class: 'script-row-about', ariaLabel: `${t('What this shows')}: ${name}`, tip: t('What this shows') }), off = el('button', { type: 'button', class: 'script-row-off', ariaLabel: `${t('Remove')}: ${name}`, tip: t('Remove') });
    help.onclick = () => this.page.toGuide('macro-followed'); off.onclick = () => { this.letGo(); }; this.#far.dataset.tip = t('How far ahead the lines run and how they are scaled'); row.classList.toggle('slim', slim);
    row.replaceChildren(this.#mark, el('span', { class: 'mc-hz-name', textContent: name }), this.#far, el('span', { class: 'script-row-tool mc-tools' }, help, off), this.#words);
  }
  #menu(): void {
    const { followed } = this.page.settings.state, s = this.#now, age = s?.at ? this.page.days.n - 1 - s.at.day : 0, alone = this.#alone, live = !!s && (s.live || s.sofar);
    // The other way it crosses is there to choose where it had earlier times too: its last one is shown.
    const k = this.#key!, last = this.page.days.n - 1, ways = s?.at && !k.mark ? (['below', 'above'] as const).flatMap(to => { const m = to === s.at!.to ? s.at! : momentOn(s.moments, last, to); return m && (to === s.at!.to || this.does({ ...k, day: m.day, to })) ? [m] : []; }) : [];
    const wayOf = (to: Side): string => s!.level === null ? to === 'below' ? t('Below this line') : t('Above this line') : to === 'below' ? t('Below {level}', { level: s!.level }) : t('Above {level}', { level: s!.level });
    openMenu(this.#far, [{ id: 'far', heading: true, label: t('Time shown') }, ...FOLLOWED_MONTHS.filter(m => m || alone).map(m => m ? { id: String(m), label: this.#farSays(m, age, live), checked: !s?.sofar && m === (followed.months || USUAL) } : { id: '0', label: tn(age, 'First {n} day only', 'First {n} days only'), checked: s?.sofar ?? false, tip: t('Only the days so far, across the whole chart: where this time pulled away from the earlier ones') }),
      ...(ways.length > 1 ? [{ id: 'way', heading: true, label: t('Which crossings') }, ...ways.map(m => ({ id: m.to, label: wayOf(m.to), checked: m === s!.at, tip: this.#crossed(s!, m) }))] : []),
      ...(alone && live && !s!.sofar ? [{ id: 'start', heading: true, label: t('Where the lines start') }, { id: 'cross', label: t('At the crossing'), checked: !followed.today, tip: t('Each earlier line starts at this crossing’s day and price: how far apart they have moved since') }, { id: 'today', label: t('At today’s price (day {n})', { n: age }), checked: followed.today, tip: t('Each earlier line starts at its own day {n}, set to today’s price: what came after this point', { n: age }) }] : []), { id: 'large', heading: true, label: t('Size of the moves') }, { id: 'was', label: t('As they were'), checked: !followed.calm, tip: t('How far the price actually moved each time') }, { id: 'calm', label: t('Scaled to today’s swings'), checked: followed.calm, tip: t('Price swings are largest in the early years. Each earlier line is scaled to match the price swings in the year before this crossing.') }, { id: 'course', action: true, label: t('Test the idea behind it in the course →') }], '', {
      onPreview: () => {}, onSelect: id => id === 'course' ? void this.page.course.take('followed') : id === 'below' || id === 'above' ? void (id !== s?.at?.to && this.press({ ...k, day: last, to: id })) : this.#set(id === 'was' || id === 'calm' ? { calm: id === 'calm' } : id === 'cross' || id === 'today' ? { today: id === 'today' } : { months: Number(id) as FollowedMonths }) }, 'left', { title: t('What followed') });
  }

  // ---- on the plot (for the chart's guest, ahead-view.ts) ---------------------------------------------------------------------------

  /** The price the lines start from, for its tag on the axis: today's own has one already. And the day pointed at, counted from the crossing, beside its date. */
  get start(): number | null { const s = this.#now; return s?.at && s.paths.length && !s.since ? s.price : null; }
  get note(): string { const s = this.#now; return s && this.#day >= 0 ? t('day {n}', { n: s.since + this.#day }) : ''; }

  #lay(r: GuestRoom): Lay { return { r, from: this.#start, price: this.#now!.price }; }
  /** How much of the lines is drawn, 0 to 1. */
  get #grown(): number { return this.#begun ? clamp((performance.now() - this.#begun) / GROWS_MS, 0, 1) : 1; }
  reach(t0: number, t1: number): { readonly lo: number; readonly hi: number; readonly free: number } | null {
    const s = this.#now, { chart } = this.page, on = (time: number): number => (time - this.#start) / DAY - 0.5, all = s?.at ? reachOf(s.paths, on(t0), on(t1), MOST_UP) : null; if (!all) return null;
    // Only what stands under the legend needs room for it: the lines go apart to the right of that.
    const under = reachOf(s!.paths, on(t0), on(Math.min(t1, chart.view.tOf(chart.legendRight + 6, chart.plotW))), MOST_UP); return { lo: s!.price * all.lo, hi: s!.price * (under?.hi ?? 1), free: s!.price * all.hi };
  }
  /**
   * Where the pointer is: on another time's pin or dot, that one is told of; on a day after the start the times are read on that day, and near a line that
   * one is told of. A line of the chart's own under it has a card of its own.
   */
  heed(q: Pointer | null): void {
    const s = this.#now, { chart } = this.page, spot = s?.at && q ? this.#spotAt(q.x, q.y, q.touch) : -1, level = spot < 0 && !!s?.at && !!q && this.#onLevel(s, q), on = level ? s!.at!.day : spot; this.#day = this.#lit = -1;
    if (q && (!q.touch || on !== this.#pin)) this.#tapped = false; if (!this.#tapped) { this.#pin = on; this.#low = q?.region === 'strip'; if (level) this.#x = q!.x; } this.#finger = this.#tapped || !!q?.touch;
    if (s?.at && this.#pin >= 0) { this.#lit = s.paths.findIndex(p => p.day === this.#pin); if (chart.held) chart.held.lit = this.#pin; this.say(); return; }
    if (chart.held) chart.held.lit = -1; if (!s?.at || !s.paths.length) { this.#card?.hide(); return; }
    if (q && q.x < chart.plotW && (q.region === 'plot' || q.region === 'strip')) {
      const day = Math.floor((chart.view.tOf(q.x, chart.plotW) - this.#start) / DAY); if (day >= 0 && day <= s.days) this.#day = day;
      if (this.#day >= 0 && q.region === 'plot' && !chart.lineAt(q)) this.#lit = this.#near(s, q);
    }
    // That day's figures stand left of the pointer and the card right of it; at the plot's left edge both go to the right, and where the card has no room there they change sides.
    this.say(); const path = s.paths[this.#lit], room = endsWide(s.names), close = !!q && q.x < room; this.#side = close ? 1 : -1; if (!path) { this.#card?.hide(); return; } if (chart.held) chart.held.lit = path.day;
    const box = chart.over.getBoundingClientRect(), x = box.left + q!.x + (close ? room : 0), card = this.#card ??= new HoverCard(); card.show(this.#cardSays(s, path), x, box.top + q!.y); if (card.right < x) { if (close) card.hide(); else this.#side = 1; }
  }
  /** A level with nothing before it tells of the day it was crossed wherever it is pointed at: that is where it was pressed. */
  #onLevel(s: Shown, { x, y, region, touch }: Pointer): boolean { const { chart } = this.page; return !s.paths.length && !!chart.held && region === 'strip' && x < chart.plotW && Math.abs(y - chart.heldY) < (touch ? NEAR_TOUCH : NEAR); }
  #near(s: Shown, { x, y, touch }: Pointer): number {
    const { chart } = this.page, v = chart.view, pw = chart.plotW, ph = chart.plotH, at = (k: number, g: number): { x: number; y: number } => ({ x: v.xOf(this.#start + (k + 0.5) * DAY, pw), y: v.yOf(s.price * g, ph) }); let best = -1, off = touch ? NEAR_TOUCH : NEAR; const wide = Math.max(1, Math.ceil(off * (v.t1 - v.t0) / DAY / pw));
    s.paths.forEach(({ grew }, i) => { for (let k = Math.max(1, this.#day - wide); k <= Math.min(grew.length - 1, this.#day + wide); k++) { const d = distToSegment({ x, y }, { a: at(k - 1, grew[k - 1]!), b: at(k, grew[k]!) }); if (d < off) { off = d; best = i; } } }); return best;
  }
  /** One earlier time on the day pointed at. */
  #cardSays(s: Shown, path: Path): InfoLine[] {
    const on = Math.min(this.#day, path.grew.length - 1); return [{ label: `${dayWords(this.page.days.from + path.day * DAY)} · ${t('day {n}', { n: s.since + on })}`, text: '', bold: true, ink: s.color }, ...this.#went(s, path, on)];
  }
  /**
   * The pin pointed at, under it, off the days that are lit, or the dot in the strip: what happened on its day, how that time went to the end of its line, and
   * what a press does. This time's own says why the lines start there, or that there was no time before it.
   */
  #tell(s: Shown, w: number): void {
    const { chart } = this.page, day = this.#pin, { to } = s.at!, touch = this.#finger, bare = !s.paths.length && day === s.at!.day, pin = this.#spots.find(q => q.day === day), spot = this.#low ? bare ? { x: this.#x, y: chart.heldY } : chart.heldAt.find(q => q.day === day) : pin && { x: pin.x, y: Math.max(pin.y, pin.foot) }; if (!spot || spot.x < 0 || spot.x > w) { this.#card?.hide(); return; } const path = s.paths[this.#lit], does = this.does({ ...this.#key!, day, to }), says = does === 'see' ? touch ? t('Tap again to start the lines here') : t('Press to start the lines here') : does === 'hide' ? touch ? t('Tap again to hide what followed') : t('Press to hide what followed') : '', box = chart.over.getBoundingClientRect();
    (this.#card ??= new HoverCard()).show([{ text: this.#crossed(s, { day, to }, '\u00a0'), bold: true, wrap: true }, ...(path ? this.#went(s, path, path.grew.length - 1, true) : bare ? this.#first(s).map(text => ({ text, wrap: true })) : day === s.at!.day ? [{ text: s.since ? t('Each earlier line starts at its own day {n}, set to today’s price: what came after this point', { n: s.since }) : t('The lines start here, at the crossing, because each earlier line is counted from its own crossing.'), color: 'muted' as const, wrap: true }] : [{ text: day > s.at!.day ? t('No line: it came later') : s.since && s.at!.day - day <= s.since ? t('No line: less than {n} days before this time', { n: s.since }) : t('No line: only the last {n} have one', { n: s.paths.length }), color: 'muted' as const }]), ...(says ? [{ text: says, rule: true }] : [])], box.left + spot.x, box.top + spot.y, !this.#low);
  }
  /** How far an earlier time had gone by a day of its line (`whole`: its last), from the crossing and, on a day this time is still to come to, from the day it stands on now; its lowest and highest; and when it was over. */
  #went(s: Shown, path: Path, on: number, whole = false): InfoLine[] {
    const { days: { c }, settings: { state } } = this.page, day = s.since + on, age = s.since || (s.live ? this.#old : 0), row = (label: string, g: number, bold = false): InfoLine => ({ label, text: grewText(g), color: g >= 1 ? 'buy' : 'sell', bold }), went = (a: number, b: number): number => c[path.day + b]! / c[path.day + a]!;
    const { calm } = state.followed, both = age > 0 && day > age && !calm && !whole, low = s.at!.to === 'below', back = s.level === null ? low ? t('Back above this line') : t('Back below this line') : low ? t('Back above {level}', { level: s.level }) : t('Back below {level}', { level: s.level }), own = path.grew[on]!, ends = [path.low && row(t('Lowest close, day {n}', { n: s.since + path.low }), path.grew[path.low]!), path.high && row(t('Highest close, day {n}', { n: s.since + path.high }), path.grew[path.high]!), path.over > 0 && { label: back, text: t('day {n}', { n: path.over }) }].filter(q => !!q) as InfoLine[];
    return [...(!s.since || both || whole && !calm ? [row(whole ? tn(day, 'After {n} day', 'After {n} days') : t('From the crossing'), s.since ? went(0, day) : own, (both || whole) && !s.since)] : []), ...(s.since || both ? [row(t('From day {n} (today)', { n: age }), s.since ? own : went(age, day), (both || whole) && s.since > 0)] : []), ...(calm ? [{ label: t('as it was'), text: grewText(went(s.since, day)), color: 'muted' as const }] : []),
      ...ends.map((q, i) => i ? q : { ...q, rule: true })];
  }
  behind(ctx: CanvasRenderingContext2D, r: GuestRoom): void {
    const s = this.#now, grown = this.#grown, old = this.#old; if (!s?.at || !s.paths.length) return; if (!s.since) paintLevel(ctx, this.#lay(r)); paintPaths(ctx, this.#lay(r), s.paths, s.color, grown < 1 ? s.days * (1 - (1 - grown) ** 2.2) : Infinity, old < s.days ? old : 0); if (grown < 1) this.page.chart.invalidate();
  }
  over(ctx: CanvasRenderingContext2D, r: GuestRoom): void {
    const s = this.#now, { chart, days } = this.page; this.#spots = []; if (!s?.at) return; const { at: own0, since } = s, lit = s.paths[this.#lit], up = chart.bodyInk(true), down = chart.bodyInk(false);
    // The line that is lit, where its days were: on the price itself.
    if (lit) { const a = lit.day + since, base = days.c[a]!; paintLitPath(ctx, { r, from: days.from + a * DAY, price: base }, this.page.settings.state.followed.calm ? { ...lit, grew: days.c.slice(a, a + lit.grew.length).map(v => v / base) } : lit, s.color); }
    const pins = (since ? [...this.#others(s), own0].sort((a, b) => a.day - b.day) : this.#others(s)).map(({ day }): Pin => { const k = s.paths.findIndex(q => q.day === day); return { day, price: s.level === null ? s.line(day) : days.c[day]!, name: k >= 0 ? s.names[k]! : day === own0.day ? t('this time') : null }; }), spots = paintPins(ctx, r, pins, own0.to === 'below', s.color, this.#pin >= 0 ? this.#pin : lit?.day ?? -1);
    // This time's ring tells what it is too, where it does not lie on a line, which has a card of its own.
    const ring = { x: r.view.xOf(days.from + (own0.day + 0.5) * DAY, r.w), y: r.view.yOf(s.price, r.h) }; this.#spots = since || s.level === null ? spots : [...spots, { day: own0.day, ...ring, foot: ring.y, box: null }];
    const l = this.#lay(r), day = this.#day, old = this.#old, tall = this.#tall, under = (x: number): number => x < chart.legendRight ? chart.legendBottom : 0, start = (): void => { paintStart(ctx, l, s.color); if (!since) paintStartName(ctx, l, this.#began(s), own0.to === 'below', under); };
    if (this.#pin >= 0) this.#tell(s, r.w); if (!s.paths.length) { start(); return; } if (lit) paintLitPath(ctx, l, lit, s.color); if (day > 0) paintDots(ctx, l, s.paths, day, s.color); else if (old > 0) paintToday(ctx, l, s.paths, old, days.c[s.at.day + old]! / s.price, s.color, r.p.text); start(); if (xOf(l, 0) > r.w) return;
    const { paths, names } = s, line = (i: number, on: number): Figure => ({ name: names[i]!, day: on, grew: paths[i]!.grew[on]!, lit: i === this.#lit, faint: strength(i, paths.length) }), own = (on: number): Figure => ({ name: t('this time'), day: on, grew: days.c[s.at!.day + on]! / s.price });
    // At the ends stands what each had come to there, or at the plot's edge where they run on past it, but not under a day's own figures or the card; this time among them once it has come as far, and until then in the row alone.
    const sights = Math.min(s.days, Math.floor((r.view.tOf(r.w, r.w) - this.#start) / DAY - 0.5)), room = this.#wide, hand: Omit<Hand, 'top'> = { color: s.color, up, down, tall, shown: clamp((this.#grown - 0.75) / 0.25, 0, 1) }, at = xOf(l, day), ends = Math.min(xOf(l, sights), r.w - room), beside = day > 0 && (this.#side > 0 && at + room > ends || !!lit && at + CARD > ends);
    if (sights > 0 && !beside) paintEnds(ctx, l, [...paths.map((q, i) => line(i, Math.min(q.grew.length - 1, sights))), ...(old >= s.days ? [own(sights)] : [])], { ...hand, shown: hand.shown * (day > 0 || lit ? 0.45 : 1), top: under(ends) });
    // The one pointed at has its figure in the card.
    if (day > 0) paintDay(ctx, l, [...paths.flatMap((q, i) => i === this.#lit || q.grew[day] === undefined ? [] : [line(i, day)]), ...(day <= old ? [own(day)] : [])], this.#side, { ...hand, tall: false, shown: 1, top: under(this.#side < 0 ? at - room : at) });
  }
  /** What began on the day the lines start on, beside the ring: which level it was and when, or where there is little room the day alone. */
  #began({ at, level, mark }: Shown): string[] { const day = dayWords(this.page.days.from + at!.day * DAY), what = mark ?? (level === null ? null : at!.to === 'below' ? t('Below {level}', { level }) : t('Above {level}', { level })); return what === null ? [day] : [`${what} · ${day}`, day]; }
  /** How many days of this time there are among theirs. */
  get #old(): number { const s = this.#now; return s?.at ? Math.min(s.days, this.page.days.n - 1 - s.at.day - s.since) : 0; }
  /** The day of the pin meant there, by its head, its name or its stem, whose foot is left to what lies under it; or of the dot in the strip; -1: none. This time's own ring there leaves room for a press on the days beside it. */
  #spotAt(x: number, y: number, touch: boolean): number {
    let best = -1, off = touch ? 20 : 9; const near = (day: number, d: number): void => { if (d < off) { off = d; best = day; } };
    for (const { day, box, foot, ...q } of this.#spots) near(day, box && x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1 ? 0 : Math.min(Math.hypot(q.x - x, q.y - y), foot === q.y ? Infinity : 4 + distToSegment({ x, y }, { a: q, b: { x: q.x, y: foot - 9 * Math.sign(foot - q.y) } })));
    const own = this.#now?.at?.day; if (this.page.chart.held) for (const q of this.page.chart.heldAt) near(q.day, Math.hypot(q.x - x, q.y - y) + (q.day === own ? touch ? 10 : 3.5 : 0)); return best;
  }
  /** Whether the pointer is on a pin or a dot: nothing else is told of there. */
  owns(): boolean { return this.#pin >= 0; }
  /** A press on another time's pin or dot starts the lines from that one; a finger's first tap tells of it, as holding it there does (`before`), and the next does that. */
  click(x: number, y: number, touch: boolean, before: { readonly x: number; readonly y: number } | null = null): boolean {
    const { chart } = this.page, day = this.#now?.at ? this.#spotAt(x, y, touch) : -1, again = this.#tapped && day === this.#pin || !!before && this.#spotAt(before.x, before.y, true) === day; this.#tapped = false; this.#pin = -1; if (day < 0) return false;
    if (touch && !again) { this.#pin = day; this.#low = y > chart.plotH; this.#tapped = true; chart.invalidateOver(); return true; }
    this.press({ ...this.#key!, day, to: this.#now!.at!.to }); return true;
  }
  cursor(x: number, y: number): string { const s = this.#now, day = s?.at ? this.#spotAt(x, y, false) : -1; return day >= 0 && this.does({ ...this.#key!, day, to: s!.at!.to }) ? 'pointer' : ''; }
}
