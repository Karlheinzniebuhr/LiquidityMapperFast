import type { Bounds } from '../view.ts';

/**
 * The order book's picture, made ahead while the map draws another layer (Karl, 2026-12-30: going from the liquidation levels to the order
 * book took more than ten seconds). Until then the map read nothing of the recorded books under another layer, so the switch began with
 * every column of the view (25 MB of them from the page's own server) and drew once they were in. Now the map reads them and makes the
 * picture once at a quiet moment, and the switch draws it in its next frame; from there on it is refreshed as always.
 *
 * Quiet: the view has stood still for a moment and the page's own requests have drained (quiet.ts), so nothing on screen waits for it. A
 * page whose requests never drain has it made some seconds after the view came to rest. It is made again when the view leaves it, when
 * other books, units, colours or a new size are drawn, when history lands, and, for a view that follows the market, each time that has moved
 * on by a small part of the view, so that the picture is never missing more than a strip at its right edge. Nothing else runs on the clock.
 */

/** The view has stood still this long: a drag or a zoom under way is not followed. */
export const AHEAD_STILL_MS = 700;
/** And the page's own requests have been done this long, or the view has stood still for `AHEAD_LATEST_MS`. */
export const AHEAD_QUIET_MS = 1_000;
export const AHEAD_LATEST_MS = 8_000;
/** A view that reaches the present: the picture is made again once the market has moved on by this share of the view, a minute at least. */
export const AHEAD_SHARE = 1 / 100;
export const AHEAD_LEAST_MS = 60_000;
/**
 * With every column in, the picture is made at once. While some are still on their way (a server under load, books that join late), one of
 * what has come is made at most this often, so that a switch meanwhile finds most of it.
 */
export const AHEAD_PART_MS = 5_000;
/** After a read that failed. */
export const AHEAD_REST_MS = 30_000;

/** What the map sees at a frame. */
export interface AheadLook {
  now: number;
  view: Bounds;
  /** The view moves on by itself with the market: only a hand's change of it counts as a move. */
  follows: boolean;
  /** The view reaches the present. */
  live: boolean;
  /** What the picture depends on besides the view: books, units, colours, size, and what has come of the columns. */
  key: string;
  /** The picture held covers the view, is of this key and was made with every column in. */
  fits: boolean;
  /** When the picture held was asked for. */
  madeAt: number;
  /** Since the page's own last request settled (quiet.ts `quietMs`). */
  quietMs: number;
}

/**
 * Whether to make the picture now, the map being about it (`BookAhead.due`): `whole`, every column is in; `some`, any is; `news`, the picture
 * held is not of what has come; `since`, how long ago it was asked for.
 */
export const aheadDraws = (state: { whole: boolean; some: boolean; news: boolean; since: number }): boolean =>
  state.whole || (state.some && state.news && state.since >= AHEAD_PART_MS);

export class BookAhead {
  #view: Bounds = { t0: NaN, t1: NaN, p0: NaN, p1: NaN };
  #key = '';
  /** Since when the view has stood still, and since when the key has been this one. */
  #since = 0; #keyed = 0;
  /** Since when the key has kept changing: for a book that never rests, one picture every `AHEAD_LATEST_MS`. */
  #restless = 0;
  /** Under way: it is carried through, its own reads do not make the page restless. */
  #begun = false;

  /** Whether the book's columns are to be read, and its picture made once they are in, at this frame. */
  due(look: AheadLook): boolean {
    const v = look.view, was = this.#view, span = v.t1 - v.t0;
    // A following view's edges move a little every frame and its span only by rounding.
    const moved = !(Math.abs(span - (was.t1 - was.t0)) < 1) || (!look.follows && v.t0 !== was.t0) || v.p0 !== was.p0 || v.p1 !== was.p1;
    this.#view = { t0: v.t0, t1: v.t1, p0: v.p0, p1: v.p1 };
    if (moved) { this.#since = look.now; this.#begun = false; }
    // The books join one after another when the page opens, and the long history comes a file at a time: each is waited out, so that one picture
    // is made of them, but they do not put off the latest.
    if (look.key !== this.#key) { if (look.now - this.#keyed >= AHEAD_STILL_MS) this.#restless = look.now; this.#key = look.key; this.#keyed = look.now; this.#begun = false; }
    if (look.fits && !(look.live && look.now - look.madeAt > Math.max(AHEAD_LEAST_MS, span * AHEAD_SHARE))) { this.#begun = false; return false; }
    const still = look.now - this.#since;
    if (!this.#begun && still >= AHEAD_STILL_MS) {
      const late = look.now - this.#restless >= AHEAD_LATEST_MS;
      this.#begun = (late || look.now - this.#keyed >= AHEAD_STILL_MS) && (look.quietMs >= AHEAD_QUIET_MS || still >= AHEAD_LATEST_MS);
      if (this.#begun && late) this.#restless = look.now;
    }
    return this.#begun;
  }

  /** A read failed: the next try comes after a rest. */
  failed(now: number): void { this.#since = now + AHEAD_REST_MS; this.#begun = false; }
}
