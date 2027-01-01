import test, { type TestContext } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import type { AddressInfo } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { DepthRecorder, COLUMN_MS, RETENTION_MS, type Column } from '../src/server/v2/recorder.mts';
import { SqliteColumnStore } from '../src/server/v2/store.mts';
import { BLOCK_MS, ROLL_STEPS, RolledColumns } from '../src/server/v2/rolls.mts';
import { installV2 } from '../src/server/v2/api.mts';
import { createLocalServer } from '../src/server/http.mts';
import { HistoryStore } from '../src/server/history.mts';
import { QuotaLedger } from '../src/core/quota.mts';
import { LT_LENGTH } from '../src/shared/lt-sample.ts';
import { rebin } from '../src/shared/history-hour.ts';

/**
 * The recorded order books merged into wider windows and kept on disk (server/v2/rolls.mts). A recorder that has them is held beside one that
 * merges every window from its minutes, over the same store: each answer has to be the same, and the store is not read for what is kept.
 */

const MIN = COLUMN_MS, HOUR = 60 * MIN, DAY = 24 * HOUR;
const BLOCK0 = Math.floor(Date.UTC(2026, 11, 20) / BLOCK_MS) * BLOCK_MS;
/** Four days and a bit from the start of a block; the clock stands in the middle of one, 7 minutes into an hour. */
const NOW = BLOCK0 + 23 * BLOCK_MS + 127 * MIN, IDS = ['a:BTC', 'b:BTC|x'];
const steps = [1, 2, 4, 8, 16, 32, 64, 128].map(m => m * MIN);

let seed = 11;
const rnd = (): number => { seed = (seed * 1_103_515_245 + 12_345) & 0x7fffffff; return seed / 0x7fffffff; };
/** A minute as the recorder writes it: some with no level at all, most with a tracker. */
const columnAt = (t: number, base: number): Column => {
  const count = rnd() < 0.05 ? 0 : 1 + Math.floor(rnd() * 12), bins = new Int32Array(count), bid = new Float32Array(count), ask = new Float32Array(count);
  for (let i = 0, bin = base + Math.floor(rnd() * 10); i < count; i++, bin += 1 + Math.floor(rnd() * 3)) { bins[i] = bin; bid[i] = rnd() * 5e5; ask[i] = rnd() * 5e5; }
  const column: Column = { t, n: 1 + Math.floor(rnd() * 12), bins, bid, ask };
  if (rnd() < 0.7) { column.lt = Float32Array.from({ length: LT_LENGTH }, () => rnd() * 1e6); column.ltN = 1 + Math.floor(rnd() * column.n); }
  return column;
};
/** The server's store, which counts the minutes read back from it. */
class Counted extends SqliteColumnStore {
  read = 0;
  override range(id: string, from: number, to: number): Column[] { const out = super.range(id, from, to); this.read += out.length; return out; }
}
const without = (at: number, from: number, to: number): boolean => at < from || at >= to;

/** A folder with a recorded store: the first market has a hole of eleven hours, the second a minute in seven. */
function recorded(t: TestContext) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'depth-rolls-')), store = new Counted(path.join(dir, 'depth-v2.sqlite')), file = path.join(dir, 'depth-rolls.sqlite');
  seed = 11;
  const hole = [BLOCK0 + 9 * BLOCK_MS - HOUR, BLOCK0 + 9 * BLOCK_MS + 10 * HOUR] as const, minutes = Array.from({ length: (NOW - BLOCK0) / MIN - 40 }, (_, i) => BLOCK0 + 40 * MIN + i * MIN);
  store.saveMissing(IDS[0]!, minutes.filter(at => without(at, ...hole)).map(at => columnAt(at, 4_000)), 20);
  store.saveMissing(IDS[1]!, minutes.filter(at => (at / MIN) % 7 === 0).map(at => columnAt(at, 4_100)), 10);
  const open: { close(): void }[] = [store];
  t.after(() => { for (const part of open) try { part.close(); } catch { /* closed by the test */ } fs.rmSync(dir, { recursive: true, force: true }); });
  const rolls = (): RolledColumns => { const made = new RolledColumns(file); open.push(made); return made; };
  const recorder = (kept: RolledColumns | null, now = NOW): DepthRecorder => new DepthRecorder({ store, rolls: kept, now: () => now, memoryMs: 6 * HOUR });
  return { dir, store, file, rolls, recorder, hole };
}
const now = (): Promise<void> => Promise.resolve();
const windows: readonly (readonly [number, number])[] = [
  [NOW - 4 * DAY, NOW + MIN], [BLOCK0 - DAY, NOW + DAY], [BLOCK0 + 3 * BLOCK_MS, BLOCK0 + 5 * BLOCK_MS], [BLOCK0 + 2 * BLOCK_MS + 13 * MIN, BLOCK0 + 11 * BLOCK_MS + 7 * MIN],
  [NOW - 20 * HOUR + 3 * MIN, NOW - 3 * HOUR], [BLOCK0 + 9 * BLOCK_MS, BLOCK0 + 10 * BLOCK_MS],
];
const bytes = (values?: Int32Array | Float32Array): Buffer => values ? Buffer.from(values.buffer, values.byteOffset, values.byteLength) : Buffer.alloc(0);
/** The same columns to the last bit (deepEqual's answer, in a fraction of its time). */
const equal = (a: readonly Column[], b: readonly Column[]): boolean => a.length === b.length && a.every((c, i) => {
  const d = b[i]!;
  return c.t === d.t && c.n === d.n && c.ltN === d.ltN && c.at === d.at && !c.lt === !d.lt && (['bins', 'bid', 'ask', 'lt'] as const).every(part => bytes(c[part]).equals(bytes(d[part])));
});
/** Every question asked of both, each book at its close too: `asked` in one go, or a part at a time first as the server's route does. */
function same(asked: DepthRecorder, plain: DepthRecorder, inParts: boolean, what: string): void {
  for (const [from, to] of windows) for (const step of steps) for (const id of IDS) for (const close of [false, true]) {
    if (inParts) while (!asked.prepare(id, from, to, step, close, 2));
    assert.ok(equal(asked.query(id, from, to, step, close), plain.query(id, from, to, step, close)), `${what}: ${id}, ${(from - BLOCK0) / MIN}..${(to - BLOCK0) / MIN} min at ${step / MIN}${close ? ', at the close' : ''}`);
  }
}

test('the merged order books kept on disk give every answer the minutes give, before they are made, half made, made, and after a restart', async t => {
  const { store, rolls, recorder } = recorded(t), kept = rolls(), plain = recorder(null);
  same(recorder(kept), plain, false, 'none made');
  assert.equal(await kept.build(recorder(kept), now, 9, NOW), 9, 'as many blocks as asked for');
  assert.equal(kept.size, 9 * ROLL_STEPS.length);
  for (const inParts of [false, true]) same(recorder(kept), plain, inParts, 'half made');
  while (await kept.build(recorder(kept), now, 9, NOW));
  for (const inParts of [false, true]) same(recorder(kept), plain, inParts, 'made');
  assert.equal(await kept.build(recorder(kept), now, 9, NOW), 0, 'nothing is left to make');
  kept.close();
  const again = rolls();
  assert.equal(again.size, kept.size, 'the file says what it holds');
  for (const inParts of [false, true]) same(recorder(again), plain, inParts, 'after a restart');
  // Nothing behind memory is read back for whole blocks, at any step kept.
  const back = recorder(again), read = store.read;
  for (const step of ROLL_STEPS) for (const id of IDS) assert.ok(back.query(id, BLOCK0 + BLOCK_MS, BLOCK0 + 20 * BLOCK_MS, step).length > 0);
  assert.equal(store.read, read, 'the store is not read');
});

test('a minute that comes later takes its block out until it is merged again', async t => {
  const { store, rolls, recorder, hole } = recorded(t), kept = rolls();
  while (await kept.build(recorder(kept), now, 50, NOW));
  const back = recorder(kept), size = kept.size;
  same(back, recorder(null), false, 'before');
  // An hour of the hole, over the edge of a block, on another price step than the market's.
  const late = Array.from({ length: 60 }, (_, i) => columnAt(hole[0] + 30 * MIN + i * MIN, 8_000));
  assert.equal(back.heal(IDS[0]!, 10, late, rebin).length, 60);
  assert.equal(kept.size, size - 2 * ROLL_STEPS.length, 'both blocks are let go of');
  same(back, recorder(null), false, 'healed');
  assert.equal(await kept.build(back, now, 50, NOW), 2);
  assert.equal(kept.size, size);
  const read = store.read, healed = recorder(kept), inside = Math.floor((hole[0] + 45 * MIN) / (8 * MIN)) * 8 * MIN;
  assert.ok(healed.query(IDS[0]!, BLOCK0 + 8 * BLOCK_MS, BLOCK0 + 10 * BLOCK_MS, 8 * MIN).some(c => c.t === inside && c.n > 0), 'the hour is in them');
  assert.equal(store.read, read);
  same(healed, recorder(null), true, 'merged again');
});

test('a block one of whose minutes comes while it is merged is left for the next time', async t => {
  const { rolls, recorder } = recorded(t), kept = rolls(), back = recorder(kept), newest = BLOCK0 + 22 * BLOCK_MS, real = performance.now.bind(performance);
  // Every look at the clock is a pause later, so the work stops between any two of its parts; the minutes land in the first block made, once it is under way.
  let clock = 0, turns = 0;
  t.mock.method(performance, 'now', () => real() + (clock += 20));
  const made = await kept.build(back, async () => { if (++turns === 5) { kept.forget(IDS[1]!, [newest + HOUR]); kept.forget(IDS[0]!, [newest + HOUR, newest - 9 * DAY]); } }, Infinity, NOW);
  t.mock.restoreAll();
  assert.ok(turns > 100, `${turns} pauses`);
  assert.deepEqual([kept.has(IDS[0]!, 8 * MIN, newest, 20), kept.has(IDS[1]!, 8 * MIN, newest, 10), kept.has(IDS[0]!, 8 * MIN, newest - BLOCK_MS, 20)], [false, true, true], 'that one alone');
  assert.equal(kept.size, made * ROLL_STEPS.length);
  assert.equal(await kept.build(back, now, Infinity, NOW), 1, 'made now');
  assert.equal(await kept.build(back, now, Infinity, NOW), 0);
  same(recorder(kept), recorder(null), false, 'all made');
});

test('a block is out before the minute that changes it is written, so that no stop between the two leaves it; a file that cannot let go of it is given up', async t => {
  const { store, file, rolls, recorder, hole } = recorded(t), kept = rolls(), late = Array.from({ length: 5 }, (_, i) => columnAt(hole[0] + 2 * HOUR + i * MIN, 4_000)); while (await kept.build(recorder(kept), now, 50, NOW));
  const save = store.saveMissing.bind(store), rows = (): number => { const db = new DatabaseSync(file); try { return (db.prepare('SELECT count(*) AS n FROM rolls').get() as { n: number }).n; } finally { db.close(); } }, all = rows();
  store.saveMissing = () => { assert.equal(rows(), all - ROLL_STEPS.length); throw new Error('stopped here'); };
  assert.throws(() => recorder(kept).heal(IDS[0]!, 20, late), /stopped here/); store.saveMissing = save; while (await kept.build(recorder(kept), now, 50, NOW)); assert.equal(rows(), all);
  t.mock.method(console, 'error', () => { /* said */ }); kept.close(); const shut = rolls(), back = recorder(shut); shut.close(); assert.equal(back.heal(IDS[0]!, 20, late).length, 5); assert.equal(shut.size, 0, 'nothing more is taken from it'); same(back, recorder(null), false, 'healed');
});

test('a window taken from a block keeps its own memory alone; a block whose heads name a place twice or beyond it is merged from its minutes', async t => {
  const { file, rolls, recorder } = recorded(t), made = rolls(); while (await made.build(recorder(made), now, 50, NOW)); const step = 8 * MIN, grid = recorder(made).steps.get(IDS[0]!)!, at = BLOCK0 + 3 * BLOCK_MS, one = made.window(IDS[0]!, step, at, grid)!;
  assert.ok(one.n > 0); assert.equal(one.bins.buffer.byteLength, one.bins.byteLength); made.close();
  const db = new DatabaseSync(file), row = db.prepare('SELECT data FROM rolls WHERE inst = ? AND step = ? AND t = ?').get(IDS[0]!, step, at) as { data: Uint8Array };
  for (const place of [99, 1]) {
    const data = row.data.slice(); new DataView(data.buffer).setFloat64(8, place, true); db.prepare('UPDATE rolls SET data = ? WHERE inst = ? AND step = ? AND t = ?').run(data, IDS[0]!, step, at);
    const again = rolls(); assert.equal(again.window(IDS[0]!, step, at, grid), undefined, `${place}`); same(recorder(again), recorder(null), false, `place ${place}`); again.close();
  }
  db.close();
});

test('a minute left open while the machine slept takes its block out when it is committed', async t => {
  const { store, rolls, recorder } = recorded(t), kept = rolls(), before = BLOCK0 + 23 * BLOCK_MS + 200 * MIN, after = before + 9 * HOUR;
  let clock = before;
  const slept = new DepthRecorder({ store, rolls: kept, now: () => clock, memoryMs: 6 * HOUR });
  const side = (usd: number) => ({ lo: Float64Array.of(85_000), hi: Float64Array.of(85_000), usd: Float64Array.of(usd) });
  slept.sample([{ instrumentId: IDS[0]!, venue: 'a', timestamp: clock, coarse: false, bids: side(70_000), asks: side(40_000) }], clock);
  clock = after;
  while (await kept.build(slept, now, Infinity, clock));
  assert.ok(kept.has(IDS[0]!, 8 * MIN, before, 20), 'merged without it');
  slept.flush();
  assert.ok(!kept.has(IDS[0]!, 8 * MIN, before, 20), 'let go of');
  const plain = recorder(null, after), window = Math.floor(before / (8 * MIN)) * 8 * MIN;
  assert.equal(slept.query(IDS[0]!, window, window + 8 * MIN, 8 * MIN)[0]?.n, 1);
  for (const step of ROLL_STEPS) assert.ok(equal(slept.query(IDS[0]!, BLOCK0, after, step), plain.query(IDS[0]!, BLOCK0, after, step)), `${step / MIN} min`);
});

test('blocks merged on another price step are not used, and made again on the new one', async t => {
  const { file, rolls, recorder } = recorded(t), kept = rolls(), back = recorder(kept), at = BLOCK0 + 4 * BLOCK_MS;
  while (await kept.build(back, now, 50, NOW));
  assert.deepEqual([kept.has(IDS[0]!, 8 * MIN, at, 20), kept.has(IDS[0]!, 8 * MIN, at, 10), kept.has(IDS[0]!, 5 * MIN, at, 20)], [true, false, false]);
  assert.equal(kept.window(IDS[0]!, 8 * MIN, at, 10), undefined);
  back.steps.set(IDS[0]!, 40);
  const size = kept.size;
  assert.ok(await kept.build(back, now, Infinity, NOW) > 0);
  assert.equal(kept.size, size); kept.close();
  const raw = new DatabaseSync(file);
  assert.deepEqual(raw.prepare('SELECT inst, COUNT(*) AS n, COUNT(DISTINCT t || step) AS blocks, MIN(grid) AS lo, MAX(grid) AS hi FROM rolls GROUP BY inst ORDER BY inst').all().map(row => ({ ...row as object })),
    IDS.map((inst, i) => ({ inst, n: size / 2, blocks: size / 2, lo: [40, 10][i], hi: [40, 10][i] })), 'one row a block, on the new step');
  raw.close();
});

test('a file that is missing, damaged, not a database or of another version is made again; a row cut short is merged from its minutes', async t => {
  const { file, rolls, recorder } = recorded(t), plain = recorder(null);
  const made = async (): Promise<number> => { const kept = rolls(), found = kept.size; while (await kept.build(recorder(kept), now, 50, NOW)); same(recorder(kept), plain, false, `found ${found}`); kept.close(); return found; };
  assert.equal(await made(), 0, 'none yet');
  const whole = await made();
  assert.ok(whole > 0, 'found again');
  fs.writeFileSync(file, 'not a database, and longer than the head SQLite reads first '.repeat(40));
  assert.equal(await made(), 0, 'not a database');
  let raw = new DatabaseSync(file); raw.exec('PRAGMA user_version=77'); raw.close();
  assert.equal(await made(), 0, 'another version');
  raw = new DatabaseSync(file);
  for (const [i, cut] of ['X\'\'', 'substr(data, 1, 7)', 'substr(data, 1, length(data) - 4)', 'substr(data, 1, 40)', 'data || data'].entries()) raw.exec(`UPDATE rolls SET data = ${cut} WHERE inst = '${IDS[0]}' AND step = ${8 * MIN} AND t = ${BLOCK0 + (2 + i) * BLOCK_MS}`);
  raw.close();
  const kept = rolls(), back = recorder(kept);
  assert.equal(kept.size, whole);
  same(back, plain, false, 'rows cut short');
  assert.equal(kept.size, whole - 5, 'they are let go of');
  assert.equal(await kept.build(back, now, 50, NOW), 5, 'and made again');
  assert.equal(kept.size, whole); same(recorder(kept), plain, true, 'whole again');
});

test('a file that can no longer be read costs no answer, and the next start makes it again', async t => {
  const { file, rolls, recorder } = recorded(t), kept = rolls(), plain = recorder(null), said = t.mock.method(console, 'error', () => {});
  while (await kept.build(recorder(kept), now, 50, NOW));
  // Its pages past the first ones are written over behind its back.
  const raw = new DatabaseSync(file); raw.exec('PRAGMA wal_checkpoint(TRUNCATE)'); raw.close(); kept.close();
  const bytes = fs.readFileSync(file); bytes.fill(0x5a, 3 * 65_536); fs.writeFileSync(file, bytes);
  let torn: RolledColumns | null = null;
  try { torn = rolls(); } catch { /* damaged where the start already reads it */ }
  same(recorder(torn), plain, false, 'torn');
  torn?.close();
  const again = rolls();
  while (await again.build(recorder(again), now, 50, NOW));
  same(recorder(again), plain, false, 'made again');
  assert.ok(said.mock.callCount() <= 1, 'said once');
});

test('what ended before the retention is let go of, in the file too', async t => {
  const { file, rolls, recorder } = recorded(t), kept = rolls();
  while (await kept.build(recorder(kept), now, 50, NOW));
  const size = kept.size, later = NOW + RETENTION_MS - 3 * DAY, back = recorder(kept, later);
  back.prune(later);
  assert.ok(kept.size > 0 && kept.size < size, `${size} before, ${kept.size} after`);
  const cutoff = later - RETENTION_MS, raw = new DatabaseSync(file);
  const left = raw.prepare('SELECT MIN(t) AS oldest, COUNT(*) AS n FROM rolls').get() as { oldest: number; n: number };
  raw.close();
  assert.equal(left.n, kept.size); assert.ok(left.oldest + BLOCK_MS > cutoff && left.oldest <= cutoff, 'the block across the edge stays');
  // Its windows from the edge on are answered, the one that began before it from the minutes that are left.
  const plain = recorder(null, later);
  for (const step of ROLL_STEPS) for (const id of IDS) assert.ok(equal(back.query(id, cutoff - HOUR, cutoff + DAY, step), plain.query(id, cutoff - HOUR, cutoff + DAY, step)), `${id} at ${step / MIN}`);
});

test('the server merges what it has recorded after its start, and answers the same columns from it after the next one', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'depth-rolls-server-')), at = Math.floor(Date.now() / MIN) * MIN, file = path.join(dir, 'depth-rolls.sqlite');
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const store = new SqliteColumnStore(path.join(dir, 'depth-v2.sqlite'));
  seed = 5; store.saveMissing('binance:BTCUSDT', Array.from({ length: 3 * 24 * 60 - 60 }, (_, i) => columnAt(at - 3 * DAY + i * MIN, 4_000)), 20); store.close();
  const from = at - 3 * DAY - HOUR, ask = `/api/v2/columns?inst=binance:BTCUSDT&from=${from}&to=${at}&stepMs=${8 * MIN}`;
  const run = async (delay: number, then: (get: () => Promise<Buffer>) => Promise<void>): Promise<void> => {
    const app = createLocalServer({ history: new HistoryStore({ filePath: ':memory:' }), quota: new QuotaLedger({ filePath: ':memory:' }), persistFixture: false });
    const v2 = installV2(app, { dataDir: dir, persist: true, liveMs: 20, heartbeatMs: 500, healReadyDelayMs: delay });
    await new Promise<void>(done => app.server.listen(0, '127.0.0.1', done));
    const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}${ask}`;
    try { await then(async () => Buffer.from(await (await fetch(url)).arrayBuffer())); } finally { v2.close(); app.server.closeAllConnections(); await new Promise<void>(done => app.server.close(() => done())); await app.close(); }
  };
  const blocks = (): number => { const raw = new DatabaseSync(file); try { return (raw.prepare('SELECT COUNT(*) AS n FROM rolls').get() as { n: number }).n; } finally { raw.close(); } };
  const answers: Buffer[] = [];
  await run(600_000, async get => { answers.push(await get()); assert.equal(blocks(), 0, 'nothing is made before the jobs after the start'); });
  await run(0, async () => { for (let i = 0; blocks() < 15 * ROLL_STEPS.length; i++) { assert.ok(i < 400, `${blocks()} rows made`); await new Promise(done => setTimeout(done, 25)); } });
  await run(600_000, async get => { answers.push(await get()); });
  assert.ok(answers[0]!.length > 10_000); assert.ok(answers[0]!.equals(answers[1]!), 'the same bytes');
});
