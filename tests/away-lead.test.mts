// Where a message that was pressed leads (src/app/away/lead.ts): what the address asks for, once, and a page that is still starting is asked again.
import test from 'node:test';
import assert from 'node:assert/strict';
import { lead, ledTo } from '../src/app/away/lead.ts';

/** An address and its history, as far as a page changes them. */
function page(href: string): { at: URL; went: string[]; past: Pick<History, 'state' | 'replaceState'> } {
  const at = new URL(href), went: string[] = [];
  return { at, went, past: { state: { kept: 1 }, replaceState: (state, _, to) => { assert.deepEqual(state, { kept: 1 }, 'what the page keeps there stays'); went.push(String(to)); at.href = new URL(String(to), at).href; } } };
}

test('a pressed message leads once: what it asks for goes out of the address, the rest of it stays', () => {
  const warning = page('https://liquiditymapper.com/?coin=BTC#ring-argus'); assert.equal(ledTo('compass', warning.at, warning.past), null); assert.equal(warning.at.hash, '#ring-argus', 'what was not asked for stays in the address');
  assert.equal(ledTo(null, warning.at, warning.past), 'argus'); assert.deepEqual(warning.went, ['/?coin=BTC']); assert.equal(ledTo(null, warning.at, warning.past), null, 'loaded again, it stays where it is');
  const signal = page('https://liquiditymapper.com/#ring-compass'); assert.equal(ledTo('compass', signal.at, signal.past), 'compass'); assert.equal(signal.at.href, 'https://liquiditymapper.com/');
  for (const hash of ['', '#guide/messages', '#ring-', '#ring-skiron', '#ring-argus2', '#x-ring-argus']) { const other = page(`https://liquiditymapper.com/${hash}`); assert.equal(ledTo(null, other.at, other.past), null, hash); assert.deepEqual(other.went, [], hash); }
});
test('a page still starting is asked again until it shows it, and not for ever', async () => {
  let asked = 0; const waits: number[] = [], wait = async (ms: number): Promise<void> => { waits.push(ms); };
  await lead(async () => ++asked === 3, wait); assert.equal(asked, 3); assert.deepEqual(waits, [500, 500]);
  asked = 0; await lead(async () => { asked++; return false; }, wait); assert.equal(asked, 40);
});
