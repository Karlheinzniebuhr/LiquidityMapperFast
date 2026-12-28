/** The keys of the Macro view's price axis (macro/axis-keys.ts): what each asks for, what it says of itself, and when it is there. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { FakeElement, FakePage } from './fake-dom.mts';
import type { MacroChart } from '../src/app/macro/chart.ts';
import { MacroStore, readMacroSettings } from '../src/app/macro/state.ts';

const { AxisKeys } = await import('../src/app/macro/axis-keys.ts');
function keys(run: (o: { chart: { auto: boolean; led: boolean; slim: boolean; flat: number; days: { n: number } }; store: MacroStore; key: (name: string) => FakeElement; root: FakeElement; place: () => void; followed: () => number }) => void): void {
  const done = new FakePage().install(); let followed = 0;
  try {
    const store = new MacroStore(), chart = { auto: true, led: false, slim: false, flat: 0, axisW: 66, height: 700, plotH: 400, days: { n: 5000 }, follow() { followed++; chart.auto = true; } };
    const made = new AxisKeys(chart as unknown as MacroChart, { state: () => store.state, set: p => { store.set(p); made.place(); } }), root = made.root as unknown as FakeElement; made.place();
    run({ chart, store, key: name => root.querySelector(`.mc-axis-${name}`)!, root, place: () => { made.place(); }, followed: () => followed });
  } finally { done(); }
}

test('one press goes from the logarithmic scale to the linear one and the next one back, with the word that holds lit', () => keys(({ store, key }) => {
  const scale = key('scale'), lit = (): string => scale.children.filter(c => (c as FakeElement).classList.contains('on')).map(c => c.textContent).join();
  assert.equal(store.state.scale, 'log'); assert.equal(lit(), 'Log'); assert.equal(scale.getAttribute('aria-label'), 'Logarithmic scale');
  scale.click(); assert.equal(store.state.scale, 'linear'); assert.equal(lit(), 'Lin'); assert.equal(scale.getAttribute('aria-label'), 'Linear scale'); assert.match(String(scale.dataset.tip), /^Linear scale: .*equal percentage changes\.$/);
  scale.click(); assert.equal(store.state.scale, 'log'); assert.equal(lit(), 'Log');
}));

test('the per cent key turns the figures over and back, whatever the scale, and rests while the chart is measured against a line', () => keys(({ chart, store, key, place }) => {
  const away = key('away'); away.click(); assert.equal(store.state.axis, 'away'); assert.equal(away.getAttribute('aria-pressed'), 'true'); key('scale').click(); assert.equal(store.state.axis, 'away');
  chart.flat = 1; place(); assert.equal(away.disabled, true); chart.flat = 0; place(); assert.equal(away.disabled, false); away.click(); assert.equal(store.state.axis, 'price');
}));

test('Auto is there only while a hand holds the prices, and lets them go', () => keys(({ chart, key, root, place, followed }) => {
  const auto = key('auto'); assert.equal(auto.hidden, true); chart.auto = false; place(); assert.equal(auto.hidden, false); auto.click(); assert.equal(followed(), 1); place(); assert.equal(auto.hidden, true);
  chart.led = true; place(); assert.equal(root.hidden, true, 'the course leads the chart itself'); chart.led = false; chart.days.n = 0; place(); assert.equal(root.hidden, true); chart.days.n = 1; place(); assert.equal(root.hidden, false);
}));

test('what the axis says is kept, and anything else a file may hold there is the prices', () => {
  assert.equal(readMacroSettings({ axis: 'away' }).axis, 'away'); for (const axis of ['share', 1, null, undefined]) assert.equal(readMacroSettings({ axis }).axis, 'price');
});
