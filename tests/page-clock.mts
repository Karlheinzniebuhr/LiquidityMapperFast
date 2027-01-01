import type { TestContext } from 'node:test';

/** A page's timers and its clock in a test's hand. `awake`: time goes by and whatever comes due runs when it does; `busy`: the page is at work that long, and it runs when the work is done. */
export function pageClock(t: TestContext): { awake(ms: number): void; busy(ms: number): void } {
  let now = 0; t.mock.timers.enable({ apis: ['setTimeout'] }); t.mock.method(performance, 'now', () => now);
  const busy = (ms: number): void => { now += ms; t.mock.timers.tick(ms); };
  return { busy, awake: ms => { if (ms === 0) busy(0); for (let i = 0; i < ms; i++) busy(1); } };
}
