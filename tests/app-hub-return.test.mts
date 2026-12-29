import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { Hub } from '../src/app/hub.ts';
import { Store, initialState, type CandleRow } from '../src/app/store.ts';
import type { BootstrapState, DataSource, LiveHandlers } from '../src/app/source.ts';
import type { FlowFrame } from '../src/shared/flow.ts';

// A phone that comes back to the page: its line needs a moment, the first reads of the candles bring nothing (a source answers a failed read
// with none), and the stream may be back before them. What is on screen stays, and the candles are asked for again at once, not a minute later.

const MIN = 60_000, HOUR = 60 * MIN, START = Date.UTC(2026, 11, 29, 13, 20);
class FakeWorker { onmessage: ((event: { data: unknown }) => void) | null = null; postMessage(): void {} }
(globalThis as { Worker?: unknown }).Worker = FakeWorker;
class FakeDocument extends EventTarget { hidden = false; }
const doc = new FakeDocument(), win = new EventTarget();
(globalThis as { document?: unknown }).document = doc;
(globalThis as { addEventListener?: unknown }).addEventListener = win.addEventListener.bind(win);

const PERP = 'binance:BTCUSDT', HL = 'hyperliquid:BTC-PERP', SPOT = 'binancespot:BTCUSDT';
const MARKETS = [{ instrumentId: PERP, venue: 'binance', marketType: 'perpetual' }, { instrumentId: HL, venue: 'hyperliquid', marketType: 'perpetual' }, { instrumentId: SPOT, venue: 'binancespot', marketType: 'spot' }];
/** Thirty hours of candles up to the hour under way, all at `close`. */
const history = (close: number): CandleRow[] => Array.from({ length: 30 }, (_, i): CandleRow => [Math.floor(Date.now() / HOUR) * HOUR - (29 - i) * HOUR, close, close, close, close, 1, 1]);

class FakeSource {
  handlers: LiveHandlers | null = null; line = true; readonly asked: string[] = [];
  readonly kind = 'browser';
  readonly venues = { catalog: async () => ({ venues: [], limit: null, recommendedKnown: true }), apply: async () => {} };
  /** The markets that answer while the line is up. */
  constructor(readonly closes: Map<string, number>, readonly reference = HL) {}
  async bootstrap(): Promise<BootstrapState> {
    return { asOf: 0, now: 0, dataMode: 'browser', markPrice: 100, markInstrumentId: this.reference, markets: MARKETS, layers: {}, steps: {}, recorded: {}, columnMs: MIN, timeframes: [], oiReferences: [] };
  }
  connect(handlers: LiveHandlers): { close(): void; tape(on: boolean): void } { this.handlers = handlers; return { close() {}, tape() {} }; }
  async candles(id: string, tf: string): Promise<CandleRow[]> { if (tf === '1h') this.asked.push(id); const close = this.closes.get(id); return this.line && close !== undefined ? history(close) : []; }
  async oi() { return []; }
  async prints() { return []; }
  async columns() { return { from: 0, to: 0, stepMs: MIN, instruments: [] } as never; }
  async flow(): Promise<FlowFrame> { return { from: 0, to: 0, instruments: [] }; }
  async footprint() { return { step: 0, fine: 0, bars: [] }; }
}
const settled = async (): Promise<void> => { for (let i = 0; i < 60; i++) await Promise.resolve(); };
/** Let `ms` go by in small steps, each with what it sets off. */
async function pass(ms: number): Promise<void> { for (let left = ms; left > 0; left -= 250) { mock.timers.tick(Math.min(250, left)); await settled(); } }
async function opened(source: FakeSource): Promise<{ hub: Hub; store: Store }> {
  const store = new Store({ ...initialState(), timeframe: '1h' }), hub = new Hub(store, source as unknown as DataSource);
  (hub.worker as unknown as FakeWorker).onmessage!({ data: { type: 'ready' } });
  await hub.start(PERP); await hub.loadSeries();
  return { hub, store };
}
/** The stream is back before the exchange's answers are: Hyperliquid's live candle of this minute. */
const streams = (source: FakeSource): void => { const at = Math.floor(Date.now() / MIN) * MIN; source.handlers!.onTick({ t: 'tick', price: 101, instrumentId: HL, asOf: Date.now(), candles: { [HL]: [at, 101, 101, 101, 101, 3] } }); };
const shown = (store: Store): [string, number, number | undefined] => [store.state.seriesInstrument, store.state.candles.length, store.state.candles[0]?.[4]];
const run = (name: string, body: () => Promise<void>): void => { test(name, async () => { doc.hidden = false; mock.timers.enable({ apis: ['setTimeout', 'Date'], now: START }); try { await body(); } finally { mock.timers.reset(); } }); };

run('a reload that brings nothing leaves the candles on screen, whatever the reference market is', async () => {
  for (const reference of [HL, PERP]) {
    const source = new FakeSource(new Map([[PERP, 100], [HL, 99]]), reference), { hub, store } = await opened(source);
    assert.deepEqual(shown(store), [PERP, 30, 100]);
    source.line = false; await hub.loadSeries(true); streams(source);
    assert.deepEqual(shown(store), [PERP, 30, 100], `reference ${reference}`);
  }
});

run('and they are asked for again in a second, then ever more slowly, until they come', async () => {
  const source = new FakeSource(new Map([[PERP, 100], [HL, 99]])), { hub, store } = await opened(source);
  source.line = false; await hub.loadSeries(true); source.asked.length = 0;
  await pass(900); assert.equal(source.asked.length, 0);
  await pass(200); const first = source.asked.length; assert.ok(first > 0);
  await pass(1_500); assert.equal(source.asked.length, first, 'two seconds after the first');
  source.closes.set(PERP, 105); source.line = true;
  await pass(700); assert.deepEqual(shown(store), [PERP, 30, 105]);
  source.asked.length = 0; await pass(40_000); assert.deepEqual(source.asked, [], 'and no more once they are here');
});

run('a page opened before its line is up fills its chart as soon as it is', async () => {
  const source = new FakeSource(new Map([[PERP, 100], [HL, 99]])); source.line = false;
  const { hub, store } = await opened(source); let framed = 0; hub.onSeriesRefilled = () => { framed++; };
  streams(source); assert.equal(store.state.candles.length, 1);
  await pass(1_000); source.line = true; await pass(2_500);
  assert.deepEqual([shown(store), framed], [[PERP, 30, 100], 1]);
});

run('a line that stays down is not asked for without end between two minutes', async () => {
  const source = new FakeSource(new Map([[PERP, 100]])), { hub } = await opened(source);
  source.line = false; await hub.loadSeries(true); source.asked.length = 0;
  await pass(50_000); const asked = source.asked.length; assert.ok(asked <= 12, String(asked));
  await pass(200_000); assert.equal(source.asked.length, asked, 'the page itself asks each minute');
});

run('its own exchange failing for a moment does not hand the chart to another market; failing for minutes, it does', async () => {
  const source = new FakeSource(new Map([[PERP, 100], [HL, 99]])), { hub, store } = await opened(source);
  source.closes.delete(PERP); await hub.loadSeries(true); await pass(45_000);
  assert.deepEqual(shown(store), [PERP, 30, 100]);
  await pass(60_000); await hub.loadSeries(true);
  assert.deepEqual(shown(store), [HL, 30, 99]);
  source.closes.set(PERP, 104); await hub.loadSeries(true);
  assert.deepEqual(shown(store), [PERP, 30, 104]);
});

run('shown again after a minute or more, the page asks for the candles at once; after a glance elsewhere it does not', async () => {
  const source = new FakeSource(new Map([[PERP, 100], [HL, 99]])), { store } = await opened(source);
  const away = async (ms: number): Promise<void> => { doc.hidden = true; doc.dispatchEvent(new Event('visibilitychange')); await pass(ms); source.asked.length = 0; doc.hidden = false; doc.dispatchEvent(new Event('visibilitychange')); await settled(); };
  await away(5_000); assert.deepEqual(source.asked, []);
  source.closes.set(PERP, 107); await away(90_000);
  assert.deepEqual([source.asked, shown(store)], [[PERP], [PERP, 30, 107]]);
});

run('the line said to be back, what failed is asked for at once', async () => {
  const source = new FakeSource(new Map([[PERP, 100], [HL, 99]])), { hub, store } = await opened(source);
  win.dispatchEvent(new Event('online')); await settled(); const before = source.asked.length;
  source.line = false; await hub.loadSeries(true); await pass(33_000);
  source.closes.set(PERP, 108); source.line = true; win.dispatchEvent(new Event('online')); await settled();
  assert.deepEqual(shown(store), [PERP, 30, 108]); assert.equal(before, 1, 'and nothing where nothing failed');
});
