import test from 'node:test';
import assert from 'node:assert/strict';
import { AHEAD_LATEST_MS, AHEAD_LEAST_MS, AHEAD_PART_MS, AHEAD_QUIET_MS, AHEAD_REST_MS, AHEAD_SHARE, AHEAD_STILL_MS, BookAhead, aheadDraws, type AheadLook } from '../src/app/heatmap/ahead.ts';

/**
 * The order book's picture made ahead while the map draws another layer (heatmap/ahead.ts): when the map reads the book's columns and makes
 * their picture, so that the switch to the order book finds it.
 */

const HOUR = 3_600_000, T = Date.UTC(2026, 11, 30, 12);
/** A day's view that follows the market, on a page gone quiet long ago, with no picture yet. */
const look = (now: number, change: Partial<AheadLook> = {}): AheadLook => ({
  now, view: { t0: T + now - 23 * HOUR, t1: T + now + HOUR, p0: 90_000, p1: 100_000 }, follows: true, live: true, key: 'a,b|usd', fits: false, madeAt: -Infinity, quietMs: 60_000, ...change,
});

test('the picture is made once the view has stood still and the page\'s own requests are done, and not again while it fits', () => {
  const ahead = new BookAhead();
  assert.equal(ahead.due(look(0)), false, 'the view has just come');
  assert.equal(ahead.due(look(AHEAD_STILL_MS - 1)), false);
  assert.equal(ahead.due(look(AHEAD_STILL_MS, { quietMs: AHEAD_QUIET_MS - 1 })), false, 'the page still reads for itself');
  assert.equal(ahead.due(look(AHEAD_STILL_MS + 100)), true);
  // Its own reads end the quiet: it is carried through all the same.
  assert.equal(ahead.due(look(AHEAD_STILL_MS + 200, { quietMs: 0 })), true);
  assert.equal(ahead.due(look(3_000, { fits: true, madeAt: 2_900 })), false, 'made');
  for (let now = 3_500; now < 3_500 + AHEAD_LEAST_MS - 2_000; now += 500) assert.equal(ahead.due(look(now, { fits: true, madeAt: 2_900 })), false, `nothing on the clock (${now})`);
});

test('a page whose requests never drain has it made some seconds after the view came to rest', () => {
  const ahead = new BookAhead();
  ahead.due(look(0));
  assert.equal(ahead.due(look(AHEAD_LATEST_MS - 1, { quietMs: 0 })), false);
  assert.equal(ahead.due(look(AHEAD_LATEST_MS, { quietMs: 0 })), true);
});

test('a hand that moves the view starts the wait again, and ends one under way', () => {
  const ahead = new BookAhead(), at = (now: number, t0: number, p0 = 90_000) => look(now, { follows: false, live: false, view: { t0, t1: t0 + 24 * HOUR, p0, p1: p0 + 10_000 } });
  ahead.due(at(0, T));
  assert.equal(ahead.due(at(1_000, T)), true);
  assert.equal(ahead.due(at(1_100, T - HOUR)), false, 'dragged in time');
  assert.equal(ahead.due(at(1_700, T - HOUR)), false);
  assert.equal(ahead.due(at(1_100 + AHEAD_STILL_MS, T - HOUR)), true);
  assert.equal(ahead.due(at(2_000, T - HOUR, 90_500)), false, 'dragged in price');
  // Zoomed: the span is another.
  const wide = new BookAhead();
  wide.due(look(0));
  assert.equal(wide.due(look(1_000)), true);
  assert.equal(wide.due(look(1_100, { view: { t0: T - 40 * HOUR, t1: T + HOUR, p0: 90_000, p1: 100_000 } })), false);
});

test('a view that follows the market is still while the market moves it', () => {
  const ahead = new BookAhead();
  // Its edges move on with every look, and the span by a rounding.
  ahead.due(look(0));
  assert.equal(ahead.due(look(400, { view: { t0: T + 400 - 23 * HOUR + 0.0002, t1: T + 400 + HOUR, p0: 90_000, p1: 100_000 } })), false);
  assert.equal(ahead.due(look(AHEAD_STILL_MS)), true);
});

test('other books, units, colours or a new size: made again, once they have stood', () => {
  const ahead = new BookAhead();
  ahead.due(look(0));
  assert.equal(ahead.due(look(1_000)), true);
  assert.equal(ahead.due(look(1_100, { key: 'a,b,c|usd' })), false, 'a third book has come');
  assert.equal(ahead.due(look(1_100 + AHEAD_STILL_MS, { key: 'a,b,c|usd' })), true);
});

test('books that join one after another as the page opens do not put off the latest', () => {
  const ahead = new BookAhead();
  for (let now = 0, k = 1; now < AHEAD_LATEST_MS; now += 500, k++) assert.equal(ahead.due(look(now, { key: `${k} books`, quietMs: 0 })), false);
  assert.equal(ahead.due(look(AHEAD_LATEST_MS, { key: 'the last', quietMs: 0 })), true);
  // They go on joining: a picture every so often, and not one for each.
  const all: number[] = []; for (let now = AHEAD_LATEST_MS + 500; now <= 4 * AHEAD_LATEST_MS; now += 500) if (ahead.due(look(now, { key: `${now}`, quietMs: 0 }))) all.push(now); assert.deepEqual(all, [2, 3, 4].map(k => k * AHEAD_LATEST_MS));
  ahead.due(look(4 * AHEAD_LATEST_MS + 100, { key: 'the last', quietMs: 0 }));
  assert.equal(ahead.due(look(4 * AHEAD_LATEST_MS + 100 + AHEAD_STILL_MS, { key: 'the last', quietMs: 0 })), true);
});

test('a view that reaches the present has it made again as the market moves on; one in the past never', () => {
  const ahead = new BookAhead(), day = 24 * HOUR * AHEAD_SHARE;
  assert.ok(day > AHEAD_LEAST_MS);
  ahead.due(look(0));
  assert.equal(ahead.due(look(day, { fits: true, madeAt: 0 })), false);
  assert.equal(ahead.due(look(day + 1, { fits: true, madeAt: 0 })), true);
  assert.equal(ahead.due(look(day + 1, { fits: true, madeAt: 0, live: false })), false);
  // An hour's view: a minute at least, whatever its share.
  const hour = (now: number) => look(now, { fits: true, madeAt: 0, view: { t0: T + now - HOUR, t1: T + now + 60_000, p0: 90_000, p1: 100_000 } }), near = new BookAhead();
  near.due(hour(0));
  assert.equal(near.due(hour(AHEAD_LEAST_MS)), false);
  assert.equal(near.due(hour(Math.max(AHEAD_LEAST_MS, 61 * 60_000 * AHEAD_SHARE) + 1)), true);
});

test('after a read that failed it rests before the next try', () => {
  const ahead = new BookAhead();
  ahead.due(look(0));
  assert.equal(ahead.due(look(1_000)), true);
  ahead.failed(1_100);
  assert.equal(ahead.due(look(1_200)), false);
  assert.equal(ahead.due(look(1_100 + AHEAD_REST_MS + AHEAD_STILL_MS - 1)), false);
  assert.equal(ahead.due(look(1_100 + AHEAD_REST_MS + AHEAD_STILL_MS)), true);
});

test('with every column in the picture is made at once; of a part of them now and then, and only where something has come', () => {
  assert.equal(aheadDraws({ whole: true, some: true, news: true, since: 0 }), true);
  assert.equal(aheadDraws({ whole: false, some: false, news: true, since: Infinity }), false, 'nothing recorded is in: the live books alone are no picture');
  assert.equal(aheadDraws({ whole: false, some: true, news: true, since: Infinity }), true, 'the first books are in');
  assert.equal(aheadDraws({ whole: false, some: true, news: true, since: AHEAD_PART_MS - 1 }), false);
  assert.equal(aheadDraws({ whole: false, some: true, news: true, since: AHEAD_PART_MS }), true);
  assert.equal(aheadDraws({ whole: false, some: true, news: false, since: AHEAD_PART_MS }), false, 'the picture held is of all that has come');
});
