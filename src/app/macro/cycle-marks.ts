import { HoverCard } from '../hovercard.ts';
import { t, tn } from '../i18n.ts';
import type { InfoLine } from '../infobox.ts';
import { wrapText } from '../text-fit.ts';
import { MOST_DAYS } from './ahead-fan.ts';
import { words, type Box } from './ahead-paint.ts';
import { DAY } from './candles.ts';
import { MARKS_END, type Pointer, type StripRoom } from './chart.ts';
import { cycleTimes, type CycleTime } from './cycle-times.ts';
import { dayWords, macroPrice } from './dates.ts';
import type { MacroPage } from './page.ts';
import { hundred } from './together.ts';
import { heatInks, type HeatInks } from './together-map.ts';

/**
 * The earlier tops and lows on the line of all signals, as rings with their years; and each whose day is still to come once more, as long after the last low, or the
 * highest price so far, as it came after the one before it, at the height the reading had then (cycle-times.ts). A soft band runs from the first of these to the last,
 * a line leads to it from the low they are counted from, and under it stands how long the earlier ones took. Point at a ring, and its time is drawn twice, there and
 * here, with a line across at its height. The extension goes to it then, and stays there after a press (ahead-view.ts).
 */
const BOLD = '600 10px ui-sans-serif, system-ui, sans-serif', PLAIN = '10px ui-sans-serif, system-ui, sans-serif';
/** A ring, on a computer and on a phone, and how much larger the one pointed at; and how far the band reaches beyond its first and last ring (px). */
const R = 4.2, SMALL = 3.4, LIT = 1.4, WING = MARKS_END - 5;
/** As far to the right as a ring that was pressed may stay while the chart takes in the day it points to: a share of the plot. */
const STAYS = 0.45;
/** How near a mouse has to come to a ring, a finger to one of the days to come, and a finger to one on the line (px). */
const REACH = 9, FINGER = 22, ON_LINE = 14;
/** The words under a band: the least room they need across, and how many lines they may take. */
const LEAST = 76, LINES = 5;
const line = (ctx: CanvasRenderingContext2D, x0: number, y0: number, x1: number, y1: number): void => { ctx.beginPath(); ctx.moveTo(x0, y0); ctx.lineTo(x1, y1); ctx.stroke(); };

type Kind = CycleTime['kind'];
interface Spot { readonly x: number; readonly y: number }
export type Side = 'left' | 'right' | 'over' | 'under';
export interface Named extends Spot { readonly year: number; readonly sides: readonly Side[] }
/** A ring: whose, where, and what all signals read; `again`: the time counted once more, its day still to come; `open`: the low or top so far that these are counted from. */
export interface Dot extends Named { readonly m: CycleTime; readonly v: number; readonly again: boolean; readonly open: boolean }
/** The part of the strip they stand in: its scale's top and foot. */
interface Lane { readonly top: number; readonly foot: number }
/** From the first to the last of the days counted once more, as long as the last is still to come; and where the count begins. */
interface Band { readonly kind: Kind; readonly x0: number; readonly x1: number; readonly from: number }
/** The rings beyond the plot's right end, in a word there: a press goes to them. */
interface Tag extends Box { readonly text: string; readonly dots: readonly Dot[] }
interface Word extends Box { readonly text: string }
/** One of the years written, as something to point at: rings that lie on each other are told apart by theirs. */
interface Name extends Box { readonly dot: Dot }
interface Lay { readonly r: StripRoom; readonly lane: Lane; readonly size: number; readonly dots: readonly Dot[]; readonly words: readonly Word[]; readonly names: readonly Name[]; readonly open: Word | null; readonly bands: readonly Band[]; readonly tags: readonly Tag[]; spot(day: number): Spot | null }

const yearOf = (from: number, day: number): number => new Date(from + day * DAY).getUTCFullYear();
/** Years as one word: 2029, or 2029–30. */
const yearsOf = (a: number, b: number): string => a === b ? String(a) : `${a}–${String(b % 100).padStart(2, '0')}`;

const meet = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h, around = (d: Spot, size: number): Box => ({ x: d.x - size - 1, y: d.y - size - 1, w: 2 * size + 2, h: 2 * size + 2 });
/** The rings' years: rings that lie on each other share a word, each stands on the first side where it covers nothing `taken`, no ring and no other word, and one without such a side is left out. */
export function placeYears<T extends Named>(dots: readonly T[], taken: readonly Box[], wide: (text: string) => number, room: Box, size = R): (Word & { readonly of: readonly T[] })[] {
  const groups: T[][] = []; for (const d of dots) { const g = groups.find(q => q.some(e => Math.hypot(e.x - d.x, e.y - d.y) < 2 * size)); if (g) g.push(d); else groups.push([d]); }
  const all = [...dots.map(d => around(d, size)), ...taken], out: (Word & { readonly of: readonly T[] })[] = [];
  for (const g of groups) {
    const text = [...new Set(g.map(q => q.year))].sort((a, b) => a - b).join(' · '), w = wide(text), xs = g.map(q => q.x), ys = g.map(q => q.y), x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys);
    for (const side of g[0]!.sides) {
      const b: Box = { x: side === 'left' ? x0 - size - 4 - w : side === 'right' ? x1 + size + 4 : (x0 + x1 - w) / 2, y: side === 'over' ? y0 - size - 13 : side === 'under' ? y1 + size + 2 : (y0 + y1) / 2 - 5.5, w, h: 11 };
      if (b.x < room.x || b.x + b.w > room.x + room.w || b.y < room.y || b.y + b.h > room.y + room.h || all.some(q => meet(q, b))) continue; all.push(b); out.push({ ...b, text, of: g }); break;
    }
  }
  return out;
}

export class CycleMarks {
  #marks: { readonly of: unknown; readonly marks: readonly CycleTime[] } | null = null; #lay: Lay | null = null; #lit: Dot | null = null; #tagged: Tag | null = null; #kept = ''; #tapped = false; #card: HoverCard | null = null;
  constructor(private page: MacroPage) {}

  /** All of them, as they were known on the last day shown. */
  get marks(): readonly CycleTime[] {
    const { days, maps, settings } = this.page; if (!maps || !settings.state.times) return []; if (this.#marks?.of !== days) this.#marks = { of: days, marks: cycleTimes(days) }; return this.#marks.marks;
  }
  /** How many days after today the last of them lies; 0 where none is to come. */
  get far(): number { const last = this.page.days.n - 1; return Math.max(0, ...this.marks.map(m => m.on - last)); }
  /** The low (or top) so far that days still to come are counted from: another price beyond it would move it, and them, on. */
  #open(kind: Kind): CycleTime | null {
    const { marks } = this, m = marks.find(q => q.kind === kind && q.on > this.page.days.n - 1); if (!m || marks.some(q => q.was === m.from)) return null;
    const since = Math.max(...marks.filter(q => q.kind === kind).map(q => q.was)); return { kind: kind === 'top' ? 'low' : 'top', was: m.from, since, from: NaN, on: NaN, days: m.from - since };
  }

  /** What the bells take of the strip's right end (px). */
  get #held(): number { return this.page.chart.bells?.room ?? 0; }
  /** Where each stands in a strip; `floor`: where its rows begin under the line. The bells hang at its right end: what would lie under them counts as out of sight. */
  lay(ctx: CanvasRenderingContext2D, r: StripRoom, y: (v: number) => number, read: ArrayLike<number>, floor = Infinity): Lay {
    const { days, view, plotW: pw } = r, end = pw - this.#held, last = days.n - 1, lane = { top: y(1), foot: y(0) }, size = r.narrow ? SMALL : R, x = (d: number): number => view.xOf(days.from + (d + 0.5) * DAY, pw), spot = (d: number): Spot | null => { const v = read[d]; return v !== undefined && Number.isFinite(v) ? { x: x(d), y: y(v) } : null; }, all: Dot[] = [];
    const put = (m: CycleTime, open: boolean): void => {
      const at = spot(m.was); if (!at) return; const of = { m, y: at.y, v: read[m.was]!, year: yearOf(days.from, m.was) }; all.push({ ...of, x: at.x, again: false, open, sides: m.kind === 'top' ? ['right', 'left', 'over', 'under'] : ['under', 'right', 'left', 'over'] });
      if (m.on > last) all.push({ ...of, x: x(m.on), again: true, open: false, sides: ['left', 'right', 'over', 'under'] });
    };
    for (const m of this.marks) put(m, false); for (const kind of ['top', 'low'] as const) { const m = this.#open(kind); if (m) put(m, true); }
    ctx.save(); ctx.font = BOLD; const wide = (text: string): number => ctx.measureText(text).width, seen = (d: Spot): boolean => d.x > -size && d.x <= end - size + 1, now = spot(last), beside = (d: Spot): boolean => now !== null && Math.hypot(d.x - now.x, d.y - now.y) < 2 * size + 3, room = { x: 2, y: lane.top - 9, w: end - 4, h: lane.foot - lane.top + 16 };
    // The low so far has a ring of its own once it lies clear of today's reading; its word stands under the two of them.
    const first = all.find(d => d.open && seen(d)), dots = all.filter(d => seen(d) && !(d.open && beside(d))), rings = [...dots, ...now ? [now] : []].map(d => around(d, size)), next = Math.min(end, ...this.marks.filter(m => m.on > last).map(m => x(m.on) - WING)), open = first ? this.#openWord(first, now && beside(first) ? now : first, wide, size, end, floor, next) : null, kinds = ['top', 'low'] as const;
    const bands = kinds.flatMap((kind): Band[] => { const of = this.marks.filter(m => m.kind === kind); if (!of.some(m => m.on > last)) return []; const xs = of.map(m => x(m.on)), x0 = Math.min(...xs) - WING, x1 = Math.max(...xs) + WING; return x0 < pw && x1 > 0 ? [{ kind, x0, x1, from: x(of[0]!.from) }] : []; });
    const tags: Tag[] = []; if (now && now.x >= 0 && now.x <= pw) for (const kind of kinds) {
      const out = all.filter(d => d.again && d.m.kind === kind && d.x > end - size); if (!out.length) continue; const on = out.map(d => yearOf(days.from, d.m.on)), text = yearsOf(Math.min(...on), Math.max(...on)), w = wide(text) + 30, ends = [lane.top + 1, lane.foot - 15], at = [...kind === 'top' ? ends : ends.reverse(), (lane.top + lane.foot) / 2 - 7.5].map(y => ({ x: end - w - 4, y, w, h: 15 }));
      tags.push({ ...at.find(b => ![...rings, ...tags].some(q => meet(q, b))) ?? at[0]!, text, dots: out });
    }
    const free = [...now ? [around(now, size)] : [], ...open ? [open] : [], ...tags]; let years = placeYears([...dots.filter(d => !d.open && !d.again), ...dots.filter(d => d.again)], free, wide, room, size); const own: Word[] = [];
    // Where the days to come lie too close for all their years, the band says when they are instead.
    for (const b of bands) {
      const of = dots.filter(d => d.again && d.m.kind === b.kind); if (!of.length || of.every(d => years.some(w => w.of.includes(d)))) continue; const on = of.map(d => yearOf(days.from, d.m.on)), text = yearsOf(Math.min(...on), Math.max(...on)), w = wide(text), ys = of.map(d => d.y), top = b.kind === 'top';
      const box: Word = { text, x: Math.max(2, Math.min(end - w - 2, (b.x0 + b.x1 - w) / 2)), y: top ? Math.max(...ys) + size + 3 : Math.min(...ys) - size - 14, w, h: 11 }; years = years.filter(q => !q.of.some(d => of.includes(d))); if (![...rings, ...years, ...tags].some(q => meet(q, box))) own.push(box);
    }
    const names = years.flatMap(({ x, y, h, of }) => { let before = ''; return [...new Set(of.map(d => d.year))].sort((a, b) => a - b).map((year): Name => { const at = x + wide(before), w = wide(String(year)); before += `${year} · `; return { x: at, y, w, h, dot: of.find(d => d.year === year)! }; }); });
    ctx.restore(); return { r, lane, size, dots, names, words: [...years, ...own, ...open ? [open] : []], open, bands, tags, spot };
  }
  /** "low so far", under the ring it is about, or beside it where the rows leave no room there; "top so far" stands over it. It begins at the ring as long as it ends before `next`, the first day to come: the days that are over lie left of it. */
  #openWord({ m }: Dot, at: Spot, wide: (text: string) => number, size: number, pw: number, floor: number, next: number): Word {
    const low = m.kind === 'low', text = low ? t('low so far') : t('top so far'), w = wide(text), y = low ? at.y + size + 2 : at.y - size - 13, gap = size + 3; if (y + 11 < floor) return { text, x: Math.max(2, Math.min(pw - w - 2, at.x - (at.x - size + w + 6 < next ? size : w / 2))), y, w, h: 11 };
    return { text, x: at.x + gap + w <= pw - 2 ? at.x + gap : at.x - gap - w, y: floor - 12, w, h: 11 };
  }

  // ---- drawn with the strip --------------------------------------------------------------------------------------------------------

  /** The bands, behind the line: strongest at the height of their rings, and gone at the other end. */
  paintBand(ctx: CanvasRenderingContext2D, { r, lane, bands }: Lay): void {
    const inks = heatInks(r.p), y0 = lane.top - 7, y1 = lane.foot + 5; for (const { kind, x0, x1 } of bands) {
      const ink = kind === 'top' ? inks.high : inks.low, fade = ctx.createLinearGradient(0, kind === 'top' ? y0 : y1, 0, kind === 'top' ? y1 : y0); fade.addColorStop(0, ink); fade.addColorStop(1, `${ink}00`);
      ctx.save(); ctx.fillStyle = ctx.strokeStyle = fade; ctx.globalAlpha = r.p.dark ? 0.24 : 0.17; ctx.fillRect(x0, y0, x1 - x0, y1 - y0); ctx.globalAlpha = 0.75; ctx.lineWidth = 1; ctx.setLineDash([2, 3]); for (const x of [x0, x1]) line(ctx, Math.round(x) + 0.5, y0, Math.round(x) + 0.5, y1); ctx.restore();
    }
  }
  /** The rings and their years, over the line. */
  paintRings(ctx: CanvasRenderingContext2D, lay: Lay): void {
    const { r, dots, tags, size } = lay, inks = heatInks(r.p); ctx.save(); for (const d of dots) this.#ring(ctx, r, inks, d, d.m.kind, size); this.#paintWords(ctx, lay); for (const q of tags) this.#paintTag(ctx, r, inks, q, false); ctx.restore();
  }
  #paintWords(ctx: CanvasRenderingContext2D, { r: { p }, words: all }: Lay): void { ctx.font = BOLD; ctx.textBaseline = 'middle'; ctx.textAlign = 'left'; for (const w of all) words(ctx, w.text, w.x, w.y + 5.5, p.text, p.panel); }
  #ring(ctx: CanvasRenderingContext2D, { p }: StripRoom, inks: HeatInks, at: Spot, kind: Kind, size: number): void { ctx.fillStyle = p.panel; ctx.strokeStyle = kind === 'top' ? inks.high : inks.low; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(at.x, at.y, size, 0, 2 * Math.PI); ctx.fill(); ctx.stroke(); }
  #paintTag(ctx: CanvasRenderingContext2D, r: StripRoom, inks: HeatInks, q: Tag, lit: boolean): void {
    const { p } = r, ink = q.dots[0]!.m.kind === 'top' ? inks.high : inks.low, mid = q.y + q.h / 2; ctx.globalAlpha = 0.92; ctx.fillStyle = lit ? p.text : p.panel; ctx.beginPath(); ctx.roundRect(q.x, q.y, q.w, q.h, 3); ctx.fill(); ctx.globalAlpha = 1;
    ctx.strokeStyle = ink; ctx.lineWidth = 1.8; ctx.beginPath(); ctx.arc(q.x + 8, mid, 3.2, 0, 2 * Math.PI); ctx.stroke(); ctx.font = BOLD; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = lit ? p.bg : p.text; ctx.fillText(q.text, q.x + 15, mid + 0.5);
    const x = q.x + q.w - 9; ctx.strokeStyle = lit ? p.bg : p.muted; ctx.lineWidth = 1.4; ctx.beginPath(); ctx.moveTo(x, mid - 3); ctx.lineTo(x + 3, mid); ctx.lineTo(x, mid + 3); ctx.stroke();
  }

  // ---- pointed at ------------------------------------------------------------------------------------------------------------------

  /** The ring meant by a point: the one whose year it is on, else the nearest within reach, and in a band beyond the reach of the extension the one nearest in time, however high it stands. */
  at(x: number, y: number, touch: boolean): Dot | null {
    const l = this.#lay; if (!l || y < l.lane.top - 12 || y > l.lane.foot + 7) return null; let best: Dot | null = null, off = Infinity;
    const more = touch ? 3 : 1; for (const q of l.names) { const far = Math.abs(x - q.x - q.w / 2) + Math.abs(y - q.y - q.h / 2); if (x >= q.x - more && x <= q.x + q.w + more && y >= q.y - more && y <= q.y + q.h + more && far < off) { off = far; best = q.dot; } } if (best) return best;
    for (const d of l.dots) { const far = Math.hypot(d.x - x, d.y - y); if (far <= (touch ? d.again ? FINGER : ON_LINE : REACH) && far < off) { off = far; best = d; } }
    const { days, view, plotW } = l.r; if (best || x < view.xOf(days.from + (days.n + MOST_DAYS) * DAY, plotW)) return best;
    for (const b of l.bands) if (x >= b.x0 && x <= b.x1) for (const d of l.dots) { if (!d.again || d.m.kind !== b.kind) continue; const far = Math.abs(d.x - x) + Math.abs(d.y - y) / 1000; if (far < off) { off = far; best = d; } } return best;
  }
  #tagAt(x: number, y: number, touch: boolean): Tag | null { const more = touch ? 9 : 2; return this.#lay?.tags.find(q => x >= q.x - more && x <= q.x + q.w + more && y >= q.y - more && y <= q.y + q.h + more) ?? null; }
  /** Whether a point is on something of theirs. */
  has(x: number, y: number, touch: boolean): boolean { return this.at(x, y, touch) !== null || this.#tagAt(x, y, touch) !== null; }
  /** Whether one stands on the line in view: the strip's head then says what they are. */
  get inView(): boolean { return this.#lay?.dots.some(d => !d.again) ?? false; }
  /** The ring under the mouse. */
  get lit(): Dot | null { return this.#lit; }
  /** Where the first band after a place begins; the plot's end where there is none. */
  edge(x: number): number { const l = this.#lay; return l ? Math.min(l.r.plotW, ...l.bands.map(b => b.x0).filter(q => q > x)) : Infinity; }

  /** Told where the pointer is; the ring it is on. */
  point(lay: Lay | null, q: Pointer | null): Dot | null { this.#lay = lay; const own = q && !q.touch && q.region === 'strip' ? q : null; this.#lit = own ? this.at(own.x, own.y, false) : null; this.#tagged = own && !this.#lit ? this.#tagAt(own.x, own.y, false) : null; return this.#lit; }
  /** What it is on, or what is kept, drawn over the strip: the ring's time twice, once where it was and once from the last low (or top), and its card. With nothing pointed at, where the bands are counted from, and in the empty part of the strip under them, if there is one, how long the earlier ones took. */
  over(ctx: CanvasRenderingContext2D, empty: Box | null = null): void {
    const lay = this.#lay; if (!lay) { this.#card?.hide(); return; }
    const shown = this.#lit ?? (this.#kept ? lay.dots.find(d => keyOf(d) === this.#kept) ?? lay.dots.find(d => markOf(d.m) === markIn(this.#kept)) ?? null : null), tag = this.#tagged; ctx.save(); if (tag) this.#paintTag(ctx, lay.r, heatInks(lay.r.p), tag, true); if (shown) { this.#paintTime(ctx, lay, shown.m); this.#paintLit(ctx, lay, shown.m); } else for (const b of lay.bands) this.#paintCount(ctx, lay, b, empty); ctx.restore();
    // What is kept has its time drawn; its card is there while it is pointed at, and after a tap until something else is touched.
    const said = shown ? this.#lit || this.#tapped ? this.#says(lay, shown) : null : tag ? this.#tagSays(lay, tag) : null, at = shown ?? tag; if (!said || !at) { this.#card?.hide(); return; }
    const box = this.page.chart.over.getBoundingClientRect(); (this.#card ??= new HoverCard()).show(said, box.left + at.x, box.top + at.y, (shown ?? tag!.dots[0]!).m.kind === 'low');
  }
  /** The ring under the mouse once more, over the line that was laid across the strip at its height. */
  relit(ctx: CanvasRenderingContext2D): void { if (!this.#lit || !this.#lay) return; const { r } = this.#lay; ctx.save(); ctx.beginPath(); ctx.rect(0, r.top + 1, r.plotW, r.h - 1); ctx.clip(); this.#paintLit(ctx, this.#lay, this.#lit.m); ctx.restore(); }
  /** Where the line of a count lies: at the foot, where the lows are; that of the lows to come begins at a top. */
  #level({ lane }: Lay, kind: Kind): number { return Math.round(kind === 'top' ? lane.foot - 2 : lane.top + 2) + 0.5; }
  /** From the low (or top) to the band counted from it, and what the band stands for. */
  #paintCount(ctx: CanvasRenderingContext2D, lay: Lay, { kind, x0, x1, from }: Band, empty: Box | null): void {
    const { r, open } = lay, { p, plotW: pw } = r, inks = heatInks(p), y = this.#level(lay, kind), a = open && open.x < from + lay.size + 6 && open.x + open.w > from ? open.x + open.w + 5 : from + lay.size + 2; ctx.strokeStyle = kind === 'top' ? inks.high : inks.low; ctx.lineWidth = 1; ctx.globalAlpha = 0.75;
    if (x0 - a > 5 && !lay.words.some(w => w !== open && meet(w, { x: a, y: y - 2, w: x0 - a, h: 4 }))) { line(ctx, Math.max(0, a), y, x0, y); line(ctx, a, y - 3, a, y + 3); line(ctx, x0, y - 3, x0, y + 3); } ctx.globalAlpha = 1; if (!empty) return;
    const mid = (Math.max(x0, 0) + Math.min(x1, pw)) / 2, half = Math.min(mid - empty.x, 70), wide = half + Math.min(half, empty.x + empty.w - mid); if (wide < LEAST) return; ctx.font = PLAIN; const all = wrapText(q => ctx.measureText(q).width, this.#took(kind), wide, LINES), most = Math.max(...all.map(q => ctx.measureText(q).width)); if (all.length * 13 > empty.h || most > wide + 1) return;
    const at = Math.min(mid, empty.x + empty.w - most / 2); ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; all.forEach((q, i) => { words(ctx, q, at, empty.y + 7 + i * 13, p.muted, p.panel); });
  }
  #took(kind: Kind): string { const n = this.marks.filter(m => m.kind === kind).map(m => m.days), said = { from: counted(Math.min(...n)), to: counted(Math.max(...n)) }; return kind === 'top' ? t('Earlier price tops came {from} to {to} days after their low', said) : t('Earlier price lows came {from} to {to} days after their top', said); }
  /** The two equal times of a mark, each from ring to ring; the low (or top) so far has only its own. */
  #paintTime(ctx: CanvasRenderingContext2D, lay: Lay, m: CycleTime): void {
    const { r, spot, size } = lay, { p, days, view, plotW: pw } = r, inks = heatInks(p), ink = m.kind === 'top' ? inks.high : inks.low, x = (d: number): number => view.xOf(days.from + (d + 0.5) * DAY, pw), y = this.#level(lay, 'top'), text = daysWords(m.days), top = spot(m.was)?.y ?? y; ctx.font = BOLD; ctx.textBaseline = 'middle'; ctx.textAlign = 'center'; const wide = ctx.measureText(text).width;
    for (const [a, b] of [[m.since, m.was], [m.from, m.on]] as const) {
      if (!Number.isFinite(b)) continue; const x0 = x(a), x1 = x(b), from = spot(a), l = Math.max(x0, 0), e = Math.min(x1, pw); ctx.strokeStyle = ink; ctx.lineWidth = 1.7; line(ctx, x0, y, x1, y); for (const q of [x0, x1]) line(ctx, q, y - 4, q, y + 4);
      ctx.lineWidth = 1; ctx.globalAlpha = 0.6; ctx.setLineDash([2, 3]); line(ctx, x1, y, x1, top); if (from) line(ctx, x0, y, x0, from.y); ctx.setLineDash([]); ctx.globalAlpha = 1; if (from) this.#ring(ctx, r, inks, from, m.kind === 'top' ? 'low' : 'top', size);
      // Where it begins or ends out of sight, an arrow says so, and on what day where there is room.
      for (const [d, at, on] of [[a, 4, x0 < 0], [b, pw - 4, x1 > pw]] as const) {
        if (!on) continue; const s = at < pw / 2 ? 4 : -4, day = dayWords(days.from + d * DAY); ctx.strokeStyle = ink; ctx.lineWidth = 1.7; ctx.beginPath(); ctx.moveTo(at + s, y - 4); ctx.lineTo(at, y); ctx.lineTo(at + s, y + 4); ctx.stroke();
        ctx.font = PLAIN; const long = ctx.measureText(day).width; if (e - l > wide + 2 * long + 30) words(ctx, day, at + Math.sign(s) * long / 2, y - 9, p.muted, p.panel); ctx.font = BOLD;
      }
      if (e - l > wide + 8 && !lay.words.some(w => meet(w, { x: (l + e - wide) / 2, y: y - 13, w: wide, h: 10 }))) words(ctx, text, (l + e) / 2, y - 8, p.text, p.panel);
    }
  }
  /** Every word again over what was laid across them, and the two rings of a mark, larger. */
  #paintLit(ctx: CanvasRenderingContext2D, lay: Lay, m: CycleTime): void { const { r, spot, size } = lay, { days, view, plotW } = r, inks = heatInks(r.p), at = spot(m.was); this.#paintWords(ctx, lay); if (at) for (const d of [m.was, m.on]) if (Number.isFinite(d)) this.#ring(ctx, r, inks, { x: view.xOf(days.from + (d + 0.5) * DAY, plotW), y: at.y }, m.kind, size + LIT);
    // Its year is underlined: of two that lie on each other, this one.
    ctx.strokeStyle = m.kind === 'top' ? inks.high : inks.low; ctx.lineWidth = 1.5; for (const q of lay.names) if (q.dot.m === m) line(ctx, q.x, q.y + q.h + 0.5, q.x + q.w, q.y + q.h + 0.5); }

  #says({ r: { days }, dots }: Lay, { m, v, again, open, x }: Dot): InfoLine[] {
    const date = (d: number): string => dayWords(days.from + d * DAY), top = m.kind === 'top', n = hundred(v), after = (d: number): string => top ? tn(m.days, '{n} day after the low of {day}', '{n} days after the low of {day}', { n: counted(m.days), day: date(d) }) : tn(m.days, '{n} day after the top of {day}', '{n} days after the top of {day}', { n: counted(m.days), day: date(d) });
    const as = (q: CycleTime, i: number): InfoLine => ({ label: t('As in {year}', { year: String(yearOf(days.from, q.was)) }), text: date(q.on), rule: i === 0 });
    // Rings that lie on each other cannot be told apart by hand: the others say their days too.
    if (again) return [{ text: t('If it took as long as in {year}: {day}', { year: String(yearOf(days.from, m.was)), day: date(m.on) }), bold: true, wrap: true }, { text: after(m.from), wrap: true }, { label: top ? t('Price top: {day}', { day: date(m.was) }) : t('Price low: {day}', { day: date(m.was) }), text: macroPrice((top ? days.h : days.l)[m.was]!), rule: true }, { label: t('All signals'), text: n }, ...this.#short(m, v), ...dots.filter(d => d.again && d.m !== m && d.m.kind === m.kind && Math.abs(d.x - x) <= REACH).map((d, i) => as(d.m, i))];
    const said: InfoLine[] = [{ text: open ? top ? t('Price top so far: {day}', { day: date(m.was) }) : t('Price low so far: {day}', { day: date(m.was) }) : top ? t('Price top: {day}', { day: date(m.was) }) : t('Price low: {day}', { day: date(m.was) }), bold: true, wrap: true }, { text: after(m.since), wrap: true }, { label: t('Price'), text: macroPrice((top ? days.h : days.l)[m.was]!), rule: true }, { label: t('All signals'), text: n }]; if (!open) return [...said, { label: t('Counted from {day}', { day: date(m.from) }), text: date(m.on) }];
    const of = this.marks.filter(q => q.from === m.was); return [...said, { text: this.#took(top ? 'low' : 'top'), wrap: true, rule: true }, ...of.map(q => as(q, 1))];
  }
  /** Why the extension stops short of a ring, where it does. */
  #short(m: CycleTime, v: number): InfoLine[] {
    const most = this.page.ahead?.fallsShort(m, v) ?? null; return most === null ? [] : [{ text: m.kind === 'top' ? t('At a steady pace, All signals would not read much above {n} by then, however high the price.', { n: hundred(most) }) : t('At a steady pace, All signals would not read much below {n} by then, however low the price.', { n: hundred(most) }), wrap: true }];
  }
  /** What the word at the plot's end stands for. */
  #tagSays({ r: { days } }: Lay, { dots }: Tag): InfoLine[] {
    const { kind } = dots[0]!.m, of = this.marks.filter(m => m.kind === kind), on = of.map(m => m.on), date = (d: number): string => dayWords(days.from + d * DAY);
    return [{ text: this.#took(kind), bold: true, wrap: true }, { label: t('Counted from {day}', { day: date(of[0]!.from) }), text: `${date(Math.min(...on))} – ${date(Math.max(...on))}`, wrap: true }, { text: t('Press to go there'), color: 'muted' }];
  }

  // ---- hands -----------------------------------------------------------------------------------------------------------------------

  /** A press on a ring keeps its time, and another lets go of it; one on the word at the plot's end goes there. Anywhere else it lets go of the one kept. */
  press(x: number, y: number, touch: boolean): boolean {
    const d = this.at(x, y, touch), tag = d ? null : this.#tagAt(x, y, touch), was = this.#kept; if (d) { this.keep(keyOf(d) === was ? null : d, touch); return true; }
    if (was) this.keep(null); if (tag) this.#go(tag.dots.map(d => d.m)); return tag !== null;
  }
  /** Keep the time of a ring, or of none. */
  keep(d: Dot | null, touch = false): void { this.#kept = d ? keyOf(d) : ''; this.#tapped = d !== null && touch; if (!this.#tapped) this.#card?.hide(); this.page.chart.invalidateOver(); }
  /** How to keep again what is kept now. */
  keeps(): () => void { const kept = this.#kept, tapped = this.#tapped; return () => { this.#kept = kept; this.#tapped = tapped; this.page.chart.invalidateOver(); }; }
  /** The mark whose time is kept, however it was asked for (`markOf`); '' where none is. */
  get kept(): string { return this.#kept ? markIn(this.#kept) : ''; }
  /** A finger touched something else: the card of what it tapped goes. */
  untap(): void { if (!this.#tapped) return; this.#tapped = false; this.#card?.hide(); this.page.chart.invalidateOver(); }
  /**
   * To the day a ring of the past points to, where that is out of sight: the chart takes in more time until it is there. The ring that was pressed stays where
   * it is, under the hand, so that one more press lets go; one far to the right makes room.
   */
  show(m: CycleTime): void {
    const { chart, days } = this.page, { view: v, plotW: w } = chart, x = v.xOf(days.from + (m.on + 0.5) * DAY, w); if (x >= R && x <= w - this.#held - R) return;
    const ring = days.from + (m.was + 0.5) * DAY, end = days.from + (m.on + 1) * DAY, at = Math.max(0, Math.min(STAYS, v.xOf(ring, w) / w)), span = Math.max(v.t1 - v.t0, (end - ring) / (1 - (MARKS_END + this.#held + R) / w - at)); chart.go(ring - at * span, ring + (1 - at) * span);
  }
  /** To the days of these, with the time they are counted over. */
  #go(of: readonly CycleTime[]): void {
    const { chart, days } = this.page, v = chart.view, last = Math.max(...of.map(m => m.on)) + 1, first = Math.min(...of.map(m => m.from)), span = Math.max(v.t1 - v.t0, (last - first) * 1.3 * DAY), end = days.from + last * DAY + span * (MARKS_END + this.#held + R) / chart.plotW; chart.go(end - span, end);
  }
  /** Escape. */
  letGo(): boolean { if (!this.#kept) return false; this.keep(null); return true; }
  quiet(): void { this.#tapped = false; this.#lit = this.#tagged = null; this.#card?.hide(); }
}
/** A top or a low by its own day; and a ring of it, on that day or on the one to come. */
export const markOf = ({ kind, was }: CycleTime): string => `${kind}${was}`;
const keyOf = ({ m, again }: Dot): string => `${markOf(m)}${again ? '+' : ''}`, markIn = (key: string): string => key.replace('+', '');
const counted = (n: number): string => n.toLocaleString('en-US');
export const daysWords = (n: number): string => tn(n, '{n} day', '{n} days', { n: counted(n) });
