import { t, tn } from '../i18n.ts';
import { toast } from '../toast.ts';
import { figuresOf } from './bell-figures.ts';
import { rangOn, rangSays } from './bell-words.ts';
import { ENDS, rangSince, readBells, type Bells, type End, type Rang, type Seen } from './bells.ts';
import { DAY, startOf } from './candles.ts';
import { isoDay } from './dates.ts';
import { MACRO_KEY } from './state.ts';

/**
 * The ringing of the Macro view's bells (bells.ts), on either view of the page and in this browser alone: a while after a day has ended, once its figures are
 * all there, every bell that is on is judged on it. One that rings is heard and told. Days that ended while no page was open are judged at the next visit, each
 * in its order, and told then without a sound. A page closed for a year still tells of every one: a bell remembers the last day it was judged on.
 *
 * Nothing is asked of anybody but the sources the view draws from, once a day, and by nobody without a bell. tests/macro-bell-watch.test.mts.
 */
/** What this browser keeps of it, beside the settings and never in a backup (backup.ts): on another computer nothing was looked at yet. */
export const BELLS_KEY = 'hlm-bells-seen-v1';
export interface Kept {
  /** When it last looked, and by bell the last day it was judged on. */
  readonly looked: number; readonly seen: Seen;
  /** Rings nobody has read yet, the oldest first. */
  readonly untold: readonly Rang[];
}
const MOST_UNTOLD = 60, DAY_WORD = /^\d{4}-\d{2}-\d{2}$/;
export function readKept(raw: string | null): Kept {
  let s: Record<string, unknown> = {}; try { const v = JSON.parse(raw ?? 'null') as unknown; if (v && typeof v === 'object') s = v as Record<string, unknown>; } catch { /* nothing kept */ }
  const seen: Partial<Record<End, string>> = {}, was = (s.seen && typeof s.seen === 'object' ? s.seen : {}) as Record<string, unknown>, isDay = (v: unknown): v is string => typeof v === 'string' && DAY_WORD.test(v), num = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
  for (const end of ENDS) if (isDay(was[end])) seen[end] = was[end];
  const untold = (Array.isArray(s.untold) ? s.untold as unknown[] : []).flatMap((q): Rang[] => { const r = q as Partial<Record<keyof Rang, unknown>> | null; return r && isDay(r.day) && (r.end === 'high' || r.end === 'low') && num(r.line) && num(r.read) ? [{ end: r.end, day: r.day, line: r.line, read: r.read }] : []; });
  return { looked: num(s.looked) ? s.looked : 0, seen, untold: untold.slice(-MOST_UNTOLD) };
}

/** How long after midnight UTC a day is judged at the earliest, for its last figures to come, and how much later at most, so that not every page asks in the same minute. */
export const SETTLES_MS = 12 * 60_000, SPREAD_MS = 12 * 60_000;
/** The last day there is to judge at a moment, `settle` ms after its end at the earliest (UTC, as 2026-12-24). */
export const lastOver = (now: number, settle: number): string => isoDay(startOf(now - settle, 'day') - DAY);
/** The bells that are on and were not judged on that day yet. */
export const owing = (b: Bells, seen: Seen, day: string): End[] => ENDS.filter(end => b.on[end] && (seen[end] ?? '') < day);

/** What the ringing needs of the page around it. */
export interface BellHost {
  /** The bells as the Macro view holds them; null while that view is not there, and they are read as it kept them. */
  bells(): Bells | null;
  /** Sound a bell; and go to the Macro view and open the list of them. */
  chime(): void; show(): void;
}
/** What it works with, for a test to put its own in their place. */
export interface WatchParts { readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null; readonly figures: typeof figuresOf; readonly now: () => number; readonly settle: number; /** Say it on the page, with a way to the list and one to have read it. */ readonly tell: (text: string, show: () => void, read: () => void) => void }
/** The first look comes when the page has done what it opens with; then it is asked every minute whether there is something to look at. Figures that were not there yet are asked for again after `LATE_MS`: their source's answers are kept for twenty minutes (load.ts). */
const FIRST_MS = 7000, EVERY_MS = 60_000, LATE_MS = 26 * 60_000, SAID_MS = 60_000;

export class BellWatch {
  /** Rang while it was on, or tried: the bells that swing. */
  onRing: (bells: readonly End[]) => void = () => {};
  readonly #parts: WatchParts; readonly #since: number; readonly #told = new Set<() => void>();
  #kept: Kept; #busy = false; #again = 0; #late = ''; #on = ''; #said = false;
  constructor(private host: BellHost, parts: Partial<WatchParts> = {}) {
    this.#parts = { storage: local(), figures: figuresOf, now: Date.now, settle: SETTLES_MS + Math.random() * SPREAD_MS, tell, ...parts }; this.#since = this.#parts.now(); this.#kept = this.#read(); this.#on = this.#names(); if (typeof window === 'undefined') return;
    // What rang on an earlier visit and was not read is told again, once a visit.
    window.setTimeout(() => { void this.look().then(() => { if (!this.#said && this.#kept.untold.length) this.#announce(this.#kept.untold, false); }); }, FIRST_MS); window.setInterval(() => { void this.look(); }, EVERY_MS); document.addEventListener('visibilitychange', () => { if (!document.hidden) void this.look(); });
    window.addEventListener('storage', e => { if (e.key === BELLS_KEY) { this.#kept = this.#read(); this.#say(); } });
  }
  get kept(): Kept { return this.#kept; }
  /** The day that is over but could not be judged yet, because its figures are not all here; '' : there is none. */
  get late(): string { return this.#late; }
  get busy(): boolean { return this.#busy; }
  listen(f: () => void): () => void { this.#told.add(f); return () => { this.#told.delete(f); }; }
  #say(): void { for (const f of [...this.#told]) f(); }

  get #bells(): Bells { const held = this.host.bells(); if (held) return held; try { return readBells((JSON.parse(this.#parts.storage?.getItem(MACRO_KEY) ?? 'null') as { bells?: unknown } | null)?.bells); } catch { return readBells(null); } }
  #names(): string { return Object.keys(this.#bells.on).sort().join(); }
  #owing(now = this.#parts.now()): End[] { return owing(this.#bells, this.#kept.seen, lastOver(now, this.#parts.settle)); }

  /** The bells were changed: one that has just been turned on is looked at now, so that their list can say it was. */
  changed(): void { const on = this.#names(); if (on !== this.#on) { this.#on = on; this.#again = 0; } void this.look(); this.#say(); }
  /** Judge what is owed, if anything is; one tab at a time. */
  async look(): Promise<void> {
    if (this.#busy || this.#parts.now() < this.#again || !this.#owing().length) return; this.#busy = true; this.#say();
    const run = (): Promise<void> => this.#judge().catch((error: unknown) => { console.warn('Bells:', error); this.#again = this.#parts.now() + LATE_MS; }), locks = typeof navigator === 'undefined' || typeof window === 'undefined' ? undefined : navigator.locks;
    try { await (locks ? locks.request('hlm-bells', { ifAvailable: true }, lock => lock ? run() : undefined) : run()); } finally { this.#busy = false; this.#say(); }
  }
  async #judge(): Promise<void> {
    this.#kept = this.#read(); if (!this.#owing().length) return; const f = await this.#parts.figures(this.#parts.now);
    // The bells as they are now: one may have been moved or turned off while the figures were on their way.
    const now = this.#parts.now(); if (f) { const { rang, seen } = rangSince(this.#bells, f, this.#kept.seen); this.#keep({ looked: now, seen, untold: [...this.#kept.untold, ...rang].slice(-MOST_UNTOLD) }); if (rang.length) this.#ring(rang); }
    const late = this.#owing().length > 0; this.#late = late ? lastOver(now, this.#parts.settle) : ''; this.#again = late ? now + LATE_MS : 0;
  }
  /** Heard at once where the day ended with this page open; told once somebody looks at it. */
  #ring(rang: readonly Rang[]): void {
    const live = rang.some(r => Date.parse(r.day) + DAY > this.#since); if (live) this.sound(rang.map(r => r.end)); this.#announce(rang, live);
  }
  #announce(rang: readonly Rang[], live: boolean): void {
    const [one] = rang, n = rang.length; this.#said = true;
    this.#parts.tell(n === 1 && one ? live ? `${t('Your Bitcoin bell')}: ${rangSays(one)}` : `${t('Your Bitcoin bell rang while you were away.')} ${rangOn(one)}` : tn(n, 'Your Bitcoin bell rang {n} time while you were away.', 'Your Bitcoin bells rang {n} times while you were away.'), () => { this.host.show(); }, () => { this.read(); });
  }
  /** Heard and seen swinging: a ring, or the Test key. */
  sound(bells: readonly End[]): void { this.host.chime(); this.onRing(bells); }
  /** Whoever the rings are for has read them. */
  read(): void { if (!this.#kept.untold.length) return; this.#keep({ ...this.#read(), untold: [] }); this.#say(); }

  #read(): Kept { const { storage } = this.#parts; try { return storage ? readKept(storage.getItem(BELLS_KEY)) : this.#kept ?? readKept(null); } catch { return this.#kept ?? readKept(null); } }
  #keep(next: Kept): void { this.#kept = next; try { this.#parts.storage?.setItem(BELLS_KEY, JSON.stringify(next)); } catch { /* kept for this visit */ } }
}
/** On a page nobody looks at it waits until somebody does. */
function tell(text: string, show: () => void, read: () => void): void {
  const say = (): void => { toast(text, { ms: SAID_MS, actions: [{ label: t('Show'), run: show }, { label: t('OK'), run: read }] }); }; if (!document.hidden) { say(); return; }
  const seen = (): void => { if (document.hidden) return; document.removeEventListener('visibilitychange', seen); say(); }; document.addEventListener('visibilitychange', seen);
}
function local(): Storage | null { try { return window.localStorage; } catch { return null; } }

let one: BellWatch | null = null;
/** The page's one watch: made by whichever comes first, a bell that was on when the page opened or the Macro view. */
export const bellWatch = (host: BellHost): BellWatch => one ??= new BellWatch(host);
