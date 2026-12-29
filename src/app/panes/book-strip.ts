import { el, setHidden, setWords } from '../dom.ts';
import { t } from '../i18n.ts';
import { openMenu } from '../menu.ts';
import { venueMark } from '../venue-marks.ts';
import { venueLabel } from '../venues.ts';
import { CROSS, lone } from '../ui/lone.ts';

/**
 * The exchanges of the order book as keys (2026-12-28): each by its mark and its part of what waits within 1 % of the price, the largest first. A press
 * shows that exchange's book alone, and the key says its name and how to leave it; the same press again shows them all. What does not fit is behind the
 * last key.
 */
export interface VenueShare { id: string; share: number }
/** How many keys of `each` px (and `gap` between them) fit `w` px where there are `n`; one place is the last key's when not all fit. `named`: how much wider the chosen one is. */
export function keysThatFit(w: number, n: number, each: number, gap: number, named = 0): number {
  const fit = Math.max(1, Math.floor((w - named + gap) / (each + gap)));
  return fit >= n ? n : Math.max(1, fit - 1);
}
/** An exchange's part as its key says it. */
export const partText = (share: number): string => share > 0 && share < 0.01 ? '<1%' : `${Math.round(share * 100)}%`;
/** How long the keys keep their order while the exchanges stay the same, so that none moves away under a finger. */
const HOLD_MS = 60_000;

export class VenueStrip {
  readonly root = el('div', { class: 'book-strip', role: 'group', ariaLabel: t('Exchanges'), hidden: true });
  #keys = new Map<string, { key: HTMLButtonElement; part: HTMLElement; bar: HTMLElement }>();
  readonly #more = el('button', { type: 'button', class: 'book-chip more', ariaHasPopup: 'menu' });
  #order: { key: string; ids: string[]; at: number } = { key: '', ids: [], at: -Infinity };
  #shape = '';
  #list: readonly VenueShare[] = [];
  #chosen: string | null = null;
  constructor(private readonly o: { choose(id: string | null): void; point(id: string | null): void }) {
    this.#more.onclick = () => openMenu(this.#more, [{ id: '', label: t('All exchanges') }, ...this.#order.ids.map(id => ({ id, label: `${venueLabel(id)} ${id.split(':').slice(1).join(':')} · ${partText(this.#list.find(q => q.id === id)?.share ?? 0)}` }))], this.#chosen ?? '', { onPreview: () => {}, onSelect: id => this.o.choose(id || null) }, 'right', { title: t('Exchanges') });
  }
  /** The exchanges now and the one chosen, in `width` px (`finger`: keys a finger can hit); no list hides the strip. */
  show(list: readonly VenueShare[] | null, chosen: string | null, width: number, finger: boolean): void {
    setHidden(this.root, !list || !list.length); if (!list?.length) return;
    this.#list = list; this.#chosen = chosen;
    const key = list.map(q => q.id).sort().join(), now = Date.now();
    if (key !== this.#order.key || (now - this.#order.at > HOLD_MS && !this.root.matches(':hover'))) this.#order = { key, ids: [...list].sort((a, b) => b.share - a.share).map(q => q.id), at: now };
    const each = finger ? 50 : 44, gap = 4, n = keysThatFit(width - 16, list.length, each, gap, chosen ? 76 : 0), ids = this.#order.ids.slice(0, n);
    if (chosen && !ids.includes(chosen)) ids[ids.length - 1] = chosen;
    const shape = `${ids.join()}|${chosen ?? ''}|${finger ? 1 : 0}|${list.length - ids.length}`;
    if (shape !== this.#shape) {
      this.#shape = shape; this.root.classList.toggle('finger', finger);
      this.#more.textContent = `+${list.length - ids.length}`; this.#more.ariaLabel = t('All exchanges');
      this.root.replaceChildren(...ids.map(id => this.#keyOf(id, id === chosen)), ...(ids.length < list.length ? [this.#more] : []));
    }
    for (const id of ids) { const k = this.#keys.get(id)!, share = list.find(q => q.id === id)?.share ?? 0, text = partText(share); if (k.part.textContent !== text) { setWords(k.part, text); k.bar.style.width = `${Math.round(share * 100)}%`; } }
  }
  #keyOf(id: string, on: boolean): HTMLElement {
    let held = this.#keys.get(id);
    if (!held) {
      const part = el('span', { class: 'part' }), bar = el('i', { class: 'share', ariaHidden: 'true' }), key = el('button', { type: 'button', class: 'book-chip' }, venueMark(id, 14), el('b', { textContent: venueLabel(id) }), part, lone(el('i', { class: 'x', ariaHidden: 'true' }), CROSS, 12, 2.2), bar);
      key.onclick = () => this.o.choose(this.#chosen === id ? null : id);
      key.onpointerenter = e => { if (e.pointerType !== 'touch') this.o.point(id); }; key.onpointerleave = () => this.o.point(null);
      this.#keys.set(id, held = { key, part, bar });
    }
    held.key.classList.toggle('on', on); held.key.ariaPressed = String(on);
    const name = `${venueLabel(id)} ${id.split(':').slice(1).join(':')}`; held.key.ariaLabel = name; held.key.dataset.tip = on ? t('{name} only. Press again for all exchanges.', { name }) : t('{name}: press to see only its book', { name });
    return held.key;
  }
}
