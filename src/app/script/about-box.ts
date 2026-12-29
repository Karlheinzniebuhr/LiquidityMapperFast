import { t } from '../i18n.ts';
import { el } from '../dom.ts';
import { setTip } from '../tip.ts';
import { button, closePanel, note, togglePanel, type Panel } from '../ui.ts';
import { explain } from '../help.ts';
import { price } from '../format.ts';
import { wordsOf } from './about.ts';
import { paragraphsOf } from './note.ts';
import { MAX_SOURCE_CHARS, type ScriptRecord } from './records.ts';

/**
 * What a script's "?" opens: what the script shows, in the words its owner wrote at the top of its text or in the page's own for one of its examples,
 * and the place to write them. A press elsewhere or Escape closes the box and keeps what was being written for the next time; Cancel lets it go.
 */
export interface NotesHost {
  scriptOf(id: string): ScriptRecord | null;
  /** Write a script's explanation at the top of its text: `long` where the text would grow past what is kept, `refused` where the browser keeps nothing. */
  writeNote(id: string, words: string): 'kept' | 'long' | 'refused';
}
/** What was being written, by script; and the scripts whose words are being changed rather than read. */
const begun = new Map<string, string>(), writing = new Set<string>();

/** A script's "?" says what a press does: read, or where nothing is written yet, write (it stands back then, and in the same place). */
export function dressAbout(b: HTMLButtonElement, r: Pick<ScriptRecord, 'id' | 'name' | 'source'>): void {
  const w = wordsOf(r), empty = !w.own && !w.page, topic = w.title, label = empty ? t('Add an explanation: {topic}', { topic }) : t('Explain: {topic}', { topic }); if (b.getAttribute('aria-label') === label) return;
  b.setAttribute('aria-label', label); setTip(b, empty ? t('Add an explanation: what it shows, and how to read it') : t('What is this? {topic}', { topic })); b.classList.toggle('empty', empty);
}

/** The box in a panel of its own beside `anchor`, or closed where it is the one open there. */
export function toggleAbout(anchor: HTMLElement, id: string, host: NotesHost): void {
  const r = host.scriptOf(id); if (!r) return; let panel: Panel | null = null;
  const build = (_tools: HTMLElement, body: HTMLElement): void => fillAbout(body, id, host, () => panel?.render(build), () => closePanel());
  panel = togglePanel(anchor, { title: wordsOf(r).title, width: 340, align: 'left' }, build); panel?.body.querySelector<HTMLElement>('.script-note')?.focus();
}

/** Fill `body` with it. `again`: it is to be built once more; `close`: it is done with. */
export function fillAbout(body: HTMLElement, id: string, host: NotesHost, again: () => void, close: () => void): void {
  const r = host.scriptOf(id); if (!r) return; const w = wordsOf(r); body.classList.add('help-body');
  if (writing.has(id) || (!w.own && !w.page)) { write(body, r, w.own ?? '', host, again, close); return; }
  if (w.own) {
    const [lead = '', ...rest] = paragraphsOf(w.own, r.name); body.append(el('p', { class: 'lead script-said', textContent: lead }), ...rest.map(p => { const q = note(p); q.classList.add('script-said'); return q; }));
    // The page's own words about the example it began as, under the person's.
    if (w.page) { const more = el('div'); explain(more, w.page); body.append(el('details', { class: 'script-origin' }, el('summary', { textContent: t('About the original example') }), more)); }
  } else explain(body, w.page!);
  const edit = button(w.own ? t('Edit') : t('Write your own'), () => { writing.add(id); again(); body.querySelector<HTMLElement>('.script-note')?.focus(); }, w.own ? t('Change this explanation') : t('Explain this script in your own words'), 'more'); edit.dataset.focus = 'about-edit'; body.append(edit);
}
function write(body: HTMLElement, r: ScriptRecord, had: string, host: NotesHost, again: () => void, close: () => void): void {
  const text = el('textarea', { class: 'script-note', rows: 4, spellcheck: true, ariaLabel: t('Explanation'), placeholder: t('What does it show, and how do you read it?'), value: begun.get(r.id) ?? had }), said = el('p', { class: 'panel-note layout-message error', hidden: true });
  // As tall as what is in it: the rule in the stylesheet says how tall at most.
  const fit = (): void => { text.style.height = 'auto'; text.style.height = `${text.scrollHeight + 2}px`; }, leave = (): void => { begun.delete(r.id); writing.delete(r.id); };
  const save = (): void => {
    const done = host.writeNote(r.id, text.value); if (done !== 'kept') { said.textContent = done === 'long' ? t('This explanation makes the script too long. A script can be up to {n} characters.', { n: price(MAX_SOURCE_CHARS, 1) }) : t('This browser did not let the page keep it.'); said.hidden = false; return; }
    leave(); const now = host.scriptOf(r.id), w = now && wordsOf(now); if (w && (w.own || w.page)) again(); else close();
  };
  text.oninput = () => { if (text.value === had) begun.delete(r.id); else begun.set(r.id, text.value); fit(); };
  text.onkeydown = e => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) { e.preventDefault(); save(); } else if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); close(); } }; text.dataset.escape = '';
  const cancel = (): void => { leave(); const w = wordsOf(r); if (w.own || w.page) again(); else close(); };
  body.append(text, said, note(t('It is saved inside your script, as the comment at its top, so it is included when you copy or share it.')), el('div', { class: 'layout-tools' }, button(t('Save'), save, t('Save this explanation (Ctrl+Enter)')), button(t('Cancel'), cancel, t('Close without saving')))); requestAnimationFrame(fit);
}
