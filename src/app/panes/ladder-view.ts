import { rowAtY } from './ladder-zoom.ts';

/**
 * The rows of the order book as they are on the canvas, the same for every book of one drawing: what the painting lays out from and what the pointer is
 * read against. Bins are counted in the grouping (`bin0 + bin` is a price row's own index); row 0 is the top one.
 */
export interface View {
  readonly step: number;
  readonly mark: number;
  readonly bin0: number;
  readonly nBins: number;
  /** The live price's bin, the top row's, and how many rows there are; the rows in view that the grouping has, lowest and highest. */
  readonly markBin: number;
  readonly top: number;
  readonly rows: number;
  readonly lo: number;
  readonly hi: number;
  /** Where the rows start and end (px), row 0's top (a cut row starts above `head`), a row's height, and the live price's height. */
  readonly head: number;
  readonly yEnd: number;
  readonly y0: number;
  readonly rowH: number;
  readonly ym: number;
}

/** Row `r`'s top, on a whole pixel. */
export const rowTop = (v: Pick<View, 'y0' | 'rowH'>, r: number): number => Math.round(v.y0 + r * v.rowH);
/** A bin's row on the canvas: its top and its height. */
export function rowBox(v: Pick<View, 'y0' | 'rowH' | 'top'>, bin: number): { y: number; h: number } { const r = v.top - bin, y = rowTop(v, r); return { y, h: rowTop(v, r + 1) - y }; }
/** The bin of the row at height `y`. */
export const binAt = (v: Pick<View, 'y0' | 'rowH' | 'top'>, y: number): number => v.top - rowAtY(y, v.y0, v.rowH);
/** The lowest price of a bin's row. */
export const lowOf = (v: Pick<View, 'bin0' | 'step'>, bin: number): number => (v.bin0 + bin) * v.step;
/** The height of a price. */
export const heightOf = (v: Pick<View, 'ym' | 'mark' | 'step' | 'rowH'>, price: number): number => v.ym - (price - v.mark) / v.step * v.rowH;

/**
 * Where the live price's own row is parted: what is asked in it above the price, what is bid below. Kept a few pixels inside the row, so neither part
 * is ever too thin to see or to point at.
 */
export function splitOf(v: Pick<View, 'y0' | 'rowH' | 'top' | 'markBin' | 'ym'>): number {
  const { y, h } = rowBox(v, v.markBin), least = Math.min(6, Math.floor(h / 2));
  return Math.max(y + least, Math.min(y + h - least, Math.round(v.ym)));
}
/** Whether height `y` in a bin's row is among the asks: above the price in the price's own row. */
export const askAt = (v: Pick<View, 'y0' | 'rowH' | 'top' | 'markBin' | 'ym'>, bin: number, y: number): boolean => bin > v.markBin || (bin === v.markBin && y < splitOf(v));
/** The part of a bin's row that a side has: the whole row, or its half of the price's own. */
export function sideBox(v: Pick<View, 'y0' | 'rowH' | 'top' | 'markBin' | 'ym'>, bin: number, ask: boolean): { y: number; h: number } {
  const box = rowBox(v, bin);
  if (bin !== v.markBin) return box;
  const split = splitOf(v);
  return ask ? { y: box.y, h: split - box.y } : { y: split, h: box.y + box.h - split };
}
