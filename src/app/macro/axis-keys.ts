import { t, tc } from '../i18n.ts';
import { el, setHidden } from '../dom.ts';
import { lone } from '../ui/lone.ts';
import { FOOT_H, type MacroChart } from './chart.ts';
import type { MacroSettings } from './state.ts';

const PERCENT = '<circle cx="6.5" cy="7" r="3.4"/><circle cx="17.5" cy="17" r="3.4"/><path d="M17.5 4L6.5 20"/>';

/**
 * The keys of the price axis. In the corner under it, which the chart leaves empty: whether equal steps are equal growth or equal dollars, and whether its
 * figures are prices or how far each is from the current one. Over that, at the axis' foot, the key that lets the prices follow the candles again,
 * there only while a hand has put them elsewhere.
 */
export interface AxisHost { state(): MacroSettings; set(patch: Partial<MacroSettings>): void }

export class AxisKeys {
  readonly root = el('div', { class: 'mc-axis' });
  // One key with both words, the one that holds lit: pressed anywhere it goes over to the other, and back.
  #log = el('span', { textContent: t('Log') }); #lin = el('span', { textContent: tc('Lin', 'the price axis, short for linear: at most 4 letters') });
  #scale = el('button', { type: 'button', class: 'mc-axis-scale' }, this.#log, this.#lin);
  #away = lone(el('button', { type: 'button', class: 'mc-axis-away', ariaLabel: t('Distance from the current price'), tip: t('Shows how far each price is from the current one: +100 % is twice as much, −50 % half') }), PERCENT, 11, 2.6);
  #auto = el('button', { type: 'button', class: 'mc-axis-auto', hidden: true, textContent: t('Auto'), tip: t('Fit the price scale to the candles again') });
  #placed = '';
  constructor(private chart: MacroChart, private host: AxisHost) {
    this.#scale.onclick = () => host.set({ scale: host.state().scale === 'log' ? 'linear' : 'log' });
    this.#away.onclick = () => host.set({ axis: host.state().axis === 'away' ? 'price' : 'away' });
    this.#auto.onclick = () => chart.follow();
    this.root.append(this.#auto, el('div', { class: 'mc-axis-foot' }, this.#scale, this.#away));
  }
  place(): void {
    const c = this.chart, s = this.host.state(), log = s.scale === 'log', away = s.axis === 'away'; setHidden(this.root, c.led || !c.days.n); setHidden(this.#auto, c.auto);
    // Against a line the axis has multiples of that line on it: the figures are not this key's then.
    const key = `${log}|${away}|${c.flat !== 0}|${c.slim}|${c.axisW}|${c.height - c.plotH}`; if (key === this.#placed) return; this.#placed = key;
    this.#log.classList.toggle('on', log); this.#lin.classList.toggle('on', !log); this.#away.classList.toggle('on', away); this.#away.setAttribute('aria-pressed', String(away)); this.#away.disabled = c.flat !== 0;
    this.#scale.setAttribute('aria-label', log ? t('Logarithmic scale') : t('Linear scale'));
    this.#scale.dataset.tip = log ? t('Logarithmic scale: equal steps show equal percentage changes. Press for the linear scale, where they show equal price differences.') : t('Linear scale: equal steps show equal price differences. Press for the logarithmic scale, where they show equal percentage changes.');
    this.root.classList.toggle('slim', c.slim); this.root.style.width = `${c.axisW}px`; this.#auto.style.bottom = `${c.height - c.plotH + 4}px`; this.root.style.setProperty('--foot', `${FOOT_H}px`);
  }
}
