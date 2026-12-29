import { btcOnly, COMPASS_NAMES, daysOfCandles, MACRO_FIGURES, onCandles, type DailyRef } from '../script/daily.ts';
import { liqLevelsUrl } from '../liq-url.ts';
import { loopbackPage } from '../plus/config.ts';
import { DAY, type Days } from './candles.ts';
import { indicator, type Made } from './catalog.ts';
import { compassFigures, compassOn, type CompassFile } from './compass-file.ts';
import { CompassSource } from './compass-source.ts';
import { onDays, type ChainSeries } from './data.ts';
import { daysSince, loadChain, loadPrices, newerChain } from './load.ts';
import { ownerOf, seriesOf } from './script-days.ts';
import { isCoin, type Coin } from './state.ts';

/**
 * This view's daily histories for a script in the live view (`macro(...)`, `coin(...)`), laid on that chart's candles. Its code and its files come
 * only when a script that is on asks for one. A candle shorter than a day reads the last day that had ended when it began.
 */

/** How old the newest days (a candle of a day or longer reads the one under way) and the chain's series may grow before they are asked for again, and how long after a failure (ms). */
const DAYS_AGE = 5 * 60_000, SLOW_AGE = 60 * 60_000, AGAIN = 60_000;
/** `at`: when it last came; `asked`: when it was last asked for, come or not; `next`: when it is due again. */
interface Kept<T> { readonly value: T | null; readonly at: number; readonly asked: number; readonly next: number; readonly busy: boolean }
const NONE = { value: null, at: 0, asked: 0, next: 0, busy: false } as const;

/** Where the histories come from: this view's loaders, or a test's. */
export interface DailySource { prices(coin: Coin): Promise<Days | null>; newer(coin: Coin, days: Days): Promise<Days | null>; chain(ids: readonly string[]): Promise<ChainSeries[]>; /** The Compass's file, asked for where it is due; `told`: another has come. */ compass(told: () => void): Pick<CompassSource, 'file' | 'state' | 'want'>; now(): number }
const FILES: DailySource = {
  prices: async coin => (await loadPrices(coin))?.days ?? null, newer: daysSince, now: () => Date.now(),
  compass: told => { const source = new CompassSource({ levelsUrl: liqLevelsUrl, near: name => loopbackPage(location.hostname) ? `macro/${name}.json` : null }); source.listen(told); return source; },
  chain: async ids => newerChain((await Promise.all(ids.map(id => loadChain(id)))).filter(s => s !== null)),
};

export class LiveDaily {
  #prices = new Map<Coin, Kept<Days>>(); #chain = new Map<string, Kept<ChainSeries>>(); #made = new Map<string, { readonly days: Days; readonly series: readonly ChainSeries[]; readonly made: Made }>();
  #compass: ReturnType<DailySource['compass']> | null = null; #zones: { readonly file: CompassFile; readonly days: Days; readonly by: Map<string, Float64Array> } | null = null;
  /** `told`: something asked for has come. */
  constructor(private told: () => void, private from: DailySource = FILES) {}

  /**
   * Each history on these candles, by its key; and those on their way, or not yet asked again since the day began: what a script says of them is not
   * its last word. `at`: the time a replay stands at, where the day under way is not over and nothing of it is read.
   */
  read(refs: ReadonlyMap<string, DailyRef>, coin: string, time: ArrayLike<number>, tf: number, at = Infinity): { daily: Record<string, Float64Array>; coming: Set<string> } {
    const daily: Record<string, Float64Array> = {}, coming = new Set<string>(), series = new Set<string>(), on = isCoin(coin) ? coin : null;
    for (const [key, ref] of refs) {
      const of = ref.of === 'coin' ? ref.coin as Coin : on; if (!of || (ref.of === 'macro' && of !== 'BTC' && btcOnly(ref.name))) continue;
      const days = this.#days(of, tf >= DAY); if (!days) { coming.add(key); if (ref.of === 'macro' && !(ref.name in COMPASS_NAMES)) for (const id of needs(ref.name)) series.add(id); continue; }
      const a = ref.of === 'coin' ? days[ref.field === 'open' ? 'o' : ref.field === 'high' ? 'h' : ref.field === 'low' ? 'l' : 'c'] : ref.name in COMPASS_NAMES ? this.#compassOn(ref.name, days) : this.#history(ref.name, of, days, series); if (!a) { if (!(ref.of === 'macro' && ref.name in COMPASS_NAMES) || this.#compass?.state === 'loading') coming.add(key); continue; }
      const last = Math.min(days.n, Math.max(0, Math.floor((at - days.from) / DAY))); daily[key] = onCandles(a.subarray(0, last), daysOfCandles(time, tf, days.from, last));
    }
    if (series.size) this.#ask([...series]);
    for (const [key, ref] of refs) if (ref.of === 'coin' ? this.#turned(ref.coin as Coin) : on && key in daily && this.#turned(on)) coming.add(key); return { daily, coming };
  }

  /** It is due again: it has grown old, or another day has begun since. */
  #due(k: Kept<unknown>): boolean { const now = this.from.now(); return !k.busy && (now >= k.next || Math.floor(now / DAY) !== Math.floor(k.asked / DAY)); }
  /** A coin's days are being asked for, for the first time since the day began. */
  #turned(coin: Coin): boolean { const k = this.#prices.get(coin); return !!k?.busy && Math.floor(this.from.now() / DAY) !== Math.floor(k.at / DAY); }
  #days(coin: Coin, whole: boolean): Days | null {
    const kept: Kept<Days> = this.#prices.get(coin) ?? NONE; if (!this.#due(kept)) return kept.value; this.#prices.set(coin, { ...kept, busy: true });
    void (async () => {
      const had = kept.value, file = had ?? await this.from.prices(coin).catch(() => null), got = file && await this.from.newer(coin, file).catch(() => null), now = this.from.now(), value = got ?? file;
      this.#prices.set(coin, { value, at: got ? now : kept.at, asked: now, next: now + (got ? whole ? DAYS_AGE : SLOW_AGE : AGAIN), busy: false }); if (value !== had || !got) this.told();
    })();
    return kept.value;
  }
  /** The series named, together, those that are due or not here. */
  #ask(ids: readonly string[]): void {
    const want = ids.filter(id => { const k = this.#chain.get(id); return !k || this.#due(k); }); if (!want.length) return;
    for (const id of want) this.#chain.set(id, { ...(this.#chain.get(id) ?? NONE), busy: true });
    void this.from.chain(want).catch(() => []).then(got => {
      const now = this.from.now(); let fresh = false;
      for (const id of want) { const had = this.#chain.get(id)!, s = got.find(q => q.id === id) ?? null; fresh ||= !!s && s !== had.value; this.#chain.set(id, { value: s ?? had.value, at: s ? now : had.at, asked: now, next: now + (s ? SLOW_AGE : AGAIN), busy: false }); }
      if (fresh) this.told();
    });
  }
  /** The Compass on those days. Where its service has none to give, a script does not wait for it. */
  #compassOn(name: string, days: Days): Float64Array | null {
    const source = this.#compass ??= this.from.compass(this.told); source.want(); const { file } = source; if (!file) return null;
    if (this.#zones?.file !== file || this.#zones.days !== days) this.#zones = { file, days, by: new Map() };
    const { by } = this.#zones, had = by.get(name) ?? compassFigures(compassOn(file, days), name); by.set(name, had); return had;
  }
  #history(name: string, coin: Coin, days: Days, ask: Set<string>): Float64Array | null {
    const ids = needs(name); for (const id of ids) ask.add(id); const series = ids.map(id => this.#chain.get(id)?.value ?? null); if (!series.every(s => s !== null)) return null;
    const figure = MACRO_FIGURES[name]; if (figure) return onDays(series[0]!, days);
    const id = ownerOf(name), key = `${coin} ${id}`, held = this.#made.get(key); if (held && held.days === days && held.series.every((s, k) => s === series[k])) return seriesOf(name, held.made);
    const i = indicator(id); if (!i) return null; const by = new Map(series.map(s => [s.id, onDays(s, days)])), made = i.make({ days, chain: q => by.get(q)! }); this.#made.set(key, { days, series, made }); return seriesOf(name, made);
  }
}
/** The chain's series behind a name. */
const needs = (name: string): readonly string[] => { const f = MACRO_FIGURES[name]; return f ? [f.series] : indicator(ownerOf(name))?.chain ?? []; };
