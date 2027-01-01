import fs from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { commit } from './slow-log.mts';
import { ownBuffer } from './store.mts';
import { COLUMN_MS, RETENTION_MS, emptyWindow, type Column, type DepthRecorder, type KeptWindows } from './recorder.mts';
import { LT_LENGTH } from '../../shared/lt-sample.ts';

/** The widths of window kept: what the map asks for from two minutes a column to a week on a phone. Each goes into a block. */
export const ROLL_STEPS: readonly number[] = [2, 4, 8, 16, 32, 64].map(minutes => minutes * COLUMN_MS);
/** How much of a book is one row: its windows of one width over 256 minutes. */
export const BLOCK_MS = 256 * COLUMN_MS;
/** A block is merged once it ended this long ago: its last minute is committed then, and no restart reopens it. */
const SETTLED_MS = 10 * COLUMN_MS;
/** A block's minutes are read back this much at a time, and a turn works this long (a part of the work at least). */
const PART_MS = 16 * COLUMN_MS, TURN_MS = 10;
/** Raise it when a block is written otherwise, or when merging gives other windows than before (`mergeWindow` and what it calls): all are made again. */
const VERSION = 1;

interface Block { id: string; step: number; t: number; grid: number }
const blockOf = (t: number): number => Math.floor(t / BLOCK_MS) * BLOCK_MS;
const keyOf = (instrumentId: string, stepMs: number, block: number): string => `${instrumentId}|${stepMs}|${block}`;

/**
 * The recorded order books merged into wider windows, each merged once and kept on disk (2026-12-31). A map of days asks for every book at two
 * to sixty-four minutes a column. What lies behind memory was read back minute by minute for it, some 200,000 rows scattered over the store's
 * 2.4 GB for six days of 25 books (the minutes of all books are written one after the other), and merged again, with the page's other
 * questions waiting. Here a row holds a block of one book's windows, so the same question reads some 850 rows and merges nothing.
 *
 * All of it is derived from the store: a file of its own that may be deleted at any time and is made again, and a window it does not hold is
 * merged from its minutes as before. Its windows are the recorder's own to the last bit (`DepthRecorder.windowsOf`), so an answer is the same
 * with it and without it. Minutes that come later (`forget`) take their block out until it is merged again.
 */
export class RolledColumns implements KeptWindows {
  readonly #file: string;
  readonly #db: DatabaseSync;
  readonly #select; readonly #insert; readonly #delete;
  /** Every block kept, by `keyOf`, with the price step it was merged on. */
  readonly #kept = new Map<string, Block>();
  /** The block read last: a question goes through its windows one after the other. */
  #last: { block: Block; windows: readonly Column[] } | null = null;
  /** The block of a book being merged: where a minute of it comes meanwhile (`changed`), it is left for the next time. */
  #making: { id: string; t: number; changed: boolean } | null = null;
  /** The file could not be read: nothing more is taken from it or written to it, and closing removes it. */
  #broken = false;

  constructor(file: string) {
    this.#file = file; this.#db = open(file);
    this.#select = this.#db.prepare('SELECT data FROM rolls WHERE inst = ? AND step = ? AND t = ?');
    this.#insert = this.#db.prepare('INSERT INTO rolls (inst, step, t, grid, data) VALUES (?, ?, ?, ?, ?)');
    this.#delete = this.#db.prepare('DELETE FROM rolls WHERE inst = ? AND step = ? AND t = ?');
    // Read from the index alone, which holds the price step for it: the rows themselves are the whole file.
    for (const row of this.#db.prepare('SELECT inst AS id, step, t, grid FROM rolls INDEXED BY rolls_key').all() as unknown as Block[]) this.#kept.set(keyOf(row.id, row.step, row.t), row);
  }

  /** How many blocks are kept. */
  get size(): number { return this.#kept.size; }

  has(instrumentId: string, stepMs: number, t: number, grid: number): boolean { return this.#kept.get(keyOf(instrumentId, stepMs, blockOf(t)))?.grid === grid; }

  window(instrumentId: string, stepMs: number, t: number, grid: number): Column | undefined {
    const block = this.#kept.get(keyOf(instrumentId, stepMs, blockOf(t)));
    if (block?.grid !== grid) return undefined;
    if (this.#last?.block !== block) {
      const windows = this.#read(block);
      if (!windows) { this.#kept.delete(keyOf(block.id, block.step, block.t)); return undefined; }
      this.#last = { block, windows };
    }
    // A copy: who keeps one window would keep the memory of all the block's.
    const { bins, bid, ask, lt, ...of } = this.#last.windows[(t - block.t) / stepMs]!;
    return { ...of, bins: bins.slice(), bid: bid.slice(), ask: ask.slice(), ...(lt ? { lt: lt.slice() } : {}) };
  }

  #read(block: Block): Column[] | null {
    try {
      const row = this.#select.get(block.id, block.step, block.t) as { data?: Uint8Array } | undefined;
      return row?.data ? unpack(row.data, block.t, block.step) : null;
    } catch (error) {
      this.#breaks('read', error);
      return null;
    }
  }
  #breaks(what: 'read' | 'changed', error: unknown): void {
    console.error(`the merged order books cannot be ${what}, they are merged from their minutes and made again after the next start:`, error);
    this.#broken = true; this.#kept.clear(); this.#last = null;
  }

  forget(instrumentId: string, minutes: readonly number[]): void {
    for (const t of new Set(minutes.map(blockOf))) {
      if (this.#making?.id === instrumentId && this.#making.t === t) this.#making.changed = true;
      for (const step of ROLL_STEPS) { const block = this.#kept.get(keyOf(instrumentId, step, t)); if (block) this.#drop(block); }
    }
  }

  /** Let go of the blocks that ended before `beforeMs` (of one that lies across it, the recorder asks for no window that began before it). */
  prune(beforeMs: number): void { for (const block of this.#kept.values()) if (block.t + BLOCK_MS <= beforeMs) this.#drop(block); }

  #drop(block: Block): void {
    this.#kept.delete(keyOf(block.id, block.step, block.t)); this.#last = null;
    // A row that stays in the file would be taken for whole after the next start.
    try { this.#delete.run(block.id, block.step, block.t); } catch (error) { this.#breaks('changed', error); }
  }

  /**
   * Merge what has ended and is not kept yet, the newest first and at most `most` blocks of a book, a part at a time with `turn` waited for
   * between them, and answer how many blocks that were (0: nothing is left). A block that has just ended still lies in memory; the first
   * time, the whole retention is read back.
   */
  async build(recorder: DepthRecorder, turn: () => Promise<void>, most = Infinity, now = Date.now()): Promise<number> {
    let began = performance.now();
    const rest = async (): Promise<void> => { if (performance.now() - began >= TURN_MS) { await turn(); began = performance.now(); } };
    const work: { id: string; t: number }[] = [], recorded = Object.entries(recorder.coverage());
    for (let t = blockOf(now - SETTLED_MS) - BLOCK_MS; t + BLOCK_MS > now - RETENTION_MS; t -= BLOCK_MS)
      for (const [id, { first, last }] of recorded) if (first < t + BLOCK_MS && last >= t) work.push({ id, t });
    let made = 0;
    for (const { id, t } of work) {
      if (this.#broken || made >= most) break;
      const grid = recorder.steps.get(id), steps = grid === undefined ? [] : ROLL_STEPS.filter(step => !this.has(id, step, t, grid));
      if (grid === undefined || !steps.length) continue;
      const making = this.#making = { id, t, changed: false }, minutes: Column[] = [], rows: { step: number; data: Uint8Array }[] = [];
      for (let from = t; from < t + BLOCK_MS; from += PART_MS) { minutes.push(...recorder.minutes(id, from, from + PART_MS)); await rest(); }
      for (const step of steps) { rows.push({ step, data: pack(recorder.windowsOf(minutes, t, t + BLOCK_MS, step)) }); await rest(); }
      if (making.changed || this.#broken) continue;
      this.#db.exec('BEGIN');
      try {
        for (const { step, data } of rows) { this.#delete.run(id, step, t); this.#insert.run(id, step, t, grid, data); }
        commit(this.#db, 'depth rolls');
      } catch (error) { this.#db.exec('ROLLBACK'); throw error; }
      for (const { step } of rows) this.#kept.set(keyOf(id, step, t), { id, step, t, grid });
      made++;
      await rest();
    }
    this.#making = null;
    return made;
  }

  close(): void { this.#db.close(); if (this.#broken) remove(this.#file); }
}

const remove = (file: string): void => { for (const end of ['', '-wal', '-shm']) fs.rmSync(file + end, { force: true }); };
/** SQLite's words for a file that is damaged, or not one of its own. */
const CORRUPT = 11, NOT_A_DATABASE = 26;

/** The file, made (again) where it is missing, damaged or of another version. */
function open(file: string): DatabaseSync {
  for (let again = false; ; again = true) {
    let db: DatabaseSync | null = null;
    try {
      db = new DatabaseSync(file);
      // Large pages, as a row is some 10 to 800 KB; and what was written goes from the log into the file every 4 MB, not 64 at once.
      db.exec('PRAGMA page_size=65536; PRAGMA journal_mode=WAL; PRAGMA synchronous=NORMAL; PRAGMA wal_autocheckpoint=64;');
      if ((db.prepare('PRAGMA user_version').get() as { user_version: number }).user_version !== VERSION) db.exec(`DROP TABLE IF EXISTS rolls; PRAGMA user_version=${VERSION};`);
      db.exec(`CREATE TABLE IF NOT EXISTS rolls (inst TEXT NOT NULL, step INTEGER NOT NULL, t INTEGER NOT NULL, grid REAL NOT NULL, data BLOB NOT NULL);
        CREATE UNIQUE INDEX IF NOT EXISTS rolls_key ON rolls (inst, step, t, grid);`);
      return db;
    } catch (error) {
      try { db?.close(); } catch { /* it was never open */ }
      if (again || ![CORRUPT, NOT_A_DATABASE].includes((error as { errcode?: number }).errcode ?? 0)) throw error;
      remove(file);
    }
  }
}

/** What a blob says first of each window with minutes: its place in the block, samples, bins, and the tracker's samples (0: it has none). */
const HEAD = 4;
const headBytes = (windows: number): number => (1 + windows * HEAD) * 8;
const sizeOf = (windows: number, bins: number, trackers: number): number => headBytes(windows) + bins * 12 + trackers * LT_LENGTH * 4;
/** A blob's parts: how many windows have minutes, what it says of each, then the bins, bids and asks of all of them, and their trackers. */
const partsOf = (buffer: ArrayBuffer, windows: number, bins: number) => {
  const at = headBytes(windows);
  return { count: new Float64Array(buffer, 0, 1), heads: new Float64Array(buffer, 8, windows * HEAD), bin: new Int32Array(buffer, at, bins),
    bid: new Float32Array(buffer, at + bins * 4, bins), ask: new Float32Array(buffer, at + bins * 8, bins), lt: new Float32Array(buffer, at + bins * 12) };
};

/** A block's windows as one blob. */
function pack(windows: readonly Column[]): Uint8Array {
  const seen = windows.map((column, place) => ({ column, place })).filter(({ column }) => column.n > 0);
  const bins = seen.reduce((sum, { column }) => sum + column.bins.length, 0), trackers = seen.filter(({ column }) => column.lt).length;
  const buffer = new ArrayBuffer(sizeOf(seen.length, bins, trackers)), to = partsOf(buffer, seen.length, bins);
  to.count[0] = seen.length;
  let at = 0, tracked = 0;
  for (const [i, { column, place }] of seen.entries()) {
    to.heads.set([place, column.n, column.bins.length, column.lt ? column.ltN! : 0], i * HEAD);
    to.bin.set(column.bins, at); to.bid.set(column.bid, at); to.ask.set(column.ask, at); at += column.bins.length;
    if (column.lt) to.lt.set(column.lt, LT_LENGTH * tracked++);
  }
  return new Uint8Array(buffer);
}

/** The windows of a blob, one for each place in the block (views of its memory), or null where it is not whole. */
function unpack(bytes: Uint8Array, block: number, stepMs: number): Column[] | null {
  const buffer = ownBuffer(bytes), places = BLOCK_MS / stepMs;
  const count = buffer.byteLength >= 8 && buffer.byteLength % 4 === 0 ? new Float64Array(buffer, 0, 1)[0]! : -1;
  if (!(Number.isInteger(count) && count >= 0 && count <= places) || buffer.byteLength < headBytes(count)) return null;
  const { heads } = partsOf(buffer, count, 0);
  let bins = 0, trackers = 0, before = -1;
  for (let i = 0; i < count; i++) {
    const place = heads[i * HEAD]!, n = heads[i * HEAD + 1]!, many = heads[i * HEAD + 2]!;
    if (!(Number.isInteger(place) && place > before && place < places && n > 0 && Number.isInteger(many) && many >= 0)) return null;
    before = place; bins += many; if (heads[i * HEAD + 3]! > 0) trackers++;
  }
  if (buffer.byteLength !== sizeOf(count, bins, trackers)) return null;
  const { bin, bid, ask, lt } = partsOf(buffer, count, bins), out = Array.from({ length: places }, (_, place) => emptyWindow(block + place * stepMs));
  for (let i = 0, at = 0, tracked = 0; i < count; i++) {
    const place = heads[i * HEAD]!, end = at + heads[i * HEAD + 2]!, ltN = heads[i * HEAD + 3]!;
    const column: Column = { t: block + place * stepMs, n: heads[i * HEAD + 1]!, bins: bin.subarray(at, end), bid: bid.subarray(at, end), ask: ask.subarray(at, end) };
    if (ltN > 0) { column.lt = lt.subarray(tracked * LT_LENGTH, ++tracked * LT_LENGTH); column.ltN = ltN; }
    out[place] = column; at = end;
  }
  return out;
}
