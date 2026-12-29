import { t } from '../i18n.ts';
import { el, setHidden } from '../dom.ts';
import { tableElement } from '../script/table.ts';
import type { ScriptTable } from '../script/protocol.ts';
import type { ScriptRow } from './scripts.ts';

/** What a script's keys do, here in the legend and beside its strip (scripts.ts). */
export interface ScriptKeys {
  /** What it shows, in the words at the top of its text or the page's own for one of its examples. */
  explain(at: HTMLElement, id: string): void; /** Its "?" as it stands (to read, or where nothing is written yet, to write), and the key of its table (shown, folded away, or to open where there is no room for one). */ dress(b: HTMLButtonElement, id: string): void; open(at: HTMLElement, id: string): void; remove(id: string): void;
  /** Fold its table away or show it; where the chart has no room for one, open it. */ table(at: HTMLElement, id: string): void; hasTable(id: string): boolean;
  /** The row the pointer is on: its lines light up on the chart; null when it leaves. */ light(id: string | null): void;
}
export function scriptKeys(id: string, name: string, keys: ScriptKeys, table: boolean): HTMLButtonElement[] {
  const key = (cls: string, tip: string, act: (at: HTMLElement) => void): HTMLButtonElement => { const b = el('button', { type: 'button', class: cls, ariaLabel: `${tip}: ${name}`, tip }); b.onclick = () => act(b); return b; };
  return [key('script-row-about', t('What this shows'), at => keys.explain(at, id)), key('script-row-open', t('Open this script to change it'), at => keys.open(at, id)), ...(table ? [key('script-row-table', '', at => keys.table(at, id))] : []), key('script-row-off', t('Remove'), () => keys.remove(id))];
}

/**
 * The person's own scripts in the legend: a row for each that draws over the price, as the lines have theirs, and under everything else the tables they
 * fill. The candles make room for the rows and none for the tables, which lie over the plot.
 */
export class ScriptRows {
  readonly root = el('div', { class: 'mc-lines mc-scripts', hidden: true }); readonly tables = el('div', { class: 'mc-tables', hidden: true });
  #built = ''; #values = new Map<string, HTMLElement>(); #filled = new Map<string, ScriptTable>();
  constructor(private keys: ScriptKeys) {}
  /** Where the row of a script is, for what opens beside it. */
  at(id: string): HTMLElement | null { return this.root.querySelector<HTMLElement>(`[data-script="${id}"]`); }
  say(all: readonly ScriptRow[], slim: boolean): void {
    const rows = all.filter(r => !r.strip), key = JSON.stringify([slim, rows.map(r => [r.id, r.name, r.colors, r.table !== null])]); setHidden(this.root, !rows.length);
    if (key !== this.#built) {
      this.#built = key; this.#values.clear(); this.root.replaceChildren(...rows.map(r => {
        const value = el('span', { class: 'mc-value' }), name = slim ? el('button', { type: 'button', class: 'mc-name', textContent: r.name, ariaLabel: `${t('Open this script to change it')}: ${r.name}` }) : el('span', { class: 'mc-name', textContent: r.name }); if (slim) name.onclick = () => this.keys.open(name, r.id);
        // On a phone the name opens the script; its table lies behind a key of its own.
        const tools = slim ? scriptKeys(r.id, r.name, this.keys, true).filter(b => r.table && b.classList.contains('script-row-table')) : scriptKeys(r.id, r.name, this.keys, r.table !== null);
        const row = el('div', { class: 'mc-line mc-own-line' }, ...r.colors.map(marked), name, value, ...(tools.length ? [el('span', { class: 'script-row-tool mc-tools' }, ...tools)] : [])); row.dataset.script = r.id;
        row.onpointerenter = e => { if (e.pointerType !== 'touch') this.keys.light(r.id); }; row.onpointerleave = () => this.keys.light(null); this.#values.set(r.id, value); return row;
      }));
    }
    for (const b of this.root.querySelectorAll<HTMLButtonElement>('.script-row-about, .script-row-table')) this.keys.dress(b, b.closest<HTMLElement>('[data-script]')!.dataset.script!);
    for (const r of rows) { const at = this.#values.get(r.id)!; if (at.textContent !== r.value) at.textContent = r.value; at.classList.toggle('error', r.state === 'error'); at.classList.toggle('runs', r.state === 'runs'); }
    this.#fill(slim ? [] : all.filter(r => r.table !== null && !r.folded));
  }
  #fill(rows: readonly ScriptRow[]): void {
    if (rows.length === this.#filled.size && rows.every(r => this.#filled.get(r.id) === r.table)) return; this.#filled = new Map(rows.map(r => [r.id, r.table!])); setHidden(this.tables, !rows.length);
    this.tables.replaceChildren(...rows.map(r => el('div', { class: 'mc-table' }, el('b', { textContent: r.name }), tableElement(r.table!))));
  }
}
const marked = (color: string): HTMLElement => { const k = el('span', { class: 'mc-key' }); k.style.setProperty('--key', color); return k; };
