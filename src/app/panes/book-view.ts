import { layoutMode } from '../device.ts';
import { t } from '../i18n.ts';

/**
 * The order book's views (2026-12-28), one key in its head from one to the next:
 *
 *   sides    Both sides: a row is a distance, bids and asks beside each other in it (book-sides.ts)
 *   price    By price: a scale of prices, the orders on its left, the totals on its right (ladder-pane.ts)
 *   summary  Summary: four stretches and the largest walls (book-summary.ts)
 *   venues   By exchange: a column for each exchange, or a book for each (ladder-pane.ts; `ladderMode` says which)
 *
 * The view is kept apart for a phone held upright, where the book has the screen to itself, and for the book beside the map (a phone held sideways, a
 * computer), where a scale of prices stands next to the map's own.
 */
export type BookView = 'sides' | 'price' | 'summary' | 'venues';
export const BOOK_VIEWS: readonly BookView[] = ['sides', 'price', 'summary', 'venues'];
export interface BookViews { upright: BookView; beside: BookView }
export const DEFAULT_BOOK_VIEWS: Readonly<BookViews> = Object.freeze({ upright: 'sides', beside: 'price' });
export type BookPlace = keyof BookViews;
/** Where the book stands now. */
export const bookPlace = (): BookPlace => layoutMode() === 'phone' ? 'upright' : 'beside';

/** From this width a column for each exchange can be read. */
export const VENUES_FROM = 400;
/** The views the picker shows, in its order: the default first. By exchange only where it can be read, or where it is what is on. */
export function offeredViews(place: BookPlace, width: number, now: BookView): BookView[] {
  const list: BookView[] = place === 'upright' ? ['sides', 'price', 'summary'] : ['price', 'sides', 'summary'];
  return (place === 'beside' && width >= VENUES_FROM) || now === 'venues' ? [...list, 'venues'] : list;
}

const isView = (x: unknown): x is BookView => (BOOK_VIEWS as readonly unknown[]).includes(x);
/**
 * The views of a save or a saved layout. One from before there were views says what it was set to in the settings, and keeps that: the exchanges' columns
 * or books where that was the mode, and the book by price, upright too, where any other of its choices was made there (lines, a change column, only the
 * orders or only the totals, one scale for all bars). A save that chose nothing gets the views a first visit gets.
 */
export function readBookViews(saved: unknown, old: { mode?: unknown; show?: unknown; curves?: unknown; pull?: unknown; length?: unknown } = {}): BookViews {
  const s = saved && typeof saved === 'object' ? saved as Partial<Record<BookPlace, unknown>> : null, d = DEFAULT_BOOK_VIEWS;
  if (s) return { upright: isView(s.upright) ? s.upright : d.upright, beside: isView(s.beside) ? s.beside : d.beside };
  if (old.mode === 'aggregated' || old.mode === 'single') return { upright: 'venues', beside: 'venues' };
  const chose = old.show === 'levels' || old.show === 'cumulative' || (typeof old.curves === 'number' && old.curves > 0) || (typeof old.pull === 'number' && old.pull > 0) || old.length === 'size';
  return { ...d, ...(chose ? { upright: 'price' as const } : {}) };
}

/** A view's name, and what it is good for in a few words. */
export const viewName = (view: BookView): string => view === 'sides' ? t('Both sides') : view === 'price' ? t('By price') : view === 'summary' ? t('Summary') : t('By exchange');
export const viewSays = (view: BookView): string => view === 'sides' ? t('Bids and asks at the same distance, side by side')
  : view === 'price' ? t('Every price on a scale, with the totals')
    : view === 'summary' ? t('Which side has more and the largest walls') : t('A column for each exchange');

/** The view's picture on its key (24 x 24, in the key's own colour). */
export const VIEW_MARK: Readonly<Record<BookView, string>> = {
  sides: '<path d="M12 3v18M10 6H5M14 6h7M10 11H2M14 11h4M10 16H6M14 16h6"/>',
  price: '<path d="M14 3v18M11.500 5H6M11.500 10H2M11.500 15H7M11.500 20H4M16.500 9l1.500-4 4-2M16.500 15l2 3 3.500 3"/>',
  summary: '<path d="M2 5h12M17 5h5M2 12h8M13 12h9M2 19h14M19 19h3"/>',
  venues: '<path d="M4 3v18M9.300 3v18M14.700 3v18M20 3v18" stroke-dasharray="3 3"/>',
};
