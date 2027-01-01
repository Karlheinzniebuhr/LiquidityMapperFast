import type { Section } from './guide/content.ts';

/**
 * The door to parts of the page that not every edition of it has. What they are is said in `closed/index.ts` and nowhere else: shared code asks
 * `closed.<field>` there, goes without where a field is not filled, and imports nothing else from that folder (nor does it have to know).
 * A field is a place in the page where something can be added, named after the place.
 */
export interface ClosedParts {
  /** Sections of the guide (`guide/content.ts`) besides its own. */
  readonly guide?: () => Promise<readonly Section[]>;
}
