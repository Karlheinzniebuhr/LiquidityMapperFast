import { leansOf } from './catalog.ts';
import { REACH, RUNS_ON, allAhead, evenWay, type SignalsAhead } from './ahead.ts';

/**
 * The signals at every price of the days to come, ready to be read either way: what a price would say, and which price would say it. A price that goes
 * evenly keeps one growth a day from today to its end, so all the ways there are fan out from today by one number. A few of them are followed to their
 * ends (ahead.ts, which takes some hundredths of a second each); every other way lies between two of those, day by day, and is read off a smooth curve
 * through them and the next one on each side, which never swings out over what it goes through. A way that stands still first and moves at its end is
 * followed by itself, over those last days alone: until then it is the one that stands still.
 * What a signal says here is always how high the price stands by it, so the two that lean the other way are turned round. Pure; tests/macro-ahead.test.mts.
 */
/** As far as it reaches: four years, so that nearly every day an earlier top or low points to lies within it (cycle-times.ts). */
export const MOST_DAYS = 1461;
/** What is asked for most lies nearer than this, two years less two days; the ways are followed further only once somebody asks beyond it. */
export const NEAR_DAYS = 728;
/** The slowest way beside the one that stands still, as a growth a day; and by how much each is faster than the one before it. */
const SLOWEST = 1e-4, FASTER = 1.5;
const RISING = Array.from({ length: Math.ceil(Math.log(REACH / SLOWEST) / Math.log(FASTER)) + 1 }, (_, k) => SLOWEST * FASTER ** k);
/** Every way's growth a day, the steepest fall first. */
const GROWTHS: readonly number[] = [...RISING.map(g => -g).reverse(), 0, ...RISING], STILL = RISING.length;
/** How many days a way is followed, near and far: until the one next to it toward today's price is out of reach. */
const LENGTHS: readonly (readonly number[])[] = [NEAR_DAYS, MOST_DAYS].map(most => GROWTHS.map((g, k) => { const near = Math.abs(GROWTHS[k + (g > 0 ? -1 : g < 0 ? 1 : 0)]!); return near > 0 ? Math.min(most, Math.ceil(REACH / near)) : most; }));
/** The growths of the way `k`, the next one and one beyond each; past the last ones there is none. */
const around = (k: number): number[] => [k - 1, k, k + 1, k + 2].map(q => GROWTHS[q] ?? NaN);
/** How far a price goes evenly from today for a reading, as a multiple of today's, up and down: about as far as from a low to the next top, and from a top to the next low. For a reading beyond, it stands still first and gets there in fewer days. */
const EVENLY = { up: 8, down: 1 / 4 } as const;
/** The fewest days it gets there in; and what each number of days tried is of the one before. */
export const SWIFT = 60;
const LONGER = 1.35;
/** The farthest price a reading leads to, as a multiple of today's: some lie where no chart would be left. And how far short of what even that one gives a reading asked for stops: beyond it far more price adds hardly anything. */
export const FARTHEST = 24;
const SHORT = { up: 0.03, down: 0.01 } as const;
/** A reading beyond the even ways is worked out on days this far apart, and between two of them by how near each is: a hand that leads the place about meets a new one now and then alone. */
const APART = 32;
/** The order they are followed in where nobody waits for one: from the way that stands still outward, both sides in turn. */
const ORDER: readonly number[] = GROWTHS.map((_, k) => k).sort((a, b) => Math.abs(a - STILL) - Math.abs(b - STILL) || a - b);

/** The curve between the second and the third of four points, `w` of the way: smooth, and rising or falling only where they do (Fritsch and Butland). An outer point may be missing (NaN). */
function between(x: readonly number[], a: number, u: number, v: number, b: number, w: number): number {
  const h = x[2]! - x[1]!, m = (v - u) / h, lean = (q: number, near: number): number => Number.isFinite(q) && q * m > 0 ? 3 * (near + h) / ((2 * h + near) / q + (h + 2 * near) / m) : Number.isFinite(q) ? 0 : m, h0 = x[1]! - x[0]!, h2 = x[3]! - x[2]!, s = lean((u - a) / h0, h0), e = lean((b - v) / h2, h2), w2 = w * w, w3 = w2 * w;
  return u * (2 * w3 - 3 * w2 + 1) + s * h * (w3 - 2 * w2 + w) + v * (3 * w2 - 2 * w3) + e * h * (w3 - w2);
}

interface Ray { readonly read: Float32Array; readonly votes: readonly Float32Array[]; readonly places: ReadonlyMap<string, Float32Array> }
/** The two such days around a day, and how far it is from the first toward the second. */
const beside = (n: number): readonly [number, number, number] => { const a = Math.min(MOST_DAYS - 1, Math.max(APART * 2, Math.floor(n / APART) * APART)), b = Math.min(MOST_DAYS, a + APART); return [a, b, Math.max(0, Math.min(1, (n - a) / (b - a)))]; };
const mix = (a: number, b: number, w: number): number => a * (b / a) ** w;
/** A price that gives a reading, and how it gets there: evenly from today, or, with `over`, only in the last so many days. */
export interface Answer { readonly price: number; readonly over?: number }
/** One way: what the signals say on each of its days, counted from today (1: tomorrow). NaN for a signal that cannot be told. `hold`: how many days the price stands still first (0: it goes evenly from today). */
export interface Way { readonly days: number; readonly price: number; readonly hold: number; closeOn(day: number): number; read(day: number): number; vote(family: number, day: number): number; place(id: string, day: number): number }

export class Fan {
  readonly #rays: readonly (Ray | null)[][] = LENGTHS.map(l => l.map(() => null)); readonly #left = [0, 0]; #far = false; readonly #swift = new Map<string, number>(); #late: { readonly over: number; readonly way: Way } | null = null;
  constructor(private readonly signals: SignalsAhead) {}
  get start(): number { return this.signals.start; }
  /** A way followed at least that many days: a far one serves the near days too. */
  #ray(k: number, days: number): Ray {
    const far = days > NEAR_DAYS ? 1 : 0; if (far) this.#far = true; const held = this.#rays[1]![k] ?? this.#rays[far]![k]; if (held) return held; const g = GROWTHS[k]!, { start } = this, q = allAhead(this.signals, Float64Array.from({ length: LENGTHS[far]![k]! }, (_, j) => start * Math.exp(g * (j + 1))));
    return this.#rays[far]![k] = { read: Float32Array.from(q.read), votes: q.votes.map(v => Float32Array.from(v)), places: new Map([...q.places].filter(([id]) => RUNS_ON.has(id)).map(([id, p]) => [id, leansOf(id) < 0 ? Float32Array.from(p, v => 1 - v) : Float32Array.from(p)])) };
  }
  /** Somebody will ask beyond the near days: the ways that nobody has asked for yet are followed all the way at once (`more`). */
  wide(): void { this.#far = true; }
  /** Whether there is one more to follow (`more`). */
  get left(): boolean { return this.#left[0]! < ORDER.length || (this.#far && this.#left[1]! < ORDER.length); }
  /** Follow one more way that nobody has asked for yet, the far ones only once one was asked for; false while there is none left. */
  more(): boolean {
    for (const far of this.#far ? [1, 0] : [0]) { const rays = this.#rays[far]!, left = this.#left; while (left[far]! < ORDER.length && (rays[ORDER[left[far]!]!] ?? this.#rays[1]![ORDER[left[far]!]!])) left[far]!++; const k = ORDER[left[far]!]; if (k === undefined) continue; this.#ray(k, far ? MOST_DAYS : 1); return true; } return false;
  }

  /** The even way to a price `days` after today. */
  to(days: number, price: number): Way {
    const n = Math.max(1, Math.min(MOST_DAYS, Math.round(days))), g = Math.max(-REACH, Math.min(REACH, Math.log(price / this.start))) / n; let k = 0; while (k < GROWTHS.length - 2 && g > GROWTHS[k + 1]!) k++;
    const w = Math.max(0, Math.min(1, (g - GROWTHS[k]!) / (GROWTHS[k + 1]! - GROWTHS[k]!))), x = around(k), four = w === 0 || w === 1 ? [k + w] : [k - 1, k, k + 1, k + 2], rays = four.map(q => q < 0 || q >= GROWTHS.length ? null : this.#ray(q, n)), { start } = this;
    const of = (pick: (r: Ray) => Float32Array | undefined): ((day: number) => number) => { const [a, u, v, b] = rays.map(r => r ? pick(r) : undefined); return rays.length === 1 ? day => a?.[day - 1] ?? NaN : day => u && v ? between(x, a?.[day - 1] ?? NaN, u[day - 1]!, v[day - 1]!, b?.[day - 1] ?? NaN, w) : NaN; };
    const read = of(r => r.read), votes = this.signals.jury.families.map((_, f) => of(r => r.votes[f])), places = new Map<string, (day: number) => number>(); return { days: n, price, hold: 0, closeOn: day => start * Math.exp(g * day), read, vote: (f, day) => votes[f]!(day), place: (id, day) => { let p = places.get(id); if (!p) places.set(id, p = of(r => r.places.get(id))); return p(day); } };
  }
  /** The way that stands still and goes to a price in its last `over` days; the even one where it has no more days than that. */
  late(days: number, price: number, over: number): Way {
    const n = Math.max(1, Math.min(MOST_DAYS, Math.round(days))), hold = n - over, held = this.#late; if (hold <= 0) return this.to(n, price); if (held && held.over === over && held.way.days === n && held.way.price === price) return held.way;
    const { start } = this, still = this.#ray(STILL, n), q = allAhead(this.signals, evenWay(start, price, n, over), hold), of = (a: ArrayLike<number> | undefined, b: ArrayLike<number> | undefined, turned = false) => (day: number): number => { const v = (day <= hold ? a : b)?.[day - 1] ?? NaN; return turned && day > hold ? 1 - v : v; };
    const read = of(still.read, q.read), votes = q.votes.map((v, f) => of(still.votes[f], v)), places = new Map([...still.places].map(([id, p]) => [id, of(p, q.places.get(id), leansOf(id) < 0)]));
    const way: Way = { days: n, price, hold, closeOn: day => day <= hold ? start : start * (price / start) ** ((day - hold) / over), read, vote: (f, day) => votes[f]!(day), place: (id, day) => places.get(id)?.(day) ?? NaN }; this.#late = { over, way }; return way;
  }
  /** What the way `k` says of all of them on a day. */
  #says(k: number, day: number): number { return k < 0 || k >= GROWTHS.length ? NaN : this.#ray(k, day).read[day - 1] ?? NaN; }
  /** The price at which all of them together would read `level` that many days on; null where no price within reach does it. */
  priceAt(days: number, level: number): number | null {
    const n = Math.max(1, Math.min(MOST_DAYS, Math.round(days))), within = (k: number): boolean => LENGTHS[n > NEAR_DAYS ? 1 : 0]![k]! >= n; let lo = GROWTHS.findIndex((_, k) => within(k)), hi = GROWTHS.length - 1; while (!within(hi)) hi--;
    if (!(this.#says(lo, n) < level) || !(this.#says(hi, n) >= level)) return null;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.#says(m, n) >= level) hi = m; else lo = m; }
    const x = around(lo), [a, u, v, b] = [lo - 1, lo, hi, hi + 1].map(k => this.#says(k, n)) as [number, number, number, number]; let from = 0, to = 1; for (let i = 0; i < 24; i++) { const m = (from + to) / 2; if (between(x, a, u, v, b, m) >= level) to = m; else from = m; }
    const far = (GROWTHS[lo]! + (GROWTHS[hi]! - GROWTHS[lo]!) * to) * n; return Math.abs(far) <= REACH ? this.start * Math.exp(far) : null;
  }
  /** What all of them together would read that many days on, had the price stood still and then gone to `times` today's in the last `over` of them. */
  #swiftly(n: number, times: number, over: number): number {
    const key = `${n}|${times.toPrecision(5)}|${over}`; let v = this.#swift.get(key); if (v === undefined) this.#swift.set(key, v = allAhead(this.signals, evenWay(this.start, this.start * times, n, over), n - over).read[n - 1]!); return v;
  }
  /** The least and the most all of them together can be asked to read so many days on. */
  ends(days: number): readonly [number, number] { const n = Math.max(1, Math.round(days)), [a, b, w] = beside(n), at = (times: number): number => n > SWIFT ? this.#swiftly(a, times, SWIFT) * (1 - w) + this.#swiftly(b, times, SWIFT) * w : this.to(n, this.start * times).read(n); return [at(1 / FARTHEST) + SHORT.down, at(FARTHEST) - SHORT.up]; }
  /**
   * How the price would have to go for all of them together to read `level` that many days on. Evenly from today, while that leads no further than `EVENLY`; for a reading
   * beyond, it stands still first and goes as far in as many of the last days as still give it; and where even the fewest do not, it goes further in those. Each begins where the
   * one before ends, so a reading that moves on moves the price without a jump. Short of the most and the least of all that (`ends`).
   */
  wayFor(days: number, level: number): Answer {
    const n = Math.max(1, Math.min(MOST_DAYS, Math.round(days))), { start } = this, up = level > this.to(n, start).read(n), far = up ? EVENLY.up : EVENLY.down, beyond = up ? FARTHEST : 1 / FARTHEST, even = this.priceAt(n, level);
    if (even !== null && Math.abs(Math.log(even / start)) <= Math.abs(Math.log(far))) return { price: even };
    const [least, most] = this.ends(n), v = Math.max(least, Math.min(most, level)); if (n <= SWIFT) { const p = this.priceAt(n, v) ?? start * beyond; return { price: Math.max(start / FARTHEST, Math.min(start * FARTHEST, p)) }; }
    const [a, b, w] = beside(n), u = this.#answer(a, v, up), z = w > 0 ? this.#answer(b, v, up) : u, over = Math.max(SWIFT, Math.round(mix(u.over, z.over, w))), times = mix(u.times, z.times, w); return over >= n ? { price: start * times } : { price: start * times, over };
  }
  /** The same on one of those days, as a multiple of today's price: as far as the even ways lead and in as many of the last days as still give it, or in the fewest and further. */
  #answer(m: number, v: number, up: boolean): { readonly times: number; readonly over: number } {
    const far = up ? EVENLY.up : EVENLY.down, sign = up ? 1 : -1, past = (read: number): boolean => sign * (read - v) >= 0;
    if (past(this.#swiftly(m, far, SWIFT))) {
      const tries = [SWIFT]; while (tries.at(-1)! * LONGER < m) tries.push(Math.round(tries.at(-1)! * LONGER)); let lo = 0, hi = tries.length; while (hi - lo > 1) { const k = (lo + hi) >> 1; if (past(this.#swiftly(m, far, tries[k]!))) lo = k; else hi = k; }
      // Between two numbers of days tried, by how near each comes; the last one is all of them, which is the even way.
      const all = hi === tries.length, near = this.#swiftly(m, far, tries[lo]!), off = all ? this.to(m, this.start * far).read(m) : this.#swiftly(m, far, tries[hi]!); return { times: far, over: mix(tries[lo]!, all ? m : tries[hi]!, near === off ? 0 : Math.max(0, Math.min(1, (v - near) / (off - near)))) };
    }
    let near = Math.log(far), off = Math.log(up ? FARTHEST : 1 / FARTHEST); for (let i = 0; i < 6; i++) { const mid = (near + off) / 2; if (past(this.#swiftly(m, Math.exp(mid), SWIFT))) off = mid; else near = mid; } return { times: Math.exp((near + off) / 2), over: SWIFT };
  }
}
