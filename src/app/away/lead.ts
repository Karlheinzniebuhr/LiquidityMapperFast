import type { AwayKind } from './api.ts';

/** The address a page is opened with by a message that was pressed, here or in Telegram. */
const LEADS = /^#ring-(argus|compass)$/;
/** How long a page that is still starting is asked again for what it is to show. */
const TRY_MS = 500, TRIES = 40;

/** What a pressed message asks this page for, or null; with `only`, that kind alone. It is taken out of the address: one press leads there once, and a page loaded again stays where it is. */
export function ledTo(only: AwayKind | null = null, at: Pick<Location, 'hash' | 'pathname' | 'search'> = location, past: Pick<History, 'state' | 'replaceState'> = history): AwayKind | null {
  const to = LEADS.exec(at.hash)?.[1] as AwayKind | undefined; if (!to || only !== null && to !== only) return null;
  past.replaceState(past.state, '', `${at.pathname}${at.search}`); return to;
}
/** Shows it as soon as the page can. */
export async function lead(show: () => Promise<boolean>, wait: (ms: number) => Promise<unknown> = ms => new Promise(done => { setTimeout(done, ms); })): Promise<void> {
  for (let left = TRIES; left > 0 && !await show(); left--) await wait(TRY_MS);
}
