import { HoverCard } from '../hovercard.ts';
import { t } from '../i18n.ts';
import { REACH, RUNS_ON, SignalsAhead, moveOf } from './ahead.ts';
import { FARTHEST, Fan, MOST_DAYS, NEAR_DAYS, SWIFT, type Way } from './ahead-fan.ts';
import { passSays, passesOf, type Pass } from './ahead-marks.ts';
import { paintDoors, paintRing, paintWay, type Doors, type Ring, type WayStep } from './ahead-paint.ts';
import { DAY } from './candles.ts';
import { indicator } from './catalog.ts';
import type { ChartGuest, GuestRoom, Pointer } from './chart.ts';
import { COMPASS, type CompassView } from './compass-view.ts';
import { changeText, dayWords, macroPrice } from './dates.ts';
import { daysWords, markOf, type Dot } from './cycle-marks.ts';
import type { CycleTime } from './cycle-times.ts';
import type { FollowedView } from './followed-view.ts';
import type { HorizonView } from './horizon-view.ts';
import { HIGH, LOW } from './meter.ts';
import type { MacroPage } from './page.ts';
import { TOGETHER, hundred, juryOf } from './together.ts';
import { heatInks, inkOf } from './together-map.ts';
import type { AllStrip } from './together-strip.ts';

/**
 * The room right of today: a price supposed on a day to come, and what everything drawn would say of it. One place is meant, and all of them show it:
 * the way there runs over the price, the Compass's line runs on to its reading of that day, and every row of the heat map runs on in its colours.
 * It can be pointed at from any of them. In the plot a height is a price; in the Compass's strip and in the line of all signals it is a reading, and the
 * price is the one that would read it on that day; on a signal's row it is the nearest price at which that signal would be among its lowest or highest,
 * between which and beyond which the chart is shaded for every day to come; and on a ring in time (cycle-marks.ts) it is that day, with the price by which all
 * signals would read what they did then. A press keeps the place, one more on it lets go, as Escape does, and its ring is pulled; the rows and the rings in time
 * go on showing theirs while they are pointed at; and of the way to it each mark can be pointed at or tapped, where another range begins (ahead-marks.ts). A finger, which cannot point, leads the place about in a strip for as long as it is down; in the plot it moves
 * the chart, and pulls the ring. None of it says where the price goes: only what would be read if it went there, evenly from today, or for one signal's
 * row at the end of a time it stood still (`moveOf`).
 */
/** Room after today while something drawn can speak of it, in days; how long the pointer rests there before it does; and the pieces a way is drawn in. */
const ROOM_DAYS = 500, DWELL_MS = 150, PIECES = 72;
/** The days a door is worked out for stand this many pixels apart at most; and how long that may take each time the chart is drawn over. */
const APART = 8, SLICE_MS = 7;
/** How near a mouse and a finger have to come to a place that is kept to let go of it; and how far a mouse then moves before it asks again (px). */
const ON_IT = 9, ON_IT_TOUCH = 16, MOVED = 6;
/** How near a hand over the price has to come to a day that an earlier top or low points to, to stand on it (px). */
const ON_DAY = 5;
/** About as wide as the words beside a place come out (px). */
const WORDS_W = 230;
/** The fan is made anew once today's price is further from where it was made than this (a growth). */
const DRIFT = 0.01;
/** The days in which a price gets to a ring's reading are counted anew once they are this many more or fewer. */
const SAME_RUN = 3;

/** A price supposed on a day to come: the start of that day, the price, and by what it was meant: the Compass, all signals, or one of them. */
export interface Place { readonly at: number; readonly price: number; readonly by: string; /** Asked for by a reading, in a strip: the price may lie beyond the scale, which then widens to hold it. */ readonly far?: boolean; /** Asked for by a ring in time: the top or low it belongs to (`markOf`). */ readonly ring?: string; /** The days the price takes to get there, at the end of a time it stands still; without it, it goes evenly from today. */ readonly over?: number }
/** A price as a hand means it: three figures. */
const round = (p: number): number => Number(p.toPrecision(3));

export class AheadView implements ChartGuest {
  ahead = 0; least = 0; spare = 0; far = 0; #column = 0;
  #aim: Place | null = null; #kept: Place | null = null; #rested = 0; #wait = 0; #ring: Ring | null = null; #grip: { x: number; y: number; holds: number | null } | null = null; #led = false;
  /** Where a finger that leads in the strip went down on a ring in time, and whether that ring was asked for. */
  #rests: { readonly x: number; readonly y: number; told: boolean } | null = null;
  /** Where the place kept was just let go of: a mouse that still rests there asks for nothing, or it would seem that nothing had happened. */
  #left: { readonly x: number; readonly y: number } | null = null;
  /** The mouse is on the place kept, in a strip: which, and where in it that place stands. A press lets go of it. */
  #offers: { readonly id: string; readonly x: number; readonly y: number } | null = null;
  #fan: { readonly of: string; readonly start: number; readonly signals: SignalsAhead; readonly fan: Fan | null } | null = null; #filling = 0; readonly #doors = new Map<string, Map<number, Doors>>(); #finer = 0; #pressed = '';
  readonly #listeners = new Set<() => void>(); #told = '';
  /** The marks across the way drawn, the one a pointer is on (-1: none), whether a finger tapped it, and what tells of it. */
  /** Whether what followed earlier times was up when the page last drew: it begins with the room ahead free. */
  #others = false;
  #passes: readonly Pass[] = []; #lit = -1; #tapped = false; #card: HoverCard | null = null;
  constructor(private page: MacroPage, private compass: CompassView, private map: AllStrip, private horizon: HorizonView | null = null, private followed: FollowedView | null = null) {}
  get edge(): number { return this.compass.edge; }
  get start(): number | null { return this.followed?.start ?? null; }
  get note(): string { return this.followed?.note ?? ''; }
  /** On a ring of the days to come the pointer stands on its day, and over the price close to one. */
  get rest(): number | null { const on = this.map.times.lit, a = this.#aim, { chart } = this.page; return on?.again ? on.x : a && !on && chart.pointer?.region === 'plot' && this.#pointedTo(a.at) ? chart.view.xOf(a.at + DAY / 2, chart.plotW) : null; }
  /** While a hand leads the place about: the last day it can be led to. */
  get last(): number | null { return (this.#grip || this.#led) && !this.#rests ? this.#led && this.#kept?.by === COMPASS ? this.compass.reaches : this.#reaches : null; }
  /** Where a strip offers to let go of the place kept, while the mouse is on it there; not where the chart has moved on under a mouse that rests. */
  offers(id: string): { readonly x: number; readonly y: number } | null { const was = this.#offers, on = was?.id === id ? this.#keptUnder(was.x, was.y, ON_IT) : null; return on?.id === id ? on : null; }
  /** Told when another place is supposed, or none. */
  tell(f: () => void): void { this.#listeners.add(f); }

  // ---- what can be told ------------------------------------------------------------------------------------------------------------

  /** The signals of the days to come, while the heat map is drawn and the chart ends today, in dollars; null too where a family's figures are missing. */
  get fan(): Fan | null {
    const { page } = this; if (page.asOf !== null || page.chart.flat !== 0 || !page.mapped) return null; const g = page.grounds(), start = g.days.c[g.days.n - 1]!, held = this.#fan;
    if (held?.of === g.of && Math.abs(Math.log(start / held.start)) < DRIFT) return held.fan;
    window.clearTimeout(this.#filling); this.#filling = 0; this.#doors.clear(); const signals = new SignalsAhead(g), fan = signals.whole ? new Fan(signals) : null; this.#fan = { of: g.of, start, signals, fan }; return fan;
  }
  /** The ways nobody has asked for yet, one between two frames, once a pointer is on the chart: any of them may be next. */
  #fill(): void {
    if (this.#filling) return; const { fan } = this; if (fan && this.map.times.far > NEAR_DAYS) fan.wide(); if (!fan?.left) return; const step = (): void => { this.#filling = this.#fan?.fan?.more() ? window.setTimeout(step, 24) : 0; }; this.#filling = window.setTimeout(step, 24);
  }
  /** The last day a price can be supposed on, by whatever tells furthest; null where none can. */
  get #reaches(): number | null {
    const { days, asOf } = this.page; if (!days.n || asOf !== null) return null; const c = this.compass.reaches, f = this.fan ? days.from + (days.n - 1 + MOST_DAYS) * DAY : null; return c === null ? f : f === null ? c : Math.max(c, f);
  }
  #daysTo(at: number): number { const { days } = this.page; return Math.round((at - days.from) / DAY) - (days.n - 1); }

  // ---- what is supposed ------------------------------------------------------------------------------------------------------------

  get kept(): Place | null { return this.#kept; }
  /** The place all that is drawn runs on to: the one pointed at, or the one kept. */
  get to(): Place | null { return this.#aim ?? this.#kept; }
  /** The place whose readings are shown: a kept one steps back while a day of the past is pointed at. */
  get supposed(): Place | null { return this.#aim ?? (this.page.day >= this.page.days.n - 1 ? this.#kept : null); }
  /** Whether a hand is on the place just now: it is pointed at, its ring is pulled, or a finger leads it about in a strip. */
  get handed(): boolean { return this.#aim !== null || this.#grip !== null || this.#led; }
  /** One of the two for the Compass, whose readings to come are known of an even way alone, and not as far: beyond its last day, where that way is on it. */
  even(to: Place | null): Place | null {
    if (!to || (to.over && this.#daysTo(to.at) > to.over)) return null; const most = this.compass.reaches; if (most === null || to.at <= most) return to;
    const { days } = this.page, start = days.c[days.n - 1]!; return { ...to, at: most, price: start * (to.price / start) ** (this.#daysTo(most) / this.#daysTo(to.at)) };
  }
  #wayTo(fan: Fan, { at, price, over }: Place): Way { const n = this.#daysTo(at); return over ? fan.late(n, price, over) : fan.to(n, price); }
  /** The way the heat map's rows run on by: to that place, or where there is none as if the price stood still. */
  get rows(): { readonly way: Way; readonly to: Place | null } | null { const { fan, to } = this; return !fan || (to && this.#daysTo(to.at) < 1) ? null : { way: to ? this.#wayTo(fan, to) : fan.to(ROOM_DAYS, fan.start), to }; }
  /** What all signals would say at the place supposed: the reading and the families' votes. */
  get all(): { readonly read: number; readonly votes: readonly number[] } | null { const s = this.supposed, r = s ? this.rows : null; return r ? { read: r.way.read(r.way.days), votes: juryOf(this.page.coin).families.map((_, k) => r.way.vote(k, r.way.days)) } : null; }

  /** The page draws again: the chart keeps its room after today while something drawn can speak of it, or soon will. */
  refresh(): void {
    const { page } = this, now = page.asOf === null; if (!now || !(this.compass.on || page.mapped)) { this.#aim = null; this.#keep(null); this.map.times.letGo(); } this.#keepUp(); const to = now && (this.compass.on || page.maps) ? ROOM_DAYS : 0, far = this.horizon?.least ?? 0, own = this.followed?.least ?? 0, least = Math.max(far, own), spare = own && own >= far ? this.followed!.spare : least ? page.chart.endRoom : 0, marks = now ? this.map.times.far : 0, column = page.chart.bells?.column ?? 0; const others = this.followed?.on ?? false; if (others && !this.#others) this.#keep(null); this.#others = others; if (to === this.ahead && least === this.least && spare === this.spare && marks === this.far && column === this.#column) return;
    // Where the chart stood at one of its spans it stands at it still, with the other room; at once where it is only the words at its end that came or went, and while the course has the chart: the stretch it gives back at its end is not to be carried off again.
    const was = page.days.n ? page.spanNow() : null, same = to === this.ahead && least === this.least && marks > 0 === this.far > 0; this.ahead = to; this.least = least; this.spare = spare; this.far = marks; this.#column = column; if (was) page.span(was, same || page.course.running ? 0 : undefined);
  }
  /** Keep a place, or none. The time of a ring in time is drawn as long as the place it asked for is kept. */
  #keep(to: Place | null, on: Dot | null = null, touch = false): void { if (on || (this.#kept?.ring && this.#kept.ring !== to?.ring)) this.map.times.keep(on, touch); this.#kept = to; }
  /** A ring in time moves on with the low it is counted from, and the price that would give its reading with today's: the place kept there goes along. */
  #keepUp(): void {
    const k = this.#kept, m = k?.ring ? this.map.times.marks.find(q => markOf(q) === k.ring) : null, v = m ? this.page.votes?.read[m.was] : undefined, to = m && v !== undefined ? this.#ringAt(m, v) : null; if (k && to && (to.at !== k.at || Math.abs(Math.log(to.price / k.price)) > DRIFT || Math.abs((to.over ?? 0) - (k.over ?? 0)) > SAME_RUN)) this.#kept = to;
  }
  quiet(): void { this.#aim = null; this.#offers = this.#left = null; this.#rested = 0; window.clearTimeout(this.#wait); this.#dim(); this.#card?.hide(); this.followed?.quiet(); this.#say(); }
  owns(): boolean { return this.followed?.owns() ?? false; }
  /** Escape: the price supposed goes, with the time of the ring it was asked by; or the time of another ring, or what followed the earlier times. */
  letGo(): boolean { const { times } = this.map; if (times.kept !== (this.#kept?.ring ?? '') && times.letGo()) return true; if (!this.#kept) return this.followed?.escape() ?? false; this.#drop(); return true; }
  /** With another coin on the chart: nothing supposed of the one before is said of it. */
  leave(): void { this.map.times.letGo(); this.#aim = this.#grip = null; this.#led = false; this.#drop(); }
  #drop(): void { this.#keep(null); this.#offers = null; this.#dim(); this.#say(); this.page.chart.invalidateOver(); }

  heed(q: Pointer | null, moving = false): void {
    this.#follow(q); const on = moving ? null : q, mark = on?.region === 'plot' && !this.#grip ? this.#markAt(on.x, on.y, on.touch) : -1; if (on && mark !== this.#lit) this.#tapped = false; if (!this.#tapped) this.#lit = mark; this.horizon?.heed(q, this.to); this.followed?.heed(on);
  }
  #follow(q: Pointer | null): void {
    if (q) this.#fill(); if (this.#left && (!q || Math.hypot(q.x - this.#left.x, q.y - this.#left.y) > MOVED)) this.#left = null;
    // With a place kept, only a signal's row and a ring in time still show their own, for as long as they are pointed at; the one pressed on shows what was kept until another is.
    const meant = q && !q.touch && !this.#grip && !this.#left ? this.#meant(q) : null, row = meant && RUNS_ON.has(meant.by) ? meant.by : ''; if (row !== this.#pressed) this.#pressed = ''; this.#offers = q && !q.touch && !this.#grip ? this.#keptUnder(q.x, q.y, ON_IT) : null;
    const to = this.#kept && (this.#offers || this.#pressed || !(row || (meant?.ring && meant.ring !== this.#kept.ring))) ? null : meant; if (!to) { this.#aim = null; this.#rested = 0; window.clearTimeout(this.#wait); this.#say(); return; }
    if (!this.#rested) { this.#rested = performance.now(); this.#wait = window.setTimeout(() => this.page.chart.invalidateOver(), DWELL_MS + 12); }
    this.#aim = performance.now() - this.#rested >= DWELL_MS ? to : null; this.#say();
  }
  #say(): void { const s = this.supposed, key = s ? `${s.at}|${s.price}` : ''; if (key === this.#told) return; this.#told = key; for (const f of this.#listeners) f(); }
  /** The day under a point right of today, as far as anything can be told; null on the days there are. */
  #dayAt(x: number): number | null { const { chart, days } = this.page, most = x < chart.plotW ? this.#reaches : null, at = days.from + Math.floor((chart.view.tOf(x, chart.plotW) - days.from) / DAY) * DAY; return most !== null && at >= days.from + days.n * DAY ? Math.min(at, most) : null; }
  /** The nearest price that anything can be told of: the ways end at so many times today's, and so many parts of it. */
  #within(price: number): number { const start = this.fan?.start; return start === undefined ? price : start * Math.exp(Math.max(-REACH, Math.min(REACH, Math.log(price / start)))); }
  /** A price within the reach of the chart. */
  #near(price: number): number { const start = this.fan?.start ?? price; return Math.max(start / FARTHEST, Math.min(start * FARTHEST, price)); }
  /** The price by which all signals would read that much so many days on, and in how many of the last of them it goes there where it does not go evenly (`Fan.wayFor`). */
  #reading(fan: Fan, n: number, level: number): Pick<Place, 'price' | 'over'> { const { price, over } = fan.wayFor(n, level); return over ? { price: round(price), over } : { price: round(price) }; }
  /** What all signals would read at most, or at least, at the day a top or low leads to, where that is not what they read then: a day so near that the price can only go there evenly. */
  fallsShort({ on }: CycleTime, level: number): number | null { const { fan } = this, n = on - (this.page.days.n - 1); if (!fan || n < 1 || n > SWIFT) return null; const [least, most] = fan.ends(n); return level > most + 0.01 ? most : level < least - 0.01 ? least : null; }
  /** The top or low that points to a day, if one does. */
  #pointedTo(at: number): CycleTime | null { const { days } = this.page, d = Math.round((at - days.from) / DAY); return this.map.times.marks.find(m => m.on === d && d >= days.n) ?? null; }
  /** The day such a one points to, close to a point over the price; else the day given. */
  #onDay(x: number, at: number): number {
    const { chart, days } = this.page, most = this.#reaches ?? 0; let best = at, off = ON_DAY; for (const m of this.map.times.marks) { const day = days.from + m.on * DAY, far = Math.abs(chart.view.xOf(day + DAY / 2, chart.plotW) - x); if (m.on >= days.n && day <= most && far <= off) { off = far; best = day; } } return best;
  }
  /** The place a top or low leads to: the day as long after the last low (or top) as it came after its own, at the reading it had. Null where that day is over, or beyond the reach. */
  #ringAt(m: CycleTime, level: number): Place | null { const { days } = this.page, n = m.on - (days.n - 1), { fan } = this; return fan && n >= 1 && n <= MOST_DAYS ? { at: days.from + m.on * DAY, ...this.#reading(fan, n, level), by: TOGETHER, far: true, ring: markOf(m) } : null; }
  /** The price a point of that room means. */
  #meant({ x, y, region }: Pick<Pointer, 'x' | 'y' | 'region'>): Place | null {
    // A ring in time means its own day; one of the past, and the word for those out of sight, nothing yet.
    if (region === 'strip' && this.map.times.has(x, y, false)) { const d = this.map.times.at(x, y, false); return d?.again ? this.#ringAt(d.m, d.v) : null; }
    const { chart } = this.page, on = this.#dayAt(x), v = chart.view, ph = chart.plotH; if (on === null) return null; const at = region === 'plot' ? this.#onDay(x, on) : on; const put = (price: number, by: string): Place => ({ at, price: round(this.#within(Math.max(v.pOf(ph - 4, ph), Math.min(v.pOf(4, ph), price)))), by }), far = (price: number, by: string): Place => ({ at, price: round(price), by, far: true });
    if (region === 'plot') return this.followed?.on ? null : put(v.pOf(y, ph), at <= (this.compass.reaches ?? -Infinity) ? COMPASS : TOGETHER);
    const id = region === 'strip' ? chart.stripAt(y)?.id : undefined, r = id ? chart.roomOf(id) : null; if (!r) return null;
    if (id === COMPASS) { const day = Math.min(at, this.compass.reaches ?? at), p = this.compass.priceFor(r, x, y, day); return p === null ? null : { ...far(p, COMPASS), at: day }; }
    const fan = id === TOGETHER ? this.fan : null, asks = fan ? this.map.asks(y) : null; if (!fan || !asks) return null; const n = this.#daysTo(at), { start } = fan;
    if (asks.id === TOGETHER) return { at, ...this.#reading(fan, n, asks.level!), by: TOGETHER, far: true };
    if (!RUNS_ON.has(asks.id)) return null; const { low, high } = this.#doorsOn(asks.id, n), off = (p: number | null): number => p === null ? Infinity : Math.abs(Math.log(p / start));
    return { ...far(this.#near(low === null && high === null ? start : off(low) <= off(high) ? low! : high!), asks.id), over: moveOf(asks.id) };
  }

  // ---- over the plot (ChartGuest) --------------------------------------------------------------------------------------------------

  reach(t0: number, t1: number): { readonly lo: number; readonly hi: number; readonly free?: number } | null { const a = this.horizon?.reach(t0, t1) ?? null, b = this.followed?.reach(t0, t1) ?? null; return a && b ? { lo: Math.min(a.lo, b.lo), hi: Math.max(a.hi, b.hi), free: b.free } : a ?? b; }
  /** The scale stands still while a ring is pulled over it. */
  holds(): number | null { const { to } = this; return this.#grip ? this.#grip.holds : to?.far ? to.price : null; }
  /** Whether the words beside a place, at its height, would reach under the chart's legend, which on a phone is nearly as wide as the plot. */
  #underLegend(to: Place): boolean { const { chart } = this.page, x = chart.view.xOf(to.at + DAY / 2, chart.plotW); return (x + 14 + WORDS_W < chart.plotW ? x : x - 14 - WORDS_W) < chart.legendRight; }
  get clear(): number { const { to } = this; return to?.far && this.#underLegend(to) ? this.page.chart.legendFoot + 8 : 0; }
  behind(ctx: CanvasRenderingContext2D, r: GuestRoom): void { this.compass.behind(ctx, r); this.horizon?.behind(ctx, r); this.followed?.behind(ctx, r); }
  over(ctx: CanvasRenderingContext2D, r: GuestRoom): void { this.horizon?.lit(ctx, r); this.followed?.over(ctx, r); this.compass.over(ctx, r); this.#ring = this.#paintTo(ctx, r); this.horizon?.over(ctx, r, this.#ring?.box ?? null); this.#tellMark(r); }
  /** The way to the place supposed, and what would be read there. */
  #paintTo(ctx: CanvasRenderingContext2D, r: GuestRoom): Ring | null {
    const to = this.compass.rowed ? null : this.to, most = this.#reaches; if (!to || most === null) return null; const compass = this.even(to) === to ? this.compass.ahead(to.at, to.price) : null, rows = this.rows; if (!compass && !rows) return null;
    // The colours are those of what was pointed at, where it is still drawn.
    const by = (to.by === COMPASS ? compass : rows) ? to.by : compass ? COMPASS : TOGETHER, day = dayWords(to.at), price = `${macroPrice(to.price)} (${changeText(to.price / this.page.days.c[this.page.days.n - 1]! - 1)})`, all = rows ? `${t('All signals')} ${hundred(rows.way.read(rows.way.days))}` : '', touch = !!this.page.chart.pointer?.touch || r.narrow, over = rows?.way.hold ? to.over! : 0; let under = false;
    let said: readonly [string, string] = [by === COMPASS ? [`${compass!.read} · ${compass!.zone}`, all].filter(Boolean).join(' · ') : [all, ...(compass ? [`${t('Compass')} ${compass.read}`] : [])].join(' · '), over ? t('{price} on {day}, moving only in the last {n} days', { price, day, n: over }) : to.at >= most ? rows ? t('{price} on {day} (up to four years ahead)', { price, day }) : t('{price} on {day} (up to two years ahead)', { price, day }) : t('{price} on {day}, at a steady pace', { price, day })];
    if (by !== COMPASS && by !== TOGETHER) {
      const at = this.#doorsOn(by, this.#daysTo(to.at)), led = at.low !== null && round(at.low) === to.price ? 'low' : at.high !== null && round(at.high) === to.price ? 'high' : null, inks = heatInks(r.p), words = { low: at.low === null ? '' : t('in its lowest 5 % below {price}', { price: macroPrice(round(at.low)) }), high: at.high === null ? '' : t('in its highest 5 % above {price}', { price: macroPrice(round(at.high)) }) };
      paintDoors(ctx, r, this.#doorsOf(by), inks, { doors: at, led, ...words }); under = led === 'low'; said = [led ? indicator(by)!.name() : `${indicator(by)!.name()} ${hundred(rows!.way.place(by, rows!.way.days))}`, led ? `${words[led]} · ${day}` : said[1]];
    }
    // Beside Horizon's fan the highest prices in sight lie just under the legend, whose row then says the most; and on a phone the legend reaches over the words themselves: there it is said under the place.
    const { chart } = this.page, foot = this.#underLegend(to) ? chart.legendFoot : this.horizon?.drawn ? chart.legendBottom : -Infinity; if (r.view.yOf(to.price, r.h) < foot + 44) under = true;
    if (this.#aim && this.#kept) paintRing(ctx, r, this.#kept.at, this.#kept.price); const { way, passes } = by === COMPASS ? compass! : this.#wayBy(by, to, rows!.way); this.#passes = passes; return paintWay(ctx, r, way, passes, this.#held ? this.#lit : -1, by === COMPASS || by === TOGETHER ? [...said, ...this.#asThen(to, rows?.way ?? null, r.narrow)] : said, this.#aim === null, touch, under);
  }
  /** Where the place is on a day that an earlier top or low points to: which, and what all signals read then if they would read something else now. */
  #asThen({ at }: Place, way: Way | null, narrow: boolean): string[] {
    const m = this.#pointedTo(at), v = m ? this.page.votes?.read[m.was] : undefined; if (!m) return []; const top = m.kind === 'top', said = { days: daysWords(m.days), year: String(new Date(this.page.days.from + m.was * DAY).getUTCFullYear()) };
    if (narrow || !way || v === undefined || Math.abs(way.read(way.days) - v) < 0.015) return [top ? t('{days} after the low, as in {year}', said) : t('{days} after the top, as in {year}', said)];
    return [top ? t('{days} after the low, as in {year} (All signals at {n} then)', { ...said, n: hundred(v) }) : t('{days} after the top, as in {year} (All signals at {n} then)', { ...said, n: hundred(v) })];
  }
  /** The way to a place in the colours of all signals or of one: how high the price would stand by it on each day, with a mark where that comes among its highest or lowest or leaves them. */
  #wayBy(by: string, to: Place, way: Way): { readonly way: readonly WayStep[]; readonly passes: readonly Pass[] } {
    const { days, palette } = this.page, start = days.c[days.n - 1]!, { hold } = way, from = days.from + (days.n - 0.5) * DAY, inks = heatInks(palette), ends = (by === TOGETHER ? this.page.allOn()?.ends : null) ?? { low: LOW, high: HIGH };
    const at = Array.from({ length: PIECES + 1 }, (_, k) => way.days * k / PIECES); if (hold) at.push(hold); at.sort((a, b) => a - b);
    const on = at.map(d => Math.max(1, Math.round(d))), read = (day: number): number => by === TOGETHER ? way.read(day) : way.place(by, day), name = by === TOGETHER ? t('All signals') : indicator(by)!.name();
    const passes = passesOf(on, day => { const v = read(day); return v <= ends.low ? 0 : v >= ends.high ? 2 : 1; }).map((q): Pass => {
      const price = way.closeOn(q.day), v = read(q.day), said = { price: macroPrice(round(price)), day: dayWords(days.from + (days.n - 1 + q.day) * DAY) };
      return { t: from + q.day * DAY, price, when: hold ? t('{price} on {day}, moving only in the last {n} days', { ...said, n: way.days - hold }) : t('{price} on {day}, at a steady pace', said), name, read: hundred(v), what: q.to === 2 ? t('in its highest 5 % of days') : q.to === 0 ? t('in its lowest 5 % of days') : q.from === 2 ? t('below its highest 5 % of days') : t('above its lowest 5 % of days'), ink: inkOf(v, inks) };
    });
    return { way: at.map((d, k) => ({ t: from + d * DAY, price: d <= hold ? start : start * (to.price / start) ** ((d - hold) / (way.days - hold)), ink: inkOf(read(on[k]!), inks) })), passes };
  }
  /** A signal's two doors so many days on: between two known days that stand close, else worked out in full, since a price among its lowest or highest is asked for exactly. */
  #doorsOn(id: string, n: number): Doors {
    const on = this.#known(id), held = on.get(n); if (held) return held; const { days } = this.page, fine = this.#fine(), a = on.get(n - n % fine || 1), b = on.get(Math.min(MOST_DAYS, n - n % fine + fine));
    if (a && b) { const at = days.from + (days.n - 1 + n) * DAY, w = (at - a.at) / (b.at - a.at), mid = (u: number | null, v: number | null): number | null => u !== null && v !== null ? u * (v / u) ** w : w < 0.5 ? u : v; return { at, low: mid(a.low, b.low), high: mid(a.high, b.high) }; }
    return this.#work(id, n);
  }
  #known(id: string): Map<number, Doors> { let on = this.#doors.get(id); if (!on) this.#doors.set(id, on = new Map()); return on; }
  #work(id: string, n: number): Doors {
    const { days } = this.page, { signals } = this.#fan!, over = moveOf(id), d = { at: days.from + (days.n - 1 + n) * DAY, low: signals.priceAt(id, n, LOW, over), high: signals.priceAt(id, n, HIGH, over) }; this.#known(id).set(n, d); return d;
  }
  /** How many days lie between two that a door is worked out for, by how wide the chart is stretched. */
  #fine(): number { const { chart } = this.page, v = chart.view; return 2 ** Math.max(1, Math.ceil(Math.log2(APART / (chart.plotW / ((v.t1 - v.t0) / DAY))))); }
  /** Both of them through the room in sight: a few days first, then those between, some each time it is drawn, until they stand close enough. */
  #doorsOf(id: string): Doors[] {
    const { chart, days } = this.page, most = Math.min(MOST_DAYS, Math.ceil((chart.view.t1 - days.from) / DAY) - days.n + 1), fine = this.#fine(), on = this.#known(id), end = performance.now() + SLICE_MS; let left = false;
    if (!on.has(1)) this.#work(id, 1); for (let step = Math.max(fine, 256); step >= fine && !left; step /= 2) for (let n = step; n < most + step && !left; n += step) { const d = Math.min(n, MOST_DAYS); if (on.has(d)) continue; if (performance.now() > end) left = true; else this.#work(id, d); }
    window.clearTimeout(this.#finer); if (left) this.#finer = window.setTimeout(() => chart.invalidateOver(), 8); return [...on].sort((a, b) => a[0] - b[0]).map(q => q[1]);
  }

  // ---- the marks across the way ----------------------------------------------------------------------------------------------------

  /** The mark within reach of a point on the way to the place kept, where its ring is not nearer; -1 where there is none. */
  #markAt(x: number, y: number, touch: boolean): number {
    const ring = this.#held ? this.#ring : null; if (!ring) return -1; let best = -1, off = touch ? 22 : 9; ring.marks.forEach((m, k) => { const d = Math.hypot(m.x - x, m.y - y); if (d < off) { off = d; best = k; } }); return best >= 0 && Math.hypot(ring.x - x, ring.y - y) < off ? -1 : best;
  }
  #dim(): void { this.#lit = -1; this.#tapped = false; }
  /** A finger touched something else than the chart: it is done with the mark it tapped. */
  untap(): void { if (this.#tapped) { this.#dim(); this.#card?.hide(); this.page.chart.invalidateOver(); } if (this.#kept?.ring) this.map.times.untap(); else this.map.times.letGo(); this.followed?.untap(); }
  /** The mark pointed at or tapped, while it is in sight. */
  get marked(): Pass | null { return this.#held && this.#lit >= 0 ? this.#passes[this.#lit] ?? null : null; }
  /** Its card, beside it on the side the way does not run to: it goes along while the chart is moved. */
  #tellMark(r: GuestRoom): void {
    const said = this.marked, m = said ? this.#ring?.marks[this.#lit] : undefined; if (!said || !m || m.x < 0 || m.x > r.w || m.y < 0 || m.y > r.h) { this.#card?.hide(); return; }
    const box = this.page.chart.over.getBoundingClientRect(); (this.#card ??= new HoverCard()).show(passSays(said), box.left + m.x, box.top + m.y, this.#ring!.y < m.y);
  }

  /** Whether the ring drawn is that of the place kept, to be taken hold of. */
  get #held(): boolean { return this.#kept !== null && this.#aim === null; }
  #onRing(x: number, y: number, touch: boolean): boolean { return this.#held && this.#ring !== null && Math.hypot(this.#ring.x - x, this.#ring.y - y) <= (touch ? 24 : 12); }
  /** Where the place kept stands in the strip under a point, if that point is on it: on its reading's ring, or in the row it was asked by at the end of the way there. */
  #keptUnder(x: number, y: number, near: number): { readonly id: string; readonly x: number; readonly y: number } | null {
    const { chart } = this.page, k = this.#kept, id = k && chart.regionAt(x, y) === 'strip' ? chart.stripAt(y)?.id : undefined, r = id ? chart.roomOf(id) : null; if (!k || !id || !r) return null; const ring = k.ring && id === TOGETHER ? this.map.times.at(x, y, false) : null; if (ring && markOf(ring.m) === k.ring && !ring.open) return { id, x: ring.x, y: ring.y }; const to = id === COMPASS ? this.even(k) : k; if (!to) return null; const at = chart.view.xOf(to.at + DAY / 2, chart.plotW); if (Math.abs(at - x) > near) return null;
    if (id === COMPASS) { const h = this.compass.high(r, this.compass.reads(to.at, to.price)); return h !== null && Math.hypot(at - x, h - y) <= near ? { id, x: at, y: h } : null; }
    const asks = id === TOGETHER ? this.map.asks(y) : null, { fan } = this; if (!asks || !fan) return null; if (asks.id !== TOGETHER) { const h = asks.id === k.by ? this.map.rowAt(k.by) : null; return h === null ? null : { id, x: at, y: h }; }
    const way = this.#wayTo(fan, k), h = this.map.high(r, way.read(way.days)); return h !== null && Math.hypot(at - x, h - y) <= near ? { id, x: at, y: h } : null;
  }
  #inLabel(x: number, y: number): 'off' | 'on' | null { const b = this.#held ? this.#ring?.box : null; return !b || x < b.x || x > b.x + b.w || y < b.y || y > b.y + b.h ? null : x > b.x + b.w - 22 && y < b.y + 22 ? 'off' : 'on'; }
  grab(x: number, y: number, touch: boolean): boolean {
    if (this.#onRing(x, y, touch)) { this.#grip = { x: this.#ring!.x - x, y: this.#ring!.y - y, holds: this.holds() }; return true; }
    this.#led = touch && this.page.chart.regionAt(x, y) === 'strip' && this.#meant({ x, y, region: 'strip' }) !== null; this.#rests = this.#led && this.map.times.has(x, y, true) ? { x, y, told: false } : null; return this.#led;
  }
  /** Led about; no nearer to the plot's right end than its ring stays in sight. */
  pull(x: number, y: number): void {
    // A finger resting on a ring in time asks for that ring; led on from there it sets a price, as anywhere right of today.
    const on = this.#rests; if (on) { if (Math.hypot(x - on.x, y - on.y) < 8) { if (!on.told) { on.told = true; if (!this.#toRing(on.x, on.y, true)) this.map.times.press(on.x, on.y, true); } return; } this.#rests = null; if (on.told) this.map.times.letGo(); }
    this.#dim(); const { chart, days } = this.page, end = chart.plotW - chart.leadRoom; if (this.#led) { const to = this.#meant({ x: Math.min(x, end), y, region: 'strip' }); if (to) { this.#keep(to); this.#aim = null; this.#say(); } return; }
    const g = this.#grip, k = this.#kept, most = this.#reaches; if (!g || !k || most === null) return; const v = chart.view, first = days.from + days.n * DAY, led = Math.min(x + g.x, end), at = this.#onDay(led, days.from + Math.floor((v.tOf(led, chart.plotW) - days.from) / DAY) * DAY);
    const { ring: _, ...free } = k; this.#keep({ ...free, at: Math.max(first, Math.min(at, most)), price: round(this.#within(v.pOf(Math.max(1, Math.min(chart.plotH - 1, y + g.y)), chart.plotH))) }); this.#say();
  }
  /** Keep the place a ring in time at a point leads to, one of the past as well as its day to come; or let go of it where it is kept. False where there is none. */
  #toRing(x: number, y: number, touch: boolean, held = true): boolean {
    const d = this.page.chart.regionAt(x, y) === 'strip' ? this.map.times.at(x, y, touch) : null, to = d && !d.open ? this.#ringAt(d.m, d.v) : null; if (!d || !to) return false;
    if (!held && this.#kept?.ring === to.ring) this.#release(x, y); else { this.#keep(to, d, touch); this.#aim = null; this.#pressed = ''; this.#say(); this.page.chart.invalidateOver(); if (!d.again) this.map.times.show(d.m); } return true;
  }
  /** Let go of the place kept by a press on it. */
  #release(x: number, y: number): void { this.#left = { x, y }; this.#aim = null; this.#rested = 0; this.#drop(); }
  drop(): void { this.#grip = null; this.#rests = null; this.#led = false; }
  keeps(): () => void {
    const kept = this.#kept, pressed = this.#pressed, aim = this.#aim, lit = this.#lit, tapped = this.#tapped, times = this.map.times.keeps();
    return () => { this.#kept = kept; this.#pressed = pressed; this.#aim = aim; this.#lit = lit; this.#tapped = tapped; times(); this.#say(); };
  }
  click(x: number, y: number, touch: boolean, before: { readonly x: number; readonly y: number } | null = null, more = false): boolean {
    // A tap on a mark shows its card, and another one puts it away; under a mouse it is there already. Neither moves the place.
    const { chart } = this.page, mark = this.#markAt(x, y, touch), same = this.#tapped && mark === this.#lit; this.#dim(); if (mark >= 0) { if (!same) { this.#lit = mark; this.#tapped = touch; } chart.invalidateOver(); return true; }
    const label = this.#inLabel(x, y); if (label) { if (label === 'off') this.#drop(); return true; } if (this.#toRing(x, y, touch, false)) return true;
    // One more press on the place itself lets go of it, over the price as in a strip.
    if (this.#onRing(x, y, touch) || this.#keptUnder(x, y, touch ? ON_IT_TOUCH : ON_IT)) { this.#release(x, y); return true; } if (this.map.times.press(x, y, touch) || this.compass.press(x, y, touch) || this.followed?.click(x, y, touch, before, more)) return true;
    // While what followed earlier times is up, the room ahead is theirs: a price supposed there can be read, and is not kept; a ring in time is a target all the same (`#toRing`).
    const to = this.followed?.on ? null : this.#meant({ x, y, region: chart.regionAt(x, y) }); if (!to) return false;
    this.#keep(to); this.#aim = null; this.#pressed = RUNS_ON.has(to.by) ? to.by : ''; this.#say(); chart.invalidateOver(); return true;
  }
  cursor(x: number, y: number): string { return this.#inLabel(x, y) === 'off' ? 'pointer' : this.#onRing(x, y, false) ? this.#grip ? 'grabbing' : 'grab' : this.#offers || this.map.times.has(x, y, false) ? 'pointer' : this.followed?.cursor(x, y) ?? ''; }
}
