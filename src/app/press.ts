/** A timer is late by a frame as a rule: that much is still time in which the page was awake. One late by `WORK_MS` was held up by work. */
const FRAME_MS = 16, WORK_MS = 50;
/** How long a page has to be awake after such work before a wait is over: what the hand did meanwhile is heard 60 to 80 ms behind it (Chrome, 2026-12-31). */
const HEARD_MS = 100;

/**
 * Runs `act` once the page has been awake for `ms`; the answer stops it. What a finger means by how long it stays is timed by this, never by a
 * timer of its own: a page at work hears of the lift only when the work is done, while a timer that came due meanwhile runs at once. A short tap
 * counted as a hold that way: the hint opened, and the key was not pressed. So the time is taken in eighths (of a frame at least), each begun when
 * the one before is over, and one that lasted much longer than it should counts no more than a frame above it: work of whatever length is never the
 * wait's end, and the lift behind it is heard in the rest. Whoever waits by this lets the finger's own times (`timeStamp`) have the last word when it
 * goes on or lifts: a page that hears of that later still showed a hold too early, and one at work all the while shows it only then.
 */
export function onceAwakeFor(ms: number, act: () => void): () => void {
  let left = ms, last = performance.now(), timer: ReturnType<typeof setTimeout>;
  const count = (): void => {
    const part = Math.min(left, Math.max(ms / 8, FRAME_MS));
    timer = setTimeout(() => {
      const now = performance.now(), took = now - last; last = now; left -= Math.min(took, part + FRAME_MS);
      if (ms > 0 && took > part + WORK_MS) left = Math.max(left, HEARD_MS);
      if (left > 0) count(); else act();
    }, part);
  };
  count();
  return () => { clearTimeout(timer); };
}

/**
 * The press under way on the page, for what changes a bar, a sheet or a panel by itself: a part of the membership that arrives, a figure read again.
 * A key taken out of the page and put back between down and up gets no click (2026-12-31: a mouse lost it on every key of the bar at the moment Pro's
 * part came, while a finger's was still sent), and one that moves away meanwhile is missed. Such a change waits here until the press is over and answered.
 */

/** How long after the lift its click may still come: a touch screen sends it as an event of its own. */
const CLICK_WITHIN_MS = 400;

export class Press {
  /** What is down, by its id: a mouse, a pen, a finger or several. */
  readonly #down = new Map<number, string>();
  /** One of them has lifted, with its click awaited or being answered. How to wait no longer. */
  #click: (() => void) | null = null;
  readonly #waiting = new Set<() => void>();

  constructor(page: EventTarget) {
    const on = (type: string, then: (event: PointerEvent) => void): void => { page.addEventListener(type, event => { then(event as PointerEvent); }, { capture: true, passive: true }); };
    // The first of its kind to go down says that no other of that kind is down any more.
    on('pointerdown', event => { if (event.isPrimary) this.#gone(event.pointerType); this.#down.set(event.pointerId, event.pointerType); });
    on('pointerup', event => { if (this.#down.delete(event.pointerId)) this.#await(CLICK_WITHIN_MS); });
    // Of one taken for scrolling comes no click; one awaited of another hand is awaited on.
    on('pointercancel', event => { if (this.#down.delete(event.pointerId) && !this.#click) this.#await(0); });
    // The click of a press that has lifted; the keyboard's (it counts no clicks) is none.
    on('click', event => { if (this.#click && event.detail !== 0) this.#await(0); });
    // A button let go where the page is not told of it (over a dropdown's own list): the mouse comes back with none held, or the window is left.
    on('pointermove', event => { if (event.buttons === 0 && this.#down.size > 0 && this.#gone(event.pointerType) && !this.#click) this.#await(0); });
    for (const type of ['blur', 'pagehide']) on(type, event => { if (event.target !== page || !this.#down.size) return; this.#down.clear(); this.#await(CLICK_WITHIN_MS); });
  }

  /** Runs `act` now, or with a press under way once that is over; given again meanwhile, it still runs once. */
  whenOver(act: () => void): void { if (!this.#down.size && !this.#click) act(); else this.#waiting.add(act); }

  /** Whether any of a kind was down, which none is any more. */
  #gone(kind: string): boolean { let any = false; for (const [id, of] of this.#down) if (of === kind) { this.#down.delete(id); any = true; } return any; }

  /** Awaits a click for so long from now on; what waits here runs behind it, once nothing is down. */
  #await(within: number): void {
    this.#click?.();
    this.#click = onceAwakeFor(within, () => {
      this.#click = null; if (this.#down.size) return;
      const acts = [...this.#waiting]; this.#waiting.clear();
      for (const act of acts) act();
    });
  }
}
