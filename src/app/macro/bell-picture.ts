import { lone } from '../ui/lone.ts';
import { svg } from './meter.ts';

/** The bell of the page's keys (draw/bar.ts), on their grid of 24; its middle is at 12, 13.4. */
export const BELL_BODY = 'M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15z', BELL_CLAPPER = 'M10 20a2 2 0 0 0 4 0', BELL_STROKE = 'M4 4.5l16 17.5';
/** It as a picture beside words: hollow, or full where the key it is on is pressed (macro.css). */
export const bellPicture = (): Node => svg('svg', { class: 'mc-bell-pic', viewBox: '2 2 20 22', 'aria-hidden': 'true' }, svg('path', { d: BELL_BODY }), svg('path', { class: 'mc-bell-clap', d: BELL_CLAPPER })) as unknown as Node;
/** It alone on a key, `size` pixels for the 24 of its grid: full where the key is on; off, hollow, and struck through where the key turns the bell itself on and off. Called again, it changes the drawing. */
export const bellKey = <T extends HTMLElement>(key: T, on: boolean, size: number, turns = false): T => lone(key, `<g transform="translate(0 -1.5)"><path d="${BELL_BODY}"${on ? ' fill="black"' : ''}/><path d="${BELL_CLAPPER}"/>${turns && !on ? `<path d="${BELL_STROKE}"/>` : ''}</g>`, size, turns ? 1.9 : 2.4);
