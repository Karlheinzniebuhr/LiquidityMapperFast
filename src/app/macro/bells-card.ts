import { t } from '../i18n.ts';
import { el, setHidden } from '../dom.ts';
import { isCoarse } from '../device.ts';
import { dismissToast } from '../toast.ts';
import { closePanel, heading, note, openPanel } from '../ui.ts';
import { lone } from '../ui/lone.ts';
import { bellKey, bellPicture } from './bell-picture.ts';
import { rangSays, standSays } from './bell-words.ts';
import { ENDS, REACH, withLine, type End } from './bells.ts';
import { DAY } from './candles.ts';
import { dayWords } from './dates.ts';
import { arcOf, meter, svg, tickOf, turnOf } from './meter.ts';
import type { MacroPage } from './page.ts';
import { BACK } from './streaks.ts';
import { heatInks } from './together-map.ts';
import { ALL_SIGNALS } from './together.ts';

/**
 * The list of the two bells: a row for each, with its bell to press, how often it rang so far and when last, and a window whose needle is at the day shown and
 * whose coloured part is where it rings. Pointing at a row shows its days on the chart. Above them, what rang and has not been read yet, and when the bells
 * were last looked at; the Test key makes them ring.
 */
const M = meter(54, 44, 6, 5.4, 31), LESS = '<path d="M5 12h14"/>', MORE = '<path d="M5 12h14M12 5v14"/>';

/** A window over 0 to 1 whose part from `from` to `to` is coloured, with a needle. */
class RingDial {
  readonly root: SVGElement; readonly #needle = svg('line', { class: 'mc-needle', x1: String(M.x), x2: String(M.x), y1: M.y.toFixed(2), y2: (M.y - M.r).toFixed(2), style: `transform-origin: ${M.x}px ${M.y.toFixed(2)}px` });
  constructor(from: number, to: number, ink: string) {
    const rings = svg('path', { class: 'mc-ends', d: arcOf(M, from, to) }); (rings as SVGElement & ElementCSSInlineStyle).style.stroke = ink;
    this.root = svg('svg', { class: 'mc-gauge card mc-ringdial', viewBox: `0 0 ${M.w} ${M.h}`, 'aria-hidden': 'true' }, svg('path', { class: 'mc-scale', d: arcOf(M, 0, 1) }), rings, svg('path', { class: 'mc-ticks', d: tickOf(M, from > 0 ? from : to, 6) }), this.#needle);
    this.root.setAttribute('preserveAspectRatio', 'xMidYMin slice'); this.root.dataset.kind = 'window'; this.root.dataset.face = 'theme';
  }
  turn(at: number): void {
    const known = Number.isFinite(at), state = known ? 'known' : 'none', { style } = this.#needle, v = `${turnOf(M, known ? at : 0).toFixed(1)}deg`, off = known ? '' : 'none';
    if (this.root.dataset.state !== state) this.root.dataset.state = state; if (style.getPropertyValue('--now') !== v) style.setProperty('--now', v); if (style.display !== off) style.display = off;
  }
}

/** The list, beside the key that opens it. What had not been read when it was opened counts as read once it closes. */
export function openBells(page: MacroPage, at: HTMLElement): void {
  const { bells } = page, { watch } = bells, offs: (() => void)[] = []; let news = false; if (watch.kept.untold.length) dismissToast();
  // At the window's edge it lies over the room right of today and the scales: every year there is stays in sight, for that is where its rows are answered.
  openPanel(at, { title: t('Bells'), width: 384, align: 'edge', stays: true, onClose: () => { for (const off of offs) off(); bells.point(null); if (news) watch.read(); } }, (tools, body) => {
    const looked = el('p', { class: 'mc-bl-looked', role: 'status' }), test = el('button', { type: 'button', textContent: t('Test'), tip: t('Hear a bell, and see what it tells you') }); test.onclick = () => bells.test(); tools.append(looked, test); tools.classList.add('mc-bl-head');
    const told = el('section', { class: 'mc-bl-news', hidden: true }), list = el('div', { class: 'mc-bl' }), day = el('span', { class: 'mc-bl-day' }), first = heading(ALL_SIGNALS.name()); first.append(day); let rows: Row[] = [], built = '';
    const fill = (): void => {
      // Another coin was chosen: they are Bitcoin's.
      if (!bells.here) { closePanel(); return; }
      if (page.palette.label !== built) { built = page.palette.label; rows = ENDS.map(end => rowOf(page, end)); list.replaceChildren(first, ...rows.map(r => r.root)); } for (const r of rows) r.fill();
      const read = page.allOn()?.read ?? NaN, when = [...(Number.isFinite(read) ? [String(Math.round(read * 100))] : []), dayWords(page.days.from + page.day * DAY)].join(' · '); if (day.textContent !== when) day.textContent = when; const said = lookedSays(page); if (looked.textContent !== said) looked.textContent = said;
      const { untold } = watch.kept, inks = heatInks(page.palette); if (untold.length && told.dataset.of !== String(untold.length)) { news = true; told.dataset.of = String(untold.length); told.replaceChildren(heading(t('What rang')), ...untold.map(r => { const line = el('p', {}, bellPicture(), el('b', { textContent: dayWords(Date.parse(r.day)) }), el('span', { textContent: rangSays(r) })); line.style.setProperty('--ink', inks[r.end]); return line; })); setHidden(told, false); }
    };
    body.append(told, note(t('The bells ring while this page is open, in either view. What rang while it was closed is shown on your next visit.')), list, el('p', { class: 'mc-bl-key' }, el('span', {}, bellPicture(), t('would have rung')), el('span', { class: 'full' }, bellPicture(), t('rang while it was on'))),
      note(t('A bell rings for a day that ended past its line, after at least {n} days in a row on the other side. Days end at midnight UTC.', { n: BACK })), note(t('There have been only four or five great highs so far, and as many lows: too few to say one line is better than another.')), page.inGuide('macro-bells'));
    fill(); offs.push(page.tell(fill), page.settings.subscribe((_, changed) => { if (changed.has('bells')) fill(); }), watch.listen(fill));
  });
}

/** When the bells were last judged, and up to which day; or why they were not. */
function lookedSays(page: MacroPage): string {
  const { bells, watch } = page.bells, on = ENDS.filter(end => bells.on[end]); if (!on.length) return t('No bell is on. Press one to turn it on.'); if (watch.busy) return t('Looking…');
  if (watch.late) return t('Not all figures for {day} are in yet. The bells will check again.', { day: dayWords(Date.parse(watch.late)) });
  const { looked, seen } = watch.kept, last = on.flatMap(end => seen[end] ?? []).sort().at(-1); if (!looked || !last) return t('Turned on today. The first day it can ring for ends at midnight UTC.');
  return t('Last checked {when} UTC, covering every day up to {day}.', { when: `${dayWords(looked)}, ${new Date(looked).toISOString().slice(11, 16)}`, day: dayWords(Date.parse(last)) });
}

interface Row { readonly root: HTMLElement; fill(): void }
/** A row: its bell, its height and words, its window; and its days on the chart while the pointer or the keyboard is on it, or once a finger has pressed it. */
function rowOf(page: MacroPage, end: End): Row {
  const { bells } = page, ink = heatInks(page.palette)[end], [lo, hi] = REACH[end], name = el('b'), often = el('p', { class: 'mc-bl-often' }), stand = el('p'), slot = el('span', { class: 'mc-bl-dial' }); let dial: RingDial | null = null, at = -1;
  const size = document.documentElement.dataset.layout?.startsWith('phone') ? 28 : 22, bell = el('button', { type: 'button', class: 'mc-bl-bell mc-flat' }), step = (by: number, mark: string, label: string): HTMLButtonElement => { const b = lone(el('button', { type: 'button', class: 'mc-bl-step', ariaLabel: label, tip: label }), mark, 13, 2); b.onclick = () => page.settings.set({ bells: withLine(bells.bells, end, bells.bells[end] + by, Date.now()) }); return b; }, down = step(-1, LESS, t('One lower')), up = step(1, MORE, t('One higher'));
  const root = el('div', { class: 'mc-bl-row' }, bell, el('div', { class: 'mc-bl-what' }, el('div', { class: 'mc-bl-name' }, name, el('span', { class: 'mc-bl-steps' }, down, up)), often, stand), slot); root.dataset.id = end; root.style.setProperty('--ink', ink); bell.onclick = () => bells.turn(end);
  root.onpointerenter = e => { if (e.pointerType !== 'touch') bells.point(end); }; root.onpointerleave = e => { if (e.pointerType !== 'touch') bells.point(null); }; root.addEventListener('focusin', () => bells.point(end)); root.addEventListener('focusout', () => bells.point(null)); root.onclick = e => { if (isCoarse()) bells.point(end); e.stopPropagation(); };
  return { root, fill: () => {
    const v = bells.bells[end], on = !!bells.bells.on[end], p = bells.past(end), put = (n: HTMLElement, text: string): void => { if (n.textContent !== text) n.textContent = text; }, label = end === 'high' ? t('Bell for a high reading of all signals') : t('Bell for a low reading of all signals'), tip = on ? t('Turn it off') : t('Turn it on');
    if (bell.ariaPressed !== String(on)) { bell.ariaPressed = String(on); bellKey(bell, on, size, true); } if (bell.ariaLabel !== label) bell.ariaLabel = label; if (bell.dataset.tip !== tip) bell.dataset.tip = tip; put(name, end === 'high' ? t('Above {n}', { n: v }) : t('Below {n}', { n: v })); down.disabled = v <= lo; up.disabled = v >= hi;
    // How often and when last each stay in one piece: in a narrow list the line breaks between them, never inside the date.
    const past = bells.often(end); if (often.textContent !== past) often.replaceChildren(...past.split(' · ').flatMap((text, i) => [...(i ? [' · '] : []), el('span', { textContent: text })])); put(stand, p ? standSays(end, p, page.days.from) : ''); setHidden(stand, !stand.textContent);
    if (v !== at) { at = v; dial = end === 'high' ? new RingDial(v / 100, 1, ink) : new RingDial(0, v / 100, ink); slot.replaceChildren(dial.root as unknown as Node); } dial?.turn(page.allOn()?.read ?? NaN);
  } };
}
