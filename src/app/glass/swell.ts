/**
 * The swells that cross the Design Studio over a view without trades (asked for on 26 December 2026). Over the live page the great rings on the sheet
 * behind the Studio are its large orders (sheet-waves.ts). The Macro view has none to show, so its waves come from out of sight: each is a ring round a
 * place well beyond the window's edge, of which only a long shallow arc is ever seen. It rolls in there, crosses the window and the Studio with it, and
 * leaves on the other side. The next comes from another side, after a pause of another length. A swell stands for nothing and looks it: one cool light,
 * in neither side's colour.
 *
 * There is one sea for all that shows it: the sheet, the Studio's own surface and its small picture of the view (swell-light.ts) ask the same one, so a
 * wave goes from one to the next as if it ran below them all.
 *
 * It is no less calm than the rings. What draws the eye off the settings is how often a place changes while waves pass it (sheet-waves.ts): about once
 * in five seconds, here too. And a swell is longer than a ring and comes up out of sight. Most of the time there is one on the window; now and then two
 * meet, and now and then there is none for a while. (Every 11 to 24 seconds, as first tried, two were there half of the time, and it was never still.)
 */

type Range = readonly [number, number];

/** From one swell to the next (ms), and how many are under way at most. */
export const GAP_MS: Range = [14_000, 36_000], MAX_SWELLS = 2;
/** Its crest's half width (CSS px) on a window 1080 high, and the pace (CSS px a second) of one `LONG` wide: a longer one runs faster, as on deep water. */
export const HALF: Range = [115, 165], SWELL_PACE = 72;
const LONG = 110;
/** How high it stands where it comes in, and how far beyond the window's edge its middle lies, in the window's diagonal: near enough for an arc, too far for a ring. */
export const HEIGHT: Range = [0.6, 0.7], AWAY: Range = [0.1, 0.5];
/** It sets out this many half widths outside the window, and is gone this many after its crest has left, easing away over the last ones. */
const LEAD = 1.7, TAIL = 4.2, EASE = 3, RISE_MS = 2_400;
/** It thins as it spreads, by about a third on its way across (this share of the diagonal added to how far it has run). */
const KEEP = 0.4;

/** Its light on a dark page, and on a light one, where nothing is brighter than the page, the shade on both sides of a crest left clear. */
export const TONE = [0.6, 0.8, 1] as const, SHADE = [0.4, 0.53, 0.74] as const;
/** How far its light reaches before its crest and behind it, in half widths. */
export const AHEAD = 3.6, BEHIND = 8.2;

/**
 * Which drawing of the swells a frame at `at` (the time the browser gives the frame) belongs to: one in 40 ms, in which a crest 280 px wide moves on by 3.
 * All that shows them draws in the same frame, so the window is put together once for a wave and not once for each canvas.
 */
export const beat = (at: number): number => Math.floor(at / 40);

/**
 * One swell. `turn`: the direction it comes from, in turns clockwise from the right, round the window as round a clock face stretched to its shape. The ring
 * is drawn round (x, y), CSS px of the window; it has run `from` px as it sets out and `to` once it is gone, and `near` where it comes in; `keep`: how it thins.
 */
export interface Swell { turn: number; x: number; y: number; near: number; from: number; to: number; pace: number; width: number; amp: number; keep: number; at: number }
/** A swell now: how far its ring has run, how wide its crest is (half of it) and how high it stands. */
export interface SwellNow { readonly x: number; readonly y: number; readonly reach: number; readonly width: number; readonly amp: number }

/** The swell that comes from `turn` over a window `w` by `h` (pure: `random` gives its numbers, each 0 to 1). */
export function swellFrom(turn: number, w: number, h: number, at: number, random: () => number): Swell {
  const pick = ([a, b]: Range): number => a + (b - a) * random(), diagonal = Math.hypot(w, h), unit = Math.max(0.5, h / 1080), angle = 2 * Math.PI * turn;
  // From the middle of the window out to where that direction crosses its edge, and on from there.
  const ux = Math.cos(angle), uy = Math.sin(angle), k = 1 / Math.max(Math.abs(ux), Math.abs(uy)), ex = ux * k * w / 2, ey = uy * k * h / 2;
  const on = 1 + pick(AWAY) * diagonal / Math.hypot(ex, ey), x = w / 2 + ex * on, y = h / 2 + ey * on, width = pick(HALF) * unit;
  const near = Math.hypot(Math.max(0, -x, x - w), Math.max(0, -y, y - h)), far = Math.hypot(Math.max(x, w - x), Math.max(y, h - y));
  return { turn, x, y, near, from: near - LEAD * width, to: far + TAIL * width, pace: SWELL_PACE * unit * Math.sqrt(width / unit / LONG), width, amp: pick(HEIGHT), keep: KEEP * diagonal, at };
}

const ease = (v: number): number => { const x = Math.min(1, Math.max(0, v)); return x * x * (3 - 2 * x); };

/** A swell as it is at `now`, or null once it is gone (pure). It comes up while it is still out of sight. */
export function swellAt(s: Swell, now: number): SwellNow | null {
  const age = Math.max(0, now - s.at), reach = s.from + s.pace * age / 1000;
  if (reach >= s.to) return null;
  const thin = Math.sqrt((s.near + s.keep) / (Math.max(s.near, reach) + s.keep));
  return { x: s.x, y: s.y, reach, width: s.width, amp: s.amp * thin * ease(age / RISE_MS) * ease((s.to - reach) / (EASE * s.width)) };
}

export interface Sea {
  /** The swells under way at `now` (ms, performance.now()), the next one with them if it is due. */
  at(now: number): readonly SwellNow[];
  /** How long until the next one sets out (ms); 0 while one is under way. */
  wait(now: number): number;
  /** Every swell is gone at once, and the next comes as after opening. */
  still(): void;
}

/** The sea over a window of `size`. Two swells running come at least a quarter of a turn from each other, so never from the same side, and two pauses running differ by 5.5 seconds or more. */
export function createSea(size: () => { w: number; h: number }, random: () => number = Math.random): Sea {
  const other = (last: number): number => (last + 0.25 + 0.5 * random()) % 1;
  let swells: Swell[] = [], due = -Infinity, turn = random(), pause = random();
  return {
    at(now) {
      swells = swells.filter(s => swellAt(s, now) !== null);
      if (now >= due && swells.length < MAX_SWELLS) {
        const { w, h } = size();
        swells.push(swellFrom(turn, Math.max(1, w), Math.max(1, h), now, random));
        due = now + GAP_MS[0] + (GAP_MS[1] - GAP_MS[0]) * pause;
        turn = other(turn); pause = other(pause);
      }
      return swells.map(s => swellAt(s, now)!);
    },
    wait: now => (swells.length ? 0 : Math.max(0, due - now)),
    still() { swells = []; due = -Infinity; },
  };
}

/** With reduced motion nothing rolls: one swell lies still across a picture `w` by `h`, so that the glass on trial shows what it does with its light. */
export function stillSwell(w: number, h: number): SwellNow {
  return { x: -0.6 * w, y: 1.4 * h, reach: Math.hypot(1.1 * w, 0.9 * h), width: Math.max(60, 0.18 * w), amp: 0.5 };
}

/** Whether any of a swell's light lies over a box (pure). */
export function crosses(s: SwellNow, x: number, y: number, w: number, h: number): boolean {
  const near = Math.hypot(Math.max(0, x - s.x, s.x - x - w), Math.max(0, y - s.y, s.y - y - h));
  const far = Math.hypot(Math.max(Math.abs(x - s.x), Math.abs(x + w - s.x)), Math.max(Math.abs(y - s.y), Math.abs(y + h - s.y)));
  return s.amp > 0.002 && s.reach + AHEAD * s.width > near && s.reach - BEHIND * s.width < far;
}
