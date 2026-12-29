import { compactBar, isHandset } from '../device.ts';
import { el, setHidden } from '../dom.ts';
import { distToSegment } from '../draw/geometry.ts';
import { HoverCard } from '../hovercard.ts';
import { t, tn } from '../i18n.ts';
import type { InfoLine } from '../infobox.ts';
import { openMenu } from '../menu.ts';
import type { SpanChoice } from './bar.ts';
import { DAY } from './candles.ts';
import type { GuestRoom, MacroChart, Pointer } from './chart.ts';
import { dayWords, macroPrice, monthWords, multipleText } from './dates.ts';
import { MOST_PATHS, anyOn, countOn, momentOn, nearestGap, overOn, pathsOf, periodsOf, reachOf, sameTime, tooSoon, type Moment, type Path } from './followed.ts';
import { endsWide, grewText, paintDay, paintDots, paintEnds, paintHint, paintLevel, paintLitPath, paintPaths, paintPins, paintStart, paintStartName, paintToday, strength, xOf, type Figure, type Hand, type Lay, type Pin, type Spot, type Tag } from './followed-paint.ts';
import type { Signal } from './compass-file.ts';
import { signalName } from './compass-view.ts';
import type { MacroPage } from './page.ts';
import { FOLLOWED_MONTHS, type FollowedMonths, type FollowedStarts } from './state.ts';
import type { Asked, Press } from './streak-card.ts';
import type { ByDay, Side } from './streaks.ts';
import { LEAD, STAYS, Ways, otherSide, type Stay, type Time, type Way } from './ways.ts';

/**
 * What a press asks about: a line over the price by its id on the chart, or a level across a strip by the strip's, and the day pressed on, which the lines
 * start on. `way`, `least`: the kind of earlier times it is held against, and how long those had been on the side before, where that was chosen by hand.
 * `mark`: a signal of the Compass, whose own days it is about, and the side it is on (`to`).
 */
export interface Key { readonly id: string; readonly at: number | null; readonly day: number; readonly color: string; readonly way?: Way | undefined; readonly least?: Stay | undefined; readonly mark?: Signal; readonly to?: Side }
interface Asks { readonly name: string; readonly level: string | null; readonly mark: string | null; readonly color: string; readonly read: ByDay; readonly line: ByDay; /** The line's or the strip's own values, and whether what doubles there is as far as what halves. */ readonly data: Float64Array; readonly log: boolean; /** A reading in the strip's words; null for a price. */ readonly say: ((v: number) => string) | null; /** Where no earlier period came so far: how far the line, or the level, was moved to where some of them came nearest, that place in words, on a strip its reading, and the side it is on. */ readonly near: { readonly gap: number; readonly said: string; readonly at: number | null; readonly side: Side } | null }
/** The day the lines start on (`at`, null: none by the day the chart is cut at; its side is the one it had gone to, or back to), what kind of day that is itself, and the kind of the others with every one there was, later ones too; no kind for a signal's. */
interface Start { readonly at: Moment | null; readonly own: Way | null; readonly way: Way | null; readonly least: Stay; readonly times: readonly Time[] }
/** What is shown: the price they start from, how many days on the lines run, and the earlier times, by the rule and as they were picked by hand, with what each of these is called. */
interface Shown extends Asks, Start {
  readonly rule: readonly Path[]; readonly picked: readonly Path[]; readonly names: readonly string[]; /** Those that get a line, the newest. */ readonly paths: readonly Path[];
  /** The days of the picked ones by period, the days that stand for one each, those with a line among them, and the ones the rule's count is made of. */
  readonly periods: readonly (readonly number[])[]; readonly leads: ReadonlySet<number>; readonly clear: readonly Path[]; readonly counted: readonly Path[];
  /** `sofar`: no further than this time has come itself; `live`: on past today. */
  readonly price: number; readonly days: number; readonly sofar: boolean; readonly live: boolean;
}
/** What a hand changed: days of the kind left out, and others put in. */
interface Edits { readonly out: Set<number>; readonly add: Set<number> }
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
/** How far from the last day, and from a day it crossed or came back, a press is still meant for that one (px), a finger's further. */
const TO_LAST = [8, 14] as const, TO_TIME = [4, 9] as const;
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v)), sameWay = (a: Way | null, b: Way | null): boolean => a?.kind === b?.kind && a?.side === b?.side && a?.days === b?.days;
const still = (): boolean => document.hidden || (typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches);
/** A figure in the colour of the way it went, inside a sentence: between signs no language writes, which `wordsOf` takes out again; and the words of a sentence that name the leading side stand between two stars. */
const inked = (g: number): string => `${g >= 1 ? '\u0002' : '\u0003'}${grewText(g)}\u0004`, leading = (s: string, up: boolean): string => s.replace(/\*([^*]*)\*/, `${up ? '\u0002' : '\u0003'}$1\u0004`);
const wordsOf = (s: string): (HTMLElement | string)[] => s.split(/([\u0002\u0003][^\u0004]*)\u0004/).filter(Boolean).map(q => q[0] === '\u0002' || q[0] === '\u0003' ? el('b', { class: q[0] === '\u0002' ? 'up' : 'down', textContent: q.slice(1) }) : q);
const stands = (v: Window, w: Window): boolean => Math.abs(v.t0 - w.t0) + Math.abs(v.t1 - w.t1) < 0.03 * (w.t1 - w.t0);

/**
 * What followed the earlier times: a press on a line over the price, or on a level in a strip, lays what the price did after each earlier day of the same
 * kind on the day pressed and its price, months into the days to come. What kind of day it is the line itself tells (ways.ts): it crossed it, came back
 * to it, or had crossed it so many days before; another kind can be chosen in the row, and single days left out or put in by hand, which the row then
 * says beside what the rule alone had come to. It is no forecast and does not look like one: a line a time, each with its year and how far it had gone,
 * no middle and no range; this time's own candles run among them. Where each of those times lies on the chart a pin has the same name, and a strip a dot
 * on the level: one pointed at lights its line, the line its pin, and both the days they are of. With the chart cut at a day of the past it shows what was
 * known on that day. While it is up its row in the legend says what it speaks of; a second press, Escape or the row's × lets it go, and the chart goes
 * back to where it stood unless a hand has moved it since.
 */
export class FollowedView {
  #key: Key | null = null; #now: Shown | null = null; #back: Back | null = null; /** The day asked for, which a line that was pulled finds back to. */ #asked = -1;
  /** Days after the start the pointer is on (-1: none), the line it means, on which side of it that day's figures stand, and since when the lines are being drawn. */
  #day = -1; #lit = -1; #side: 1 | -1 = -1; #begun = 0; #card: HoverCard | null = null;
  /** Where the pins of the other times stand, the day of the one pointed at (-1: none), whether by its dot in the strip, whether a finger tapped it, which keeps it, and whether it is a finger that is told. */
  #spots: readonly Spot[] = []; #pin = -1; #low = false; #tapped = false; #finger = false;
  /** Where on a level with nothing before it that is told of (px), and the names the lines had at their right ends, whose room is kept while the chart stands where it went for them. */
  #x = 0; #ends: readonly string[] = [];
  /** What the rule had come to for the lines asked about last, the kind of day it was pressed on, what a hand changed (by what it was about), whether days are being picked and the one meant, and what a press on the line pointed at would show. */
  readonly #known: { readonly id: string; readonly at: number | null; readonly data: Float64Array; readonly n: number; readonly ends: number; readonly ways: Ways }[] = []; #way: Way | null = null; readonly #edits = new Map<string, Edits>(); #picking = false; #aimed = -1; #hint: Shown | null = null; #anchor: HTMLElement | null = null;
  /** The days of those a hand has brought out, before which the others stand back until it lets them go; and where the names at the lines' ends stand. */
  readonly #marks = new Set<number>(); #tags: readonly Tag[] = []; #tagged = false;
  #said = ''; #built: boolean | null = null; readonly #words = el('span', { class: 'mc-hz-words' }); readonly #kind = el('button', { type: 'button', class: 'mc-by mc-fw-way' }); readonly #far = el('button', { type: 'button', class: 'mc-by mc-fw-far' }); readonly #out = el('button', { type: 'button', class: 'mc-by mc-fw-out', tip: t('Bring all lines back') }); readonly #mark = el('span', { class: 'mc-fw-key' });
  /** The tour put it up (tour/scenes.ts), so it stays while that runs. */
  #shown = false;
  constructor(private page: MacroPage) { this.#far.onclick = () => this.#farMenu(); this.#kind.onclick = () => { if (this.#picking) this.#pick(false); else this.#wayMenu(); }; this.#out.onclick = () => this.#level(); }

  // ---- what there is ---------------------------------------------------------------------------------------------------------------

  /** Whether it is up. */
  get on(): boolean { return this.#key !== null; }
  /** While a day of theirs is pointed at the chart does not make way for what the row says of it, or it would move under the pointer. */
  get pointed(): boolean { return this.#day >= 0; }
  /**
   * What the card of a place asks about (streak-card.ts), as a press there means it: near the last day that one, and where several days lie on one pixel the
   * nearest of them on which it crossed or came back. It is said before the press, and shown (`hint`).
   */
  aim({ id, at, day, color, touch }: Pick<Asked, 'id' | 'at' | 'day' | 'color' | 'touch'>): Key { const q: Key = { id, at, day, color }; return { ...q, day: this.#dayAt(q, day, touch) }; }
  #dayAt(k: Key, day: number, touch: boolean): number {
    const { chart, days: { n } } = this.page, perPx = (chart.view.t1 - chart.view.t0) / DAY / chart.plotW, by = touch ? 1 : 0; if (n - 1 - day <= TO_LAST[by] * perPx) return n - 1;
    const q = perPx > 0.5 ? this.#asks(k) : null; return q ? this.#waysOf(k, q).near(day, TO_TIME[by] * perPx) : day;
  }
  /** What a press on something would do: nothing where there was no earlier time. */
  does(q: Key): Press { const made = this.#made(q); return !made?.at || !made.paths.length ? null : this.#shows(q, made.at) ? 'hide' : made.way ? { what: made.way.kind === 'days' ? tn(made.way.days, 'Last crossed {n} day ago', 'Last crossed {n} days ago') : this.#wayOf(made, made.way), n: made.picked.length, day: this.#date(made.at.day) } : 'see'; }
  /** The line pointed at: where a press would start, and the earlier days it would show, before anybody presses. */
  hint(q: Key | null): void { const made = q && !q.mark ? this.#made(q) : null, to = made?.at && made.paths.length && !this.#shows(q!, made.at) ? made : null, was = this.#hint; if (!to && !was) return; this.#hint = to; if (was?.at?.day !== to?.at?.day || was?.data !== to?.data || !sameWay(was?.way ?? null, to?.way ?? null)) this.page.chart.invalidateOver(); }
  #date(day: number): string { return dayWords(this.page.days.from + day * DAY); }
  #shows(q: Key, at: Moment | null): boolean { const had = this.#key, now = this.#now; return had !== null && now !== null && now.at?.day === at?.day && had.id === q.id && had.mark === q.mark && (had.at === null) === (q.at === null) && (q.at === null || Math.abs(q.at - had.at!) < 1e-6 * Math.max(1, Math.abs(q.at))); }
  /** What is asked about as it is drawn now; null once it is not. */
  #asks(k: Key): Asks | null {
    const { chart, days: { c } } = this.page; if (k.at === null) { const l = chart.lines.find(q => q.id === k.id); return l ? { name: chart.nameOf(l), level: null, mark: null, color: l.color, read: i => c[i]!, line: i => l.data[i]! > 0 ? l.data[i]! : NaN, data: l.data, log: true, say: null, near: null } : null; }
    const s = chart.strips.find(q => q.id === k.id), v = k.at; return s ? { name: s.name, level: s.say(v), mark: k.mark ? signalName(k.mark) : null, color: s.color || k.color, read: i => { const q = s.data[i]!; return s.log && !(q > 0) ? NaN : q; }, line: () => v, data: s.data, log: s.log && v > 0, say: q => s.say(q), near: null } : null;
  }
  /** The same line is asked about over and over while the pointer goes along it. */
  #waysOf({ id, at }: Key, q: Asks): Ways {
    const { n } = this.page.days, ends = q.read(n - 1) + (q.line(n - 1) || 0), had = this.#known.find(o => o.id === id && o.at === at && o.data === q.data && o.n === n && o.ends === ends); if (had) return had.ways;
    const ways = new Ways(q.read, q.line, n, q.log); this.#known.unshift({ id, at, data: q.data, n, ends, ways }); this.#known.length = Math.min(this.#known.length, 4); return ways;
  }
  /** How many days on the lines are asked to run. */
  get #asksFor(): number { return Math.round((this.page.settings.state.followed.months || USUAL) * MONTH); }
  /** The kinds a day is held against, its own first. */
  #tried(own: Way, { level }: Asks): Way[] { const crossed = (side: Side): Way => ({ kind: 'cross', side, days: 0 }); return [own, ...(own.kind === 'back' ? [crossed(otherSide(own.side)), crossed(own.side)] : own.kind === 'days' ? [crossed(own.side)] : level === null ? [{ kind: 'back', side: otherSide(own.side), days: 0 } as const] : [])]; }
  /**
   * The line or the level moved to where earlier periods came nearest to it, for a day that stands further out than any of them did: the times it had been
   * there before, if any, are of the last weeks or months, and hardly anything has followed them yet. Null where there are others.
   */
  #moved(k: Key, q: Asks): Asks | null {
    const { day } = k, w = this.#waysOf(k, q), { months } = this.page.settings.state.followed, had = this.#nears; if (had?.w === w && had.day === day && had.months === months) return had.to; const to = this.#toNearest(k, q, w); this.#nears = { w, day, months, to }; return to;
  }
  #nears: { readonly w: Ways; readonly day: number; readonly months: number; readonly to: Asks | null } | null = null;
  #toNearest(k: Key, q: Asks, w: Ways): Asks | null {
    const { day } = k, { c } = this.page.days, span = this.#asksFor, own = w.on(day); if (own && this.#tried(own, q).some(way => this.#timesOf(w, way, day).told)) return null; const { log, level } = q, gap = (i: number): number => log ? Math.log(q.read(i) / q.line(i)) : q.read(i) - q.line(i);
    const to = nearestGap(gap, day, LEAD, (a, b) => sameTime(c, a, b, span)); if (!to) return null; const move = (v: number): number => log ? v * Math.exp(to.gap) : v + to.gap, at = k.at === null ? null : move(k.at), said = at === null ? multipleText(Math.exp(to.gap)) : q.say!(at), next: Asks = { ...q, line: i => move(q.line(i)), near: { gap: to.gap, said, at, side: to.side } };
    return said !== level && this.#timesOf(this.#waysOf(k, next), { kind: 'cross', side: to.side, days: 0 }, day).told ? next : null;
  }
  /**
   * The day the lines start on is the one pressed. What it is held against is its own kind, with the longest stay before it had itself that leaves an earlier
   * time; and where there was none of its kind, what is nearest to that. A level that had never been reached before has none, and starts where it was reached.
   */
  #started(k: Key, q: Asks, last: number): Start {
    const w = this.#waysOf(k, q), none: Start = { at: null, own: null, way: null, least: STAYS[0], times: [] }, crossed = (side: Side): Way => ({ kind: 'cross', side, days: 0 }); let { day } = k;
    // With the chart cut before the day pressed it is the last such day by then.
    if (day > last) { const way = k.way ?? this.#way, m = way && w.times(way.kind === 'days' ? crossed(way.side) : way, STAYS[0]).filter(o => o.day <= last).at(-1); if (!m) return none; day = m.day; }
    const own = w.on(day); if (!own) return none; const at = (way: Way): Moment => ({ day, to: way.kind === 'back' ? otherSide(way.side) : way.side });
    // Held against where others came nearest, one alone that lasted as long says less than all that came there.
    const tried = k.way ? [k.way] : q.near ? own.kind === 'days' && own.side === q.near.side ? [own, crossed(q.near.side)] : [crossed(q.near.side)] : this.#tried(own, q);
    const all = tried.map(way => ({ way, ...this.#timesOf(w, way, day, k.least) })), got = k.way ? all[0] : all.find(o => o.told > (q.near && o.way.kind === 'days' ? 1 : 0)) ?? all.find(o => o.before);
    if (got) return { at: at(got.way), own, way: got.way, least: got.least, times: q.near ? got.times.filter(o => o.day > day || !tooSoon(o.day, day, this.#asksFor)) : got.times };
    const began = w.began(own.side, day); if (!began) return none; const way = crossed(own.side); return { at: { day: began.day, to: own.side }, own: way, way, least: STAYS[0], times: w.times(way, STAYS[0]).filter(o => o.day !== began.day) };
  }
  /** The others of a kind: neither the day itself nor what it is part of. `before`: how many of them came before it; `told`: long enough before to say what followed. */
  #timesOf(w: Ways, way: Way, day: number, chosen?: Stay): { readonly least: Stay; readonly times: Time[]; readonly before: number; readonly told: number } {
    const span = this.#asksFor, own = chosen ?? w.stay(way, day), mine = w.mine(way, day), some = (least: Stay): { least: Stay; times: Time[]; before: number; told: number } => { const times = w.times(way, least).filter(o => o.day !== day && o.day !== mine); const before = times.filter(o => o.day < day); return { least, times, before: before.length, told: before.filter(o => !tooSoon(o.day, day, span)).length }; }; if (chosen) return some(own);
    const all = STAYS.filter(o => o <= own).reverse().map(some); return all.find(o => o.told) ?? all.find(o => o.before) ?? some(own);
  }
  /** A signal's days are the Compass's own. */
  #signed(k: Key, last: number): Start { const signs = this.page.compass.signs(k.mark!), at = momentOn(signs, Math.min(k.day, last), k.to!); return { at, own: null, way: null, least: STAYS[0], times: at ? signs.filter(m => m.to === at.to && m !== at).map(({ day }) => ({ day, stay: 0 })) : [] }; }
  #editsOf({ id, at, mark }: Key, way: Way | null, make = false): Edits | null { const name = [this.page.coin, id, at, mark, way?.kind, way?.side, way?.days].join('|'), had = this.#edits.get(name) ?? null; if (had || !make) return had; const e: Edits = { out: new Set(), add: new Set() }; this.#edits.set(name, e); return e; }
  #made(k: Key): Shown | null {
    const asked = this.#asks(k), { days, settings } = this.page, { from, n, c } = days; if (!asked || !n) return null; const last = n - 1, q = !k.mark && k.day <= last && this.#moved(k, asked) || asked;
    const { months, calm, starts } = settings.state.followed, start = k.mark ? this.#signed(k, last) : this.#started(k, q, last), { at, way, times } = start; if (!at) return { ...q, ...start, rule: [], picked: [], paths: [], periods: [], leads: new Set(), clear: [], counted: [], names: [], price: NaN, days: 0, sofar: false, live: false };
    // They run so many months past today, or past their own day where that is longer ago; or only as far as this time has come.
    const age = last - at.day, latest = !times.some(m => m.day > at.day), sofar = !months && latest && age >= SOFAR, span = Math.round((months || USUAL) * MONTH), live = age <= span && !sofar, ahead = sofar ? age : live ? age + span : span, over = way?.kind === 'back' ? undefined : (day: number, by: number): number => overOn(q.read, q.line, { day, to: at.to }, by + 1);
    const paths = (list: readonly number[]): Path[] => pathsOf({ close: c, days: ahead, scaled: calm, ...(over ? { over } : {}) }, list, at.day), e = this.#editsOf(k, way), mine = times.map(m => m.day), rule = paths(mine), picked = e && e.out.size + e.add.size ? paths([...mine.filter(d => !e.out.has(d)), ...e.add].sort((a, b) => a - b)) : rule;
    const periods = (list: readonly Path[]): number[][] => periodsOf(c, list.map(m => m.day), ahead, d => !!e?.add.has(d)), leadsOf = (all: readonly (readonly number[])[]): Set<number> => new Set(starts === 'all' ? all.flat() : all.map(g => starts === 'last' ? g.at(-1)! : g[0]!)), groups = periods(picked), leads = leadsOf(groups), ruled = picked === rule ? leads : leadsOf(periods(rule));
    const stand = picked.filter(m => leads.has(m.day)), first = stand.slice(-MOST_PATHS)[0]?.day ?? 0, since = starts === 'last' ? groups.find(g => g.includes(first))?.[0] ?? first : first, lines = picked.filter(m => m.day >= since);
    const day = (m: { readonly day: number }): number => from + m.day * DAY, year = (m: { readonly day: number }): number => new Date(day(m)).getUTCFullYear(), others = (m: Path): readonly { readonly day: number }[] => [at, ...(leads.has(m.day) ? stand : picked).filter(o => o !== m)], month = (m: { readonly day: number }): string => monthWords(day(m));
    const names = picked.map(m => !others(m).some(o => year(o) === year(m)) ? String(year(m)) : others(m).some(o => month(o) === month(m)) ? dayWords(day(m)) : month(m));
    return { ...q, ...start, rule, picked, paths: lines, periods: groups, leads, clear: lines.filter(m => leads.has(m.day)), counted: rule.filter(m => ruled.has(m.day)), names, price: c[at.day]!, days: ahead, sofar, live };
  }

  // ---- showing it and letting it go ------------------------------------------------------------------------------------------------

  /**
   * A press on something: what followed is shown from the day pressed on, and pressed on again it goes. Where there was no earlier time a press may mean
   * something else there: false; but a level in a strip is pressed for itself, and that is said of it (`level`: where it was pressed, and whether by a
   * finger, which leaves no pointer there). The chart stays where it is then, and goes back from there once that is let go.
   */
  press(q: Key, level: { readonly x: number; readonly touch: boolean } | null = null): boolean {
    const next = this.#made(q); if (!next || (!next.paths.length && !level)) return false; if (this.#shows(q, next.at)) { this.letGo(); return true; }
    const from = this.#standing(); this.#key = q; this.#asked = q.day; this.#way = next.way; this.#now = this.#hint = null; this.#picking = false; this.#marks.clear(); this.#begin(); this.page.refresh(); if (level && !next.paths.length) this.#x = level.x;
    if (level?.touch && next.at && !next.paths.length) { this.#pin = next.at.day; this.#low = this.#tapped = this.#finger = true; } this.#look(from); return true;
  }
  #begin(): void { this.#begun = still() ? 0 : performance.now(); }
  /** For the tour: what a press on a line asks, of the last time it was crossed either way that had others before it; null where there was none. */
  latest(id: string): Key | null {
    const q: Key = { id, at: null, day: this.page.days.n - 1, color: '' }, asks = this.#asks(q); if (!asks) return null; const w = this.#waysOf(q, asks), days = (['below', 'above'] as const).flatMap(side => { const all = w.times({ kind: 'cross', side, days: 0 }, 30); return all.length > 1 ? [all.at(-1)!.day] : []; }); return days.length ? { ...q, day: Math.max(...days) } : null;
  }
  /** The same press by the tour's hand, and a choice of the menu's: what it is drawn with is lent. */
  show(q: Key): void { this.drop(); this.#shown = true; if (!this.press(q)) this.#shown = false; }
  /** For its way along the lines: the days they run from and to, whether that is past today, and where the newest of them stood on one. */
  get shown(): { readonly to: number; readonly live: boolean; at(day: number): number } | null {
    const s = this.#now, grew = s?.clear.at(-1)?.grew; if (!s?.at || !grew) return null; const from = s.at.day; return { to: from + grew.length - 1, live: s.live, at: day => s.price * grew[clamp(Math.round(day - from), 0, grew.length - 1)]! };
  }
  turn(next: Partial<MacroPage['settings']['state']['followed']>): void { const { settings } = this.page, from = this.#standing(); settings.lend({ followed: { ...settings.state.followed, ...next } }); this.#look(from, true); }
  /** `ms`: how long the chart takes to go back; 0 where something else moves it next. */
  letGo(ms?: number): boolean {
    if (!this.#key) return false; const back = this.#toGo; this.drop(); this.page.refresh(); if (back) this.#home(back, ms); return true;
  }
  /** Escape: out of picking days first, or back to all lines alike, and then out of all of it. */
  escape(): boolean { if (this.#picking) { this.#pick(false); return true; } return this.#level() || this.letGo(); }
  /** Where the chart goes back to: nowhere once a hand has moved it. */
  get #toGo(): Back | null { const back = this.#back; return back !== null && stands(this.page.chart.view, back.to) ? back : null; }
  /** It goes at once, and the chart stays where it is: with the view, the coin, or what the tour and the course bring. */
  drop(): void { this.#key = this.#now = this.#back = this.#hint = null; this.#shown = this.#picking = false; this.#marks.clear(); this.#spots = this.#tags = []; this.page.chart.held = null; this.#yield(); this.quiet(); }
  /** The rest of the chart steps back for the lines, and far back where only the days this time has behind it are shown. */
  #yield(): void { const { chart } = this.page, s = this.#now, on = s?.paths.length ? s.sofar ? 'days' : 'on' : 'off'; chart.hush('earlier', on !== 'off', on === 'days' ? 0.16 : 0.5); chart.earlier = on; }
  /** A finger touched something else than the chart: it is done with the pin it tapped. */
  untap(): void { if (this.#tapped) { this.quiet(); this.page.chart.invalidateOver(); } }
  quiet(): void { this.#day = this.#lit = this.#pin = this.#aimed = -1; this.#tapped = this.#tagged = false; this.#card?.hide(); }

  /** The page draws again, once its lines and strips are in place: the days may have changed, or the line is no longer drawn. */
  refresh(): void {
    const { page } = this; let k = this.#key; if (!k) return; if (!page.days.n || page.course.running || (page.tour.running && !this.#shown)) { this.drop(); return; }
    // Under the folded history the chart goes back unseen.
    if (page.folded) { const back = this.#toGo; this.drop(); if (back) queueMicrotask(() => this.#home(back, 0)); return; }
    // While a hand pulls a line they stay as they were, or the prices would move under it; once it lets go, lines that start where it was crossed start where it is crossed at its new place, and the chart goes there.
    if (page.pulling && this.#now) return; const had = this.#now, side = had?.own?.kind === 'cross' && !had.near && k.day < page.days.n ? had.own.side : null, q = side ? this.#asks(k) : null;
    if (side && q && q.data !== had!.data) { let near = -1; for (const { day } of this.#waysOf(k, q).times({ kind: 'cross', side, days: 0 }, STAYS[0])) if (near < 0 || Math.abs(day - this.#asked) < Math.abs(near - this.#asked)) near = day; if (near >= 0 && near !== k.day) this.#key = k = { ...k, day: near }; }
    const was = had?.at, now = page.settings.state.measure ? null : this.#made(k);
    if (!now) { const back = this.#toGo; this.drop(); if (back) queueMicrotask(() => this.#home(back)); return; }
    this.#now = now; for (const d of this.#marks) if (!now.picked.some(q => q.day === d)) this.#marks.delete(d); if (now.paths.length) this.#ends = this.#named(now); if (this.#tapped && this.#pin !== now.at?.day && !this.#others(now).some(m => m.day === this.#pin)) this.quiet(); page.chart.held = now.at && k.at !== null ? { id: k.id, at: now.near?.at ?? k.at, ...(now.near ? { own: k.at } : {}), day: k.mark ? -1 : now.at.day, color: now.color, others: k.mark ? [] : this.#others(now).map(({ day }) => ({ day, on: now.leads.has(day) })), lit: -1 } : null; this.#yield(); if (!was || !now.at || was.day === now.at.day) return;
    if (page.replaying) this.#begun = 0; else { this.#begin(); queueMicrotask(() => { if (this.#now === now) this.#look(this.#standing()); }); }
  }

  /** The names at the lines' ends: of those that stand for a period. */
  #named({ picked, names, leads }: Shown): string[] { return names.filter((_, i) => leads.has(picked[i]!.day)); }
  /** The other days of the kind, those to come after this one too and those left out by hand (`off`), and the ones put in. */
  #others(s: Shown): { readonly day: number; readonly off: boolean }[] { const e = this.#key && this.#editsOf(this.#key, s.way), list = s.times.map(({ day }) => ({ day, off: !!e?.out.has(day) })); return e?.add.size ? [...list, ...[...e.add].map(day => ({ day, off: false }))].sort((a, b) => a.day - b.day) : list; }

  // ---- where the chart stands ------------------------------------------------------------------------------------------------------

  get #start(): number { const s = this.#now; return this.page.days.from + (s?.at?.day ?? 0) * DAY; }
  get #tall(): boolean { return this.page.chart.narrow; }
  get #wide(): number { return endsWide(this.#ends, this.#tall) + (this.page.chart.striped ? this.page.chart.endRoom : 0); }
  /** The days kept after today for the lines, and the room for the words at their ends: without a line none, but where the chart has gone there for others, or a replay may still bring some. */
  get least(): number { const s = this.#now; return s?.at && (s.paths.length || this.#back || this.page.replaying) ? Math.max(s.sofar ? 1 : 0, s.at.day + s.days - (this.page.days.n - 1)) : 0; }
  get spare(): number { return this.least ? this.#wide : 0; }
  #standing(): Omit<Back, 'to'> { const { page } = this, { chart } = page, { t0, t1 } = chart.view; return { span: page.spanNow(), t0, t1, auto: chart.auto, prices: chart.prices }; }
  /** The stretch of time that holds all of them, and some of what came before: less of that where there is little room. */
  get #window(): Window | null {
    const s = this.#now, { chart } = this.page; if (!s?.paths.length) return null; const long = s.days * DAY, lead = s.sofar ? 0.08 * long : Math.max(45 * DAY, long * (chart.narrow ? 0.14 : 0.3)), t0 = this.#start - lead, room = Math.min(0.4, this.#wide / chart.plotW); return { t0, t1: t0 + (long + lead) / (1 - room) };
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
  #crossed({ name, near, level: own, mark }: Asks, { day, to }: Moment, gap = ' '): string {
    const level = near?.said ?? own, when = dayWords(this.page.days.from + day * DAY).replaceAll(' ', gap), low = to === 'below'; if (mark !== null) return t('{name}: {signal} on {day}', { name, signal: mark, day: when });
    return level === null ? low ? t('{name}: price went below it on {day}', { name, day: when }) : t('{name}: price went above it on {day}', { name, day: when }) : low ? t('{name}: went below {level} on {day}', { name, level, day: when }) : t('{name}: went above {level} on {day}', { name, level, day: when });
  }
  /** A day of a kind in a sentence: that it crossed then, or how long it had been on the side it was on or came back from. */
  #said1(s: Asks, way: Way, day: number, stay: number, gap = ' '): string {
    if (way.kind === 'cross') return this.#crossed(s, { day, to: way.side }, gap); const { name } = s, level = s.near?.said ?? s.level, n = way.kind === 'days' ? way.days : stay, w = { name, day: this.#date(day).replaceAll(' ', gap), level: level ?? '' }, low = way.side === 'below';
    return level === null ? low ? tn(n, '{name}: {day}, after {n} day below it', '{name}: {day}, after {n} days below it', w) : tn(n, '{name}: {day}, after {n} day above it', '{name}: {day}, after {n} days above it', w) : low ? tn(n, '{name}: {day}, after {n} day below {level}', '{name}: {day}, after {n} days below {level}', w) : tn(n, '{name}: {day}, after {n} day above {level}', '{name}: {day}, after {n} days above {level}', w);
  }
  /** The day the lines start on, as what it is itself, whatever it is held against; and another of the days, put in by hand (its date alone) or of the kind. */
  #startSays(s: Shown, gap = ' '): string { const { at, own } = s; return own ? this.#said1(s, own, at!.day, own.kind === 'back' ? this.#waysOf(this.#key!, s).behind(own.side, at!.day) : 0, gap) : this.#crossed(s, at!, gap); }
  #otherSays(s: Shown, day: number): string { const q = s.times.find(o => o.day === day); return !q ? `${s.name}: ${this.#date(day).replaceAll(' ', '\u00a0')}` : s.way ? this.#said1(s, s.way, day, q.stay, '\u00a0') : this.#crossed(s, { day, to: s.at!.to }, '\u00a0'); }
  /** A kind of day in a few words, for the row's key, its menu and the card of a line. */
  #wayOf({ near, level: own }: Asks, { kind, side, days: n }: Way): string {
    const level = near?.said ?? own, low = side === 'below', w = { level: level ?? '' };
    if (kind === 'days') return level === null ? low ? tn(n, '{n} day after falling below it', '{n} days after falling below it') : tn(n, '{n} day after rising above it', '{n} days after rising above it') : low ? tn(n, '{n} day after falling below {level}', '{n} days after falling below {level}', w) : tn(n, '{n} day after rising above {level}', '{n} days after rising above {level}', w);
    if (kind === 'back') return level === null ? low ? t('Reached it from below') : t('Reached it from above') : low ? t('Reached {level} from below', w) : t('Reached {level} from above', w);
    return level === null ? low ? t('Fell below it') : t('Rose above it') : low ? t('Fell below {level}', w) : t('Rose above {level}', w);
  }
  /**
   * Its row: the day the lines start on; how far this time had come by today, or by the day pointed at, and how far the earlier ones had by then; how many
   * of those stood higher, or lower where that were more, on the day pointed at or at the end, beside how often that is so of any day of these years; and
   * from how many years they are, where several are of one: those went through the same months. What the rule had come to is told whole, and what a hand
   * made of it after that.
   */
  #sayings(s: Shown): string[] {
    const { at, picked, rule, counted } = s; if (!at) return [t('{name}: not crossed by then', { name: s.name })]; if (this.#picking) return [t('Press a day to add it, or a pin to leave it out')]; const what = this.#startSays(s);
    if (!picked.length) return [what, ...rule.length ? [t('all left out by hand')] : this.#first(s)]; const { days: { from, c } } = this.page, on = this.#day, old = this.#old, out = [what, ...this.#farther(s)], onDay = (day: number, said: string): string => t('Day {day}: {said}', { day, said });
    const day = on > 0 && on <= old ? on : old, stand = picked.filter(q => s.leads.has(q.day)), then = stand.flatMap(q => q.grew[day] === undefined ? [] : [q.grew[day]!]);
    if (day > 0 && then.length) {
      const own = c[at.day + day]! / c[at.day]!, lo = Math.min(...then), hi = Math.max(...then), w = { own: inked(own), low: inked(lo), high: inked(hi) };
      out.push(onDay(day, then.length < 2 ? t('this time {own}, the earlier one {low}', w) : own < lo ? t('this time {own}, below all earlier ones ({low} to {high})', w) : own > hi ? t('this time {own}, above all earlier ones ({low} to {high})', w) : t('this time {own}, earlier ones {low} to {high}', w)));
    }
    const all = rule.length ? counted : stand, h = on > 0 ? on : s.days, { up, down, of } = countOn(all, h), yearOf = (q: Path): number => new Date(from + q.day * DAY).getUTCFullYear();
    if (of) {
      const any = anyOn(c, all[0]!.day, at.day, h), more = up >= down, w = { k: more ? up : down, of, year: yearOf(all[0]!), share: Math.round(100 * (more ? any.up : any.of - any.up) / Math.max(1, any.of)) }, again = rule.length - counted.length, said = leading(again && of > 1 ? more ? t('*{k} of {of} periods higher* ({share} in 100 from any day since {year})', w) : t('*{k} of {of} periods lower* ({share} in 100 from any day since {year})', w) : more ? t('*{k} of {of} higher* ({share} in 100 from any day since {year})', w) : t('*{k} of {of} lower* ({share} in 100 from any day since {year})', w), more); out.push(h === day && out.length > 1 ? said : onDay(h, said));
      const years = new Set(all.map(yearOf)).size, q = { k: rule.length, n: all.length }, last = this.page.settings.state.followed.starts === 'last'; if (again) out.push(q.n === 1 ? last ? t('{k} starts in one period (last clear, others faint)', q) : t('{k} starts in one period (first clear, others faint)', q) : last ? t('{k} starts in {n} periods (last of each clear, others faint)', q) : t('{k} starts in {n} periods (first of each clear, others faint)', q)); else if (years < all.length) out.push(years === 1 ? t('all {k} are from one year', { k: all.length }) : t('the {k} are from {n} different years', { k: all.length, n: years }));
      const e = this.#editsOf(this.#key!, s.way); if (picked !== rule && rule.length && e) { const mine = countOn(stand, h), less = rule.filter(q => e.out.has(q.day)).length, plus = picked.length - rule.length + less, change = [less && `−${less}`, plus && `+${plus}`].filter(q => !!q).join(', '); if (mine.of) out.push(leading(more ? t('your choice ({change}): *{k} of {of} higher*', { change, k: mine.up, of: mine.of }) : t('your choice ({change}): *{k} of {of} lower*', { change, k: mine.down, of: mine.of }), more)); }
    }
    if (this.page.settings.state.followed.calm) out.push(t('scaled to today’s swings')); return out;
  }
  /** Where the day stands further out than any earlier period did: that, and what it is held against instead, for which a phone's row has no room (the level and its dots show it). */
  #farther({ near, level }: Shown): string[] {
    if (!near) return []; const low = near.side === 'below'; if (isHandset()) return [low ? t('Never this low before this fall') : t('Never this high before this rise')]; if (level === null) return [low ? t('Never this low against the line before this fall, so the nearest earlier lows are shown') : t('Never this high against the line before this rise, so the nearest earlier highs are shown')];
    return [low ? t('Never this low before this fall, so the nearest earlier lows are shown') : t('Never this high before this rise, so the nearest earlier highs are shown')];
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
    const s = this.#now, row = this.page.followedLine, slim = compactBar(), months = this.page.settings.state.followed.months, words = s ? this.#sayings(s) : [], kind = s?.way ? this.#picking ? t('Done') : `${this.#wayOf(s, s.way)} · ${s.picked.length}` : '', key = s ? `${slim}|${months}|${s.sofar}|${s.live}|${s.color}|${kind}|${this.#marks.size}|${words.join('|')}` : ''; if (key === this.#said) return; this.#said = key;
    setHidden(row, !s); if (!s) return; if (this.#built !== slim) this.#build(row, slim); setHidden(this.#kind, !kind); this.#kind.textContent = kind; this.#kind.ariaPressed = String(this.#picking); this.#kind.dataset.tip = this.#picking ? t('Back to the lines') : t('Choose which earlier times to compare and where the lines start'); setHidden(this.#off, this.#picking); setHidden(this.#far, !s.paths.length || this.#picking); this.#far.textContent = this.#farSays(s.sofar ? 0 : months || USUAL, s.days, s.live); setHidden(this.#out, !this.#marks.size || this.#picking); this.#out.textContent = `${tn(this.#marks.size, '{n} highlighted', '{n} highlighted')} ×`; this.#mark.style.setProperty('--key', s.color);
    // The sentence of today's day is a key to those days alone, and back: a finger finds no menu behind the word it is about.
    const alone = this.#alone && !this.#picking && this.#old > 0, days = s.near ? 2 : 1, at = document.activeElement, held = at instanceof HTMLElement && at.classList.contains('mc-fw-days') && this.#words.contains(at); this.#words.replaceChildren(...words.map((w, i) => alone && i === days ? el('button', { type: 'button', class: 'mc-fw-days mc-flat', ariaPressed: String(s.sofar), tip: s.sofar ? t('Back to the months ahead') : t('Show only these days across the whole chart'), onclick: () => this.#set({ months: s.sofar ? this.#long : 0 }) }, ...wordsOf(w)) : el('span', {}, ...wordsOf(w)))); if (held) this.#words.querySelector<HTMLElement>('.mc-fw-days')?.focus({ preventScroll: true });
  }
  /** Whether this time is the last there was and has days enough behind it to be set beside the others alone; and the months to go back to from there. */
  get #alone(): boolean { const s = this.#now, last = this.page.days.n - 1; return !!s?.at && s.picked.length > 0 && !s.times.some(m => m.day > s.at!.day) && last - s.at.day >= SOFAR; }
  /** The row's ×, away while days are picked: there Done is the one way out. */
  #off = el('button', {});
  #long: FollowedMonths = USUAL;
  #set(next: Partial<MacroPage['settings']['state']['followed']>): void { const { settings } = this.page, was = settings.state.followed, from = this.#standing(); if (was.months) this.#long = was.months; settings.set({ followed: { ...was, ...next } }); this.#look(from, true); }
  #build(row: HTMLElement, slim: boolean): void {
    this.#built = slim; const name = t('What followed'), help = el('button', { type: 'button', class: 'script-row-about', ariaLabel: `${t('What this shows')}: ${name}`, tip: t('What this shows') }), off = this.#off = el('button', { type: 'button', class: 'script-row-off', ariaLabel: `${t('Remove')}: ${name}`, tip: t('Remove') });
    help.onclick = () => this.page.toGuide('macro-followed'); off.onclick = () => { this.letGo(); }; this.#far.dataset.tip = t('How far ahead the lines run and how they are scaled'); row.classList.toggle('slim', slim);
    row.replaceChildren(this.#mark, el('span', { class: 'mc-hz-name', textContent: name }), this.#kind, this.#far, this.#out, el('span', { class: 'script-row-tool mc-tools' }, help, off), this.#words);
  }
  #farMenu(): void {
    const { followed } = this.page.settings.state, s = this.#now, age = s?.at ? this.page.days.n - 1 - s.at.day : 0, alone = this.#alone, live = !!s && (s.live || s.sofar);
    openMenu(this.#far, [{ id: 'far', heading: true, label: t('Time shown') }, ...FOLLOWED_MONTHS.filter(m => m || alone).map(m => m ? { id: String(m), label: this.#farSays(m, age, live), checked: !s?.sofar && m === (followed.months || USUAL) } : { id: '0', label: tn(age, 'First {n} day only', 'First {n} days only'), checked: s?.sofar ?? false, tip: t('Only the days so far, across the whole chart: where this time pulled away from the earlier ones') }),
      { id: 'large', heading: true, label: t('Size of the moves') }, { id: 'was', label: t('As they were'), checked: !followed.calm, tip: t('How far the price actually moved each time') }, { id: 'calm', label: t('Scaled to today’s swings'), checked: followed.calm, tip: t('Price swings were largest in the early years. Each earlier line is scaled to match the swings in the year before the lines start.') }, { id: 'course', action: true, label: t('Test the idea behind it in the course →') }], '', {
      onPreview: () => {}, onSelect: id => id === 'course' ? void this.page.course.take('followed') : this.#set(id === 'was' || id === 'calm' ? { calm: id === 'calm' } : { months: Number(id) as FollowedMonths }) }, 'left', { title: t('What followed') });
  }
  /**
   * What the lines are held against: the kind of earlier times, the day's own first and then each other there was; how long those had been on the side
   * before; the day the lines start on, with the last it crossed and today beside it; and the days picked by hand.
   */
  #wayMenu(): void {
    const s = this.#now, k = this.#key; if (!s?.at || !s.way || !k) return; const w = this.#waysOf(k, s), day = s.at.day, last = this.page.days.n - 1, { way, own } = s, k0 = { ...k, day }, side = own ? own.kind === 'back' ? own.side : own.side : 'below', began = w.began(side, day);
    const kinds: Way[] = [...(own ? [own] : []), ...(['back', 'cross'] as const).flatMap(kind => (['below', 'above'] as const).map((o): Way => ({ kind, side: o, days: 0 }))), ...(began && began.day < day && own?.kind !== 'days' ? [{ kind: 'days' as const, side, days: day - began.day }] : [])].filter((o, i, all) => all.findIndex(q => sameWay(o, q)) === i);
    const rows = kinds.map(o => ({ o, ...this.#timesOf(w, o, day, sameWay(o, way) ? s.least : undefined) })).filter(o => o.before || sameWay(o.o, way)), before = way.kind === 'back' ? way.side : otherSide(way.side), stays = STAYS.map(q => ({ q, n: this.#timesOf(w, way, day, q).before })).filter(o => o.n || o.q === s.least);
    const again = s.rule.length - periodsOf(this.page.days.c, s.rule.map(q => q.day), s.days).length, starts = [{ day, what: own?.kind === 'cross' ? this.#wayOf(s, own) : day === last ? t('Today') : '' }, ...(began && began.day !== day ? [{ day: began.day, what: this.#wayOf(s, { kind: 'cross', side, days: 0 }) }] : []), ...(day !== last ? [{ day: last, what: t('Today') }] : [])].sort((a, b) => a.day - b.day), e = this.#editsOf(k, way), edited = !!e && e.out.size + e.add.size > 0;
    openMenu(this.#kind, [{ id: 'kind', heading: true, label: t('Compare with earlier times') }, ...rows.map(({ o, before: n }, i) => ({ id: `kind:${i}`, label: `${this.#wayOf(s, o)} · ${n}`, checked: sameWay(o, way), ...(o.kind === 'back' ? { tip: t('After moving well away, the price or reading closed near the line or level again (within twice its usual daily move) or on the other side. Days when it then turned back count too.') } : {}) })),
      { id: 'stay', heading: true, label: before === 'below' ? t('After at least this long below') : t('After at least this long above') }, ...stays.map(({ q, n }) => ({ id: `stay:${q}`, label: `${tn(q, '{n} day in a row', '{n} days in a row')} · ${n}`, checked: q === s.least })),
      ...(again > 0 ? [{ id: 'same', heading: true, label: t('Several starts in one period') }, ...([['first', t('Draw the first clearly'), t('Starts less than a year apart and at about the same price count as one period. Later starts in the period stay as faint lines.')], ['last', t('Draw the last clearly'), t('The one before the price finally moved away. On the day itself nobody could know it was the last.')], ['all', t('Draw them all alike'), t('Every start is drawn and counted separately, even when several show almost the same weeks.')]] as const).map(([id, label, tip]) => ({ id: `same:${id}`, label, tip, checked: id === this.page.settings.state.followed.starts }))] : []),
      ...(starts.length > 1 ? [{ id: 'start', heading: true, label: t('Where the lines start') }, ...starts.map(q => ({ id: `day:${q.day}`, label: [this.#date(q.day), q.what].filter(Boolean).join(' · '), checked: q.day === day }))] : []),
      { id: 'pick', action: true, label: t('Choose earlier days by hand') }, ...(edited ? [{ id: 'undo', action: true, label: t('Undo my changes') }] : [])], '', {
      onPreview: () => {}, onSelect: id => { const [what, v = ''] = id.split(':'); if (what === 'kind') { const o = rows[Number(v)]!.o; this.#ask({ ...k0, way: o, least: undefined }); } else if (what === 'stay') this.#ask({ ...k0, way, least: Number(v) as Stay }); else if (what === 'day') this.#ask({ ...k0, day: Number(v), way: undefined, least: undefined }); else if (what === 'same') this.#set({ starts: v as FollowedStarts }); else if (what === 'pick') this.#pick(true); else if (what === 'undo') { e!.out.clear(); e!.add.clear(); this.#ask(k); } } }, 'left', { title: t('What followed') });
  }
  /** Something else is asked of the same line: they are drawn anew, and the chart goes there. */
  #ask(k: Key): void { const from = this.#standing(); this.#marks.clear(); this.#key = k; this.#asked = k.day; this.#now = null; this.#way = this.#made(k)?.way ?? this.#way; this.#begin(); this.quiet(); this.page.refresh(); this.#look(from, true); }

  // ---- picked by hand --------------------------------------------------------------------------------------------------------------

  /** A day left out, or back in, or one put in that is of no kind, and out again. Only days before the one the lines start on can be. */
  #toggle(day: number): void { const s = this.#now, k = this.#key; if (!s?.at || !k || day >= s.at.day) return; const e = this.#editsOf(k, s.way, true)!, set = s.times.some(o => o.day === day) ? e.out : e.add; if (!set.delete(day)) set.add(day); this.#begun = 0; this.page.refresh(); this.page.chart.invalidateOver(); }
  /** While days are picked the chart shows all of its days, a press on any of them takes it, and the lines wait; then it goes back to those. */
  #pick(on: boolean): void {
    const { chart } = this.page; this.#picking = on; this.quiet(); if (on) { const { to: _, ...from } = this.#back ?? { ...this.#standing(), to: null }, { t0, t1 } = chart.whole; this.#back = { ...from, to: { t0, t1 } }; chart.go(t0, t1, 620); } else this.#look(this.#standing(), true); this.say(); chart.invalidate(); chart.invalidateOver();
  }
  /** The day a press there would take: a pin's, or the one under it. */
  #dayUnder(x: number, y: number, touch: boolean): number { const { chart, days: { from, n, c } } = this.page, pin = this.#spotAt(x, y, touch); if (pin >= 0) return pin; const day = clamp(Math.floor((chart.view.tOf(x, chart.plotW) - from) / DAY), 0, n - 1), at = this.#key ? this.#dayAt(this.#key, day, touch) : day; return c[at]! > 0 ? at : -1; }
  #pickSays(s: Shown, day: number, touch: boolean): string {
    const e = this.#editsOf(this.#key!, s.way); if (day >= s.at!.day) return t('Only days before {day} can be added', { day: this.#date(s.at!.day) });
    return s.times.some(o => o.day === day) ? e?.out.has(day) ? touch ? t('Tap to put it back') : t('Press to put it back') : touch ? t('Tap to leave it out') : t('Press to leave it out') : e?.add.has(day) ? touch ? t('Tap to leave it out') : t('Press to leave it out') : touch ? t('Tap to add this day') : t('Press to add this day');
  }
  /** What a press on another time's pin offers. */
  #pinMenu(day: number, x: number, y: number, touch: boolean): void {
    const s = this.#now, k = this.#key; if (!s?.at || !k) return; const box = this.page.chart.over.getBoundingClientRect(), anchor = this.#anchor ??= el('div'), e = this.#editsOf(k, s.way), added = !!e?.add.has(day); Object.assign(anchor.style, { position: 'fixed', left: `${box.left + x}px`, top: `${box.top + y}px`, width: '1px', height: '1px', pointerEvents: 'none' }); document.body.append(anchor);
    this.quiet(); this.page.soon(() => openMenu(anchor, [{ id: 'name', heading: true, label: this.#otherSays(s, day) }, { id: 'start', action: true, label: t('Start the lines here') }, ...(s.picked.some(q => q.day === day) ? [{ id: 'mark', action: true, label: this.#marks.has(day) ? t('Remove the highlight') : t('Highlight its line') }] : []), ...(day < s.at!.day ? [{ id: 'out', action: true, label: e?.out.has(day) ? t('Put it back') : t('Leave it out') }] : [])], '', { onPreview: () => {}, onSelect: id => id === 'out' ? this.#toggle(day) : id === 'mark' ? this.#lift(day, true) : this.#ask({ ...k, day, way: added ? undefined : k.mark ? undefined : s.way ?? undefined, least: added || k.mark ? undefined : s.least }) }, 'left', { title: this.#date(day), onClose: () => { this.#anchor?.remove(); this.#anchor = null; } }), touch);
  }

  // ---- brought out -----------------------------------------------------------------------------------------------------------------

  /** One is brought out and the others stand back: alone, or beside those that are out already (`more`); the same press takes it back. */
  #lift(day: number, more: boolean): void { const m = this.#marks, alone = m.has(day) && m.size === 1; if (more) { if (!m.delete(day)) m.add(day); } else { m.clear(); if (!alone) m.add(day); } this.say(); this.page.chart.invalidate(); this.page.chart.invalidateOver(); }
  /** All of them alike again; false where they are. */
  #level(): boolean { if (!this.#marks.size) return false; this.#marks.clear(); this.say(); this.page.chart.invalidate(); this.page.chart.invalidateOver(); return true; }
  /** What a press on the line pointed at does. */
  #liftSays(day: number, touch: boolean): InfoLine { const had = this.#marks.has(day), n = this.#marks.size; return { text: touch ? had ? t('Tap the line to remove its highlight') : t('Tap the line to highlight it') : had ? n > 1 ? t('Ctrl + press to remove its highlight') : t('Press to remove the highlight') : n ? t('Ctrl + press to highlight it too') : t('Press to highlight it, Ctrl + press for several'), rule: true, wrap: true }; }
  /** The earlier time meant by its line there, or by its name at the end of that: its place among them; -1: none. A line of the chart's own there has a press of its own. */
  #pathAt(s: Shown, x: number, y: number, touch: boolean): number {
    const by = touch ? 8 : 0, tag = this.#tags.find(q => x >= q.x0 - by && x <= q.x1 + by && y >= q.y0 && y <= q.y1); if (tag) return s.picked.findIndex(q => q.day === tag.of);
    const { chart } = this.page, day = Math.floor((chart.view.tOf(x, chart.plotW) - this.#start) / DAY); return !s.paths.length || x >= chart.plotW || y < 0 || y >= chart.plotH || day < 1 || day > s.days || chart.lineAt({ x, y, region: 'plot', touch, alt: false }) ? -1 : this.#near(s, { x, y, touch }, day);
  }

  // ---- on the plot (for the chart's guest, ahead-view.ts) ---------------------------------------------------------------------------

  /** The price the lines start from, for its tag on the axis: today's own has one already. And the day pointed at, counted from the one they start on, beside its date. */
  get start(): number | null { const s = this.#now; return s?.at && s.paths.length && s.at.day < this.page.days.n - 1 ? s.price : null; }
  get note(): string { const s = this.#now; return s && this.#day >= 0 ? t('day {n}', { n: this.#day }) : ''; }

  #lay(r: GuestRoom): Lay { return { r, from: this.#start, price: this.#now!.price }; }
  /** How much of the lines is drawn, 0 to 1. */
  get #grown(): number { return this.#begun ? clamp((performance.now() - this.#begun) / GROWS_MS, 0, 1) : 1; }
  reach(t0: number, t1: number): { readonly lo: number; readonly hi: number; readonly free: number } | null {
    const s = this.#now, { chart } = this.page, on = (time: number): number => (time - this.#start) / DAY - 0.5, all = s?.at ? reachOf(s.clear, on(t0), on(t1), MOST_UP) : null; if (!all) return null;
    // Only what stands under the legend needs room for it: the lines go apart to the right of that.
    const under = reachOf(s!.clear, on(t0), on(Math.min(t1, chart.view.tOf(chart.legendRight + 6, chart.plotW))), MOST_UP); return { lo: s!.price * all.lo, hi: s!.price * (under?.hi ?? 1), free: s!.price * all.hi };
  }
  /**
   * Where the pointer is: on another time's pin or dot, that one is told of; on a day after the start the times are read on that day, and near a line that
   * one is told of. A line of the chart's own under it has a card of its own.
   */
  heed(q: Pointer | null): void {
    this.#tagged = false; if (this.#picking) { this.#heedPick(q); return; } const s = this.#now, { chart } = this.page, spot = s?.at && q ? this.#spotAt(q.x, q.y, q.touch) : -1, level = spot < 0 && !!s?.at && !!q && this.#onLevel(s, q), on = level ? s!.at!.day : spot; this.#day = this.#lit = -1;
    if (q && (!q.touch || on !== this.#pin)) this.#tapped = false; if (!this.#tapped) { this.#pin = on; this.#low = q?.region === 'strip'; if (level) this.#x = q!.x; } this.#finger = this.#tapped || !!q?.touch;
    if (s?.at && this.#pin >= 0) { this.#lit = s.picked.findIndex(p => p.day === this.#pin); if (chart.held) chart.held.lit = this.#pin; this.say(); return; }
    if (chart.held) chart.held.lit = -1; if (!s?.at || !s.paths.length) { this.#card?.hide(); return; }
    // On a name at a line's end that line is told of, whole.
    if (q && !q.touch && q.region === 'plot' && this.#tags.some(o => q.x >= o.x0 && q.x <= o.x1 && q.y >= o.y0 && q.y <= o.y1)) {
      const path = s.picked[this.#lit = this.#pathAt(s, q.x, q.y, false)], tag = path && this.#tags.find(o => o.of === path.day), box = chart.over.getBoundingClientRect(); this.say();
      if (path && tag) { this.#tagged = true; if (chart.held) chart.held.lit = path.day; (this.#card ??= new HoverCard()).show([{ text: this.#otherSays(s, path.day), bold: true, wrap: true }, ...this.#went(s, path, path.grew.length - 1, true), this.#liftSays(path.day, false)], box.left + tag.x1, box.top + q.y); return; }
    }
    if (q && q.x < chart.plotW && (q.region === 'plot' || q.region === 'strip')) {
      const day = Math.floor((chart.view.tOf(q.x, chart.plotW) - this.#start) / DAY); if (day >= 0 && day <= s.days) this.#day = day;
      if (this.#day >= 0 && q.region === 'plot' && !chart.lineAt(q)) this.#lit = this.#near(s, q, this.#day);
    }
    // That day's figures stand left of the pointer and the card right of it; at the plot's left edge both go to the right, and where the card has no room there they change sides.
    this.say(); const path = s.picked[this.#lit], room = endsWide(this.#named(s)), close = !!q && q.x < room; this.#side = close ? 1 : -1; if (!path) { this.#card?.hide(); return; } if (chart.held) chart.held.lit = path.day;
    const box = chart.over.getBoundingClientRect(), x = box.left + q!.x + (close ? room : 0), card = this.#card ??= new HoverCard(); card.show([...this.#cardSays(s, path), this.#liftSays(path.day, q!.touch)], x, box.top + q!.y); if (card.right < x) { if (close) card.hide(); else this.#side = 1; }
  }
  #heedPick(q: Pointer | null): void {
    const s = this.#now, { chart } = this.page, was = this.#aimed; this.#aimed = s?.at && q && q.x < chart.plotW && (q.region === 'plot' || q.region === 'strip') ? this.#dayUnder(q.x, q.y, q.touch) : -1; this.#pin = -1; if (was !== this.#aimed) chart.invalidateOver(); if (this.#aimed < 0) { this.#card?.hide(); return; }
    const box = chart.over.getBoundingClientRect(); (this.#card ??= new HoverCard()).show([{ text: this.#date(this.#aimed), bold: true }, { text: this.#pickSays(s!, this.#aimed, q!.touch) }], box.left + q!.x, box.top + q!.y);
  }
  /** A level with nothing before it tells of the day it was crossed wherever it is pointed at: that is where it was pressed. */
  #onLevel(s: Shown, { x, y, region, touch }: Pointer): boolean { const { chart } = this.page; return !s.paths.length && !!chart.held && region === 'strip' && x < chart.plotW && Math.abs(y - chart.heldY) < (touch ? NEAR_TOUCH : NEAR); }
  #near(s: Shown, { x, y, touch }: Pick<Pointer, 'x' | 'y' | 'touch'>, on: number): number {
    const { chart } = this.page, v = chart.view, pw = chart.plotW, ph = chart.plotH, at = (k: number, g: number): { x: number; y: number } => ({ x: v.xOf(this.#start + (k + 0.5) * DAY, pw), y: v.yOf(s.price * g, ph) }); let best = -1, off = touch ? NEAR_TOUCH : NEAR; const wide = Math.max(1, Math.ceil(off * (v.t1 - v.t0) / DAY / pw));
    // One that is only a trace gives way to a line beside it.
    const first = s.picked.length - s.paths.length; s.paths.forEach(({ day, grew }, i) => { const back = s.leads.has(day) || this.#marks.has(day) ? 0 : off / 3; for (let k = Math.max(1, on - wide); k <= Math.min(grew.length - 1, on + wide); k++) { const d = distToSegment({ x, y }, { a: at(k - 1, grew[k - 1]!), b: at(k, grew[k]!) }) + back; if (d < off) { off = d; best = first + i; } } }); return best;
  }
  /** One earlier time on the day pointed at. */
  #cardSays(s: Shown, path: Path): InfoLine[] {
    const on = Math.min(this.#day, path.grew.length - 1); return [{ label: `${dayWords(this.page.days.from + path.day * DAY)} · ${t('day {n}', { n: on })}`, text: grewText(path.grew[on]!), color: path.grew[on]! >= 1 ? 'buy' : 'sell', bold: true, ink: s.color }, ...this.#went(s, path, on)];
  }
  /**
   * The pin pointed at, under it, off the days that are lit, or the dot in the strip: what day it was, how that time went to the end of its line, and what a
   * press does. This time's own says that the lines start there, or that there was no time before it.
   */
  #tell(s: Shown, w: number): void {
    const { chart } = this.page, day = this.#pin, touch = this.#finger, own = day === s.at!.day, bare = !s.paths.length && own, pin = this.#spots.find(q => q.day === day), spot = this.#low ? bare ? { x: this.#x, y: chart.heldY } : chart.heldAt.find(q => q.day === day) : pin && { x: pin.x, y: Math.max(pin.y, pin.foot) }; if (!spot || spot.x < 0 || spot.x > w) { this.#card?.hide(); return; }
    const path = s.picked[this.#lit], off = !path && this.#others(s).some(q => q.day === day && q.off), says = bare ? '' : own ? touch ? t('Tap again to hide what followed') : t('Press to hide what followed') : touch ? t('Tap again to start here or to change it') : off ? t('Press to start here or to put it back') : day < s.at!.day ? t('Press to start here or to leave it out') : t('Press to start the lines here'), box = chart.over.getBoundingClientRect(), note = (text: string): InfoLine => ({ text, color: 'muted', wrap: true });
    (this.#card ??= new HoverCard()).show([{ text: own ? this.#startSays(s, '\u00a0') : this.#otherSays(s, day), bold: true, wrap: true }, ...(path ? this.#went(s, path, path.grew.length - 1, true) : bare ? this.#first(s).map(text => ({ text, wrap: true })) : [note(own ? t('The lines start on this day, at its price.') : off ? t('Left out by hand') : t('No line: it came later'))]), ...(says ? [{ text: says, rule: true }] : [])], box.left + spot.x, box.top + spot.y, !this.#low);
  }
  /**
   * An earlier time by a day of its line (`whole`: its last, and how far it had gone by then; else that stands over it): from which price to which it runs on the chart, and what the
   * price really was; on a day this time is still to come to, where the way from the day this one stands on now would lead from today's price; its lowest and highest; and when it was back on the other side.
   */
  #went(s: Shown, path: Path, on: number, whole = false): InfoLine[] {
    const { days: { c }, settings: { state } } = this.page, age = s.live ? this.#old : 0, at = (g: number): string => macroPrice(s.price * g), row = (label: string, g: number, said: string, bold = false): InfoLine => ({ label, text: said, color: g >= 1 ? 'buy' : 'sell', bold }), placed = (label: string, g: number): InfoLine => row(label, g, `${at(g)} · ${grewText(g)}`), way = (label: string, a: string, b: string): InfoLine => ({ label, text: `${a} → ${b}` }), went = (a: number, b: number): number => c[path.day + b]! / c[path.day + a]!;
    const { calm } = state.followed, both = age > 0 && on > age && !calm && !whole, low = s.at!.to === 'below', level = s.near?.said ?? s.level, back = level === null ? low ? t('Back above this line') : t('Back below this line') : low ? t('Back above {level}', { level }) : t('Back below {level}', { level }), ends = [path.low && placed(t('Lowest close, day {n}', { n: path.low }), path.grew[path.low]!), path.high && placed(t('Highest close, day {n}', { n: path.high }), path.grew[path.high]!), path.over > 0 && { label: back, text: t('day {n}', { n: path.over }) }].filter(q => !!q) as InfoLine[];
    // One of several of its period: which, from when to when they lie, and how far apart they had come by that day.
    const kin = s.periods.find(q => q.includes(path.day))!, months = [kin[0]!, kin.at(-1)!].map(d => monthWords(this.page.days.from + d * DAY)), stood = s.picked.filter(q => kin.includes(q.day) && q.grew.length > on).map(q => q.grew[on]!);
    const place: InfoLine[] = kin.length < 2 ? [] : [{ text: t('Start {k} of {n} in the period {span}', { k: kin.indexOf(path.day) + 1, n: kin.length, span: [...new Set(months)].join(' – ') }), color: 'muted', wrap: true }], [least, most] = [Math.min(...stood), Math.max(...stood)].map(grewText), apart: InfoLine[] = least === most ? [] : [{ label: t('The {n} starts', { n: stood.length }), text: t('{from} to {to}', { from: least!, to: most! }), color: 'muted' }];
    return [...place, ...(whole ? [row(tn(on, 'After {n} day', 'After {n} days'), path.grew[on]!, grewText(path.grew[on]!), true)] : []), ...apart, ...(on > 0 ? [way(t('On the chart'), at(1), at(path.grew[on]!)), way(t('Price then'), macroPrice(c[path.day]!), macroPrice(c[path.day + on]!))] : []), ...(calm ? [{ label: t('as it was'), text: grewText(went(0, on)), color: 'muted' as const }] : []), ...(both ? [way(t('Same from today (day {n})', { n: age }), macroPrice(c[s.at!.day + age]!), macroPrice(c[s.at!.day + age]! * went(age, on)))] : []), ...ends.map((q, i) => i ? q : { ...q, rule: true })];
  }
  behind(ctx: CanvasRenderingContext2D, r: GuestRoom): void {
    const s = this.#now, grown = this.#grown, old = this.#old; if (!s?.at || !s.paths.length || this.#picking) return; if (s.at.day < this.page.days.n - 1) paintLevel(ctx, this.#lay(r)); const older = s.picked.slice(0, -s.paths.length).filter(q => this.#marks.has(q.day)); paintPaths(ctx, this.#lay(r), [...older, ...s.paths], s.color, grown < 1 ? s.days * (1 - (1 - grown) ** 2.2) : Infinity, old < s.days ? old : 0, this.#marks.size ? this.#marks : null, s.leads); if (grown < 1) this.page.chart.invalidate();
  }
  over(ctx: CanvasRenderingContext2D, r: GuestRoom): void {
    const s = this.#now, { chart, days } = this.page, stands = (q: Shown, day: number): number => q.level === null ? q.line(day) : days.c[day]!; this.#spots = this.#tags = []; if (this.#hint?.at) { const q = this.#hint; paintHint(ctx, r, { day: q.at!.day, price: q.price }, s ? [] : q.picked.map(({ day }) => ({ day, price: stands(q, day) })), q.color); }
    if (!s?.at) return; const { at: own0, picked, names } = s, first = picked.length - s.paths.length, lit = picked[this.#lit], marks = this.#marks, out = (q: Path): 1 | 0 | -1 => !marks.size ? 0 : marks.has(q.day) ? 1 : -1, up = chart.bodyInk(true), down = chart.bodyInk(false);
    // The line that is lit, where its days were: on the price itself.
    if (lit) { const a = lit.day, base = days.c[a]!; paintLitPath(ctx, { r, from: days.from + a * DAY, price: base }, this.page.settings.state.followed.calm ? { ...lit, grew: days.c.slice(a, a + lit.grew.length).map(v => v / base) } : lit, s.color); }
    const pins = this.#others(s).map(({ day, off }): Pin => { const k = picked.findIndex(q => q.day === day); return { day, price: stands(s, day), name: k >= 0 && ((k >= first && s.leads.has(day)) || out(picked[k]!) === 1 || k === this.#lit) ? names[k]! : null, off, back: marks.size > 0 && !marks.has(day) }; }), spots = paintPins(ctx, r, pins, own0.to === 'below', s.color, this.#pin >= 0 ? this.#pin : lit?.day ?? -1);
    // This time's ring tells what it is too, where it does not lie on a line, which has a card of its own.
    const ring = { x: r.view.xOf(days.from + (own0.day + 0.5) * DAY, r.w), y: r.view.yOf(s.price, r.h) }; this.#spots = s.level === null && s.own?.kind === 'cross' ? spots : [...spots, { day: own0.day, ...ring, foot: ring.y, box: null }];
    const l = this.#lay(r), day = this.#day, old = this.#old, tall = this.#tall, under = (x: number): number => x < chart.legendRight ? chart.legendBottom : 0, start = (): void => { paintStart(ctx, l, s.color); paintStartName(ctx, l, this.#began(s), own0.to === 'below', under); };
    if (this.#picking) { start(); if (this.#aimed >= 0) paintHint(ctx, r, { day: this.#aimed, price: days.c[this.#aimed]! }, [], s.color); return; }
    if (this.#pin >= 0) this.#tell(s, r.w); if (!s.paths.length) { start(); return; } if (lit) paintLitPath(ctx, l, lit, s.color); const dotted = marks.size ? picked.filter(q => marks.has(q.day)) : s.clear; if (day > 0) paintDots(ctx, l, dotted, day, s.color); else if (old > 0) paintToday(ctx, l, dotted, old, days.c[own0.day + old]! / s.price, s.color, r.p.text); start(); if (xOf(l, 0) > r.w) return;
    // Those with a line, and of the older ones the one that is lit and any brought out.
    const shown = picked.map((_, i) => i).filter(i => (i >= first && s.leads.has(picked[i]!.day)) || i === this.#lit || marks.has(picked[i]!.day)), rank = (q: Path): number => s.clear.indexOf(q), line = (i: number, on: number): Figure => ({ name: names[i]!, day: on, grew: picked[i]!.grew[on]!, of: picked[i]!.day, out: out(picked[i]!), lit: i === this.#lit, faint: rank(picked[i]!) < 0 ? 1 : strength(rank(picked[i]!), s.clear.length) }), own = (on: number): Figure => ({ name: t('this time'), day: on, grew: days.c[own0.day + on]! / s.price });
    // At the ends stands what each had come to there, or at the plot's edge where they run on past it, but not under a day's own figures or the card; this time among them once it has come as far, and until then in the row alone.
    const sights = Math.min(s.days, Math.floor((r.view.tOf(r.w, r.w) - this.#start) / DAY - 0.5)), room = this.#wide, hand: Omit<Hand, 'top'> = { color: s.color, up, down, tall, shown: clamp((this.#grown - 0.75) / 0.25, 0, 1) }, at = xOf(l, day), ends = Math.min(xOf(l, sights), r.w - room), beside = day > 0 && (this.#side > 0 && at + room > ends || !!lit && at + CARD > ends);
    if (sights > 0 && !beside) this.#tags = paintEnds(ctx, l, [...shown.map(i => line(i, Math.min(picked[i]!.grew.length - 1, sights))), ...(old >= s.days ? [own(sights)] : [])], { ...hand, shown: hand.shown * (day > 0 || lit ? 0.45 : 1), top: under(ends) });
    // The one pointed at has its figure in the card.
    if (day > 0) paintDay(ctx, l, [...shown.flatMap(i => i === this.#lit || out(picked[i]!) < 0 || picked[i]!.grew[day] === undefined ? [] : [line(i, day)]), ...(day <= old ? [own(day)] : [])], this.#side, { ...hand, tall: false, shown: 1, top: under(this.#side < 0 ? at - room : at) });
  }
  /** What began on the day the lines start on, beside the ring: which level it was and when, or where there is little room the day alone. */
  #began({ at, own, near, level: at0, mark }: Shown): string[] { const level = near ? null : at0, day = this.#date(at!.day), what = mark ?? (level === null || own?.kind !== 'cross' ? null : at!.to === 'below' ? t('Below {level}', { level }) : t('Above {level}', { level })); return what === null ? [day] : [`${what} · ${day}`, day]; }
  /** How many days of this time there are among theirs. */
  get #old(): number { const s = this.#now; return s?.at ? Math.min(s.days, this.page.days.n - 1 - s.at.day) : 0; }
  /** The day of the pin meant there, by its head, its name or its stem, whose foot is left to what lies under it; or of the dot in the strip; -1: none. This time's own ring there leaves room for a press on the days beside it. */
  #spotAt(x: number, y: number, touch: boolean): number {
    let best = -1, off = touch ? 20 : 9; const near = (day: number, d: number): void => { if (d < off) { off = d; best = day; } };
    for (const { day, box, foot, ...q } of this.#spots) near(day, box && x >= box.x0 && x <= box.x1 && y >= box.y0 && y <= box.y1 ? 0 : Math.min(Math.hypot(q.x - x, q.y - y), foot === q.y ? Infinity : 4 + distToSegment({ x, y }, { a: q, b: { x: q.x, y: foot - 9 * Math.sign(foot - q.y) } })));
    const own = this.#now?.at?.day; if (this.page.chart.held) for (const q of this.page.chart.heldAt) near(q.day, Math.hypot(q.x - x, q.y - y) + (q.day === own ? touch ? 10 : 3.5 : 0)); return best;
  }
  /** Whether the pointer is on a pin or a dot: nothing else is told of there. */
  owns(): boolean { return this.#pin >= 0 || this.#picking || this.#tagged; }
  /** A press on this time's ring puts it all away, one on another time's pin or dot offers what can be done with that; a finger's first tap tells of it, as holding it there does (`before`), and the next does that. One on a line or its name brings that out; a finger, like a hand with Ctrl (`more`), adds to those that are. While days are picked it takes the one there. */
  click(x: number, y: number, touch: boolean, before: { readonly x: number; readonly y: number } | null = null, more = false): boolean {
    const { chart } = this.page; if (this.#picking) { const day = x < chart.plotW ? this.#dayUnder(x, y, touch) : -1; if (day >= 0) this.#toggle(day); return true; } const day = this.#now?.at ? this.#spotAt(x, y, touch) : -1, again = this.#tapped && day === this.#pin || !!before && this.#spotAt(before.x, before.y, true) === day; this.#tapped = false; this.#pin = -1; if (day < 0) { const s = this.#now, i = s?.at && !this.#shown ? this.#pathAt(s, x, y, touch) : -1; if (i >= 0) this.#lift(s!.picked[i]!.day, touch || more); return i >= 0; }
    if (more && this.#now!.picked.some(q => q.day === day)) { this.#lift(day, true); return true; }
    if (touch && !again) { this.#pin = day; this.#low = y > chart.plotH; this.#tapped = true; chart.invalidateOver(); return true; }
    if (day === this.#now!.at!.day) { if (!this.#now!.paths.length) return false; this.letGo(); } else this.#pinMenu(day, x, y, touch); return true;
  }
  cursor(x: number, y: number): string { const s = this.#now; if (this.#picking) return x < this.page.chart.plotW ? 'pointer' : ''; const day = s?.at ? this.#spotAt(x, y, false) : -1; return day >= 0 ? s!.paths.length || day !== s!.at!.day ? 'pointer' : '' : s?.at && !this.#shown && this.#pathAt(s, x, y, false) >= 0 ? 'pointer' : ''; }
}
