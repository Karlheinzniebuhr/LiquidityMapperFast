// What Argus says (src/app/inner/argus-words.ts), in English. Every figure is invented.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { setTimeZone } from '../src/app/format.ts';
import { ArgusKey } from '../src/app/inner/argus-clock.ts';
import { argusHelp } from '../src/app/inner/argus-help.ts';
import { legendLines } from '../src/app/inner/argus-paint.ts';
import { argusNow, countFor } from '../src/app/inner/argus-state.ts';
import { clockWords, countWords, endWords, kindCount, kindName, kindPhrase, kindShort, legendWords, lookedAt, markWords, moveText, neverSays, noticeWords, rowParts, rowWords, sinceWords, type Says } from '../src/app/inner/argus-words.ts';
import type { ArgusFile, ArgusKind, ArgusWarning } from '../src/app/inner/files.ts';
import { FakePage, type FakeElement } from './fake-dom.mts';

// A day in the middle of a year: a date of last year is written with its year.
mock.timers.enable({ apis: ['Date'], now: Date.UTC(2026, 5, 17, 15) });
setTimeZone('utc');
const MIN = 60_000, HOUR = 60 * MIN, NOW = Date.now(), T = Math.floor(NOW / (24 * HOUR)) * 24 * HOUR + 10 * HOUR, KINDS: ArgusKind[] = ['bigger', 'wakes', 'storm'];
const warning = (t: number, kind: ArgusKind = 'bigger', came: boolean | null = null): ArgusWarning => ({ t, kind, before: 0.41, after: came === null ? null : 1.32, open: 50_000, high: 50_600, low: 49_800, came });
const file = (warnings: ArgusWarning[], checked: number): ArgusFile => ({ since: T, checked, warnings }), says = (warnings: ArgusWarning[], at: number, checked = at): Says => argusNow(file(warnings, checked), at);

test('the legend speaks only while a warning runs or Argus is overdue, and a running one counts on', () => {
  assert.equal(legendWords(says([], T)), ''); for (const s of ['replay', 'loading', 'missing'] as const) assert.equal(legendWords(s), '');
  assert.equal(legendWords(says([warning(T)], T + 18 * MIN)), 'Argus · bigger move than the last hour · 42 min left');
  assert.equal(legendWords(says([], T + 22 * MIN, T + MIN)), 'Argus last checked at 10:01'); assert.equal(legendWords(says([warning(T)], T + 30 * MIN, T + MIN)), 'Argus · bigger move than the last hour · 30 min left');
});
test('until it has been read, its row in a phone\'s Settings takes the room of what it says as a rule, and no longer', () => {
  const page = new FakePage(), done = page.install();
  try {
    const key = new ArgusKey(() => { /* not pressed */ }), row = (key.root as unknown as FakeElement).querySelector('.ar-says')!, room = (): string | undefined => row.querySelector('.ar-room')?.textContent;
    key.say('loading'); assert.equal(room(), 'No warning. Checked 00:00'); assert.ok(row.classList.contains('waits')); assert.equal(row.querySelectorAll('span')[1]!.textContent, 'Loading…');
    for (const [says_, words] of [[says([], T), 'No warning. Checked 10:00'], ['missing', 'Argus cannot be reached right now.']] as const) { key.say(says_); assert.equal(room(), undefined); assert.ok(!row.classList.contains('waits')); assert.equal(row.textContent, words); }
  } finally { done(); }
});
test('two that overlap are both named, with the minutes of the one that ends last; two of a kind once', () => {
  assert.equal(legendWords(says([warning(T), warning(T + 20 * MIN, 'storm')], T + 30 * MIN)), 'Argus · one of the biggest hours in recent weeks · bigger move than the last hour · 50 min left');
  assert.equal(legendWords(says([warning(T), warning(T + 20 * MIN)], T + 30 * MIN)), 'Argus · bigger move than the last hour · 50 min left');
});
test('too long for the room beside the chart\'s keys, the legend goes on in a new line where one of its parts ends', () => {
  const wide = (s: string): number => s.length, words = 'Argus · one of the biggest hours · bigger move than the last hour · 50 min left', lines = (max: number): string[] => legendLines(wide, words, max);
  assert.deepEqual(lines(200), [words]); assert.deepEqual(lines(70), ['Argus · one of the biggest hours · bigger move than the last hour', '50 min left']);
  assert.deepEqual(lines(45), ['Argus · one of the biggest hours', 'bigger move than the last hour · 50 min left']); assert.deepEqual(lines(26), ['Argus · one of the biggest', 'hours', 'bigger move than the last', 'hour · 50 min left'], 'a part longer than a line breaks at its words');
  assert.deepEqual(legendLines(wide, 'Argus last checked at 10:01', 60), ['Argus last checked at 10:01']); for (const max of [20, 26, 33, 45, 60, 90]) assert.ok(lines(max).every(line => line.length <= max && !/^·|·$/.test(line)), `${max}`);
});
test('the clock says its state in full, to the pointer and to a screen reader', () => {
  assert.equal(clockWords(says([], T, T - MIN)), 'No warning. Checked 09:59'); assert.equal(clockWords(says([warning(T, 'wakes')], T + 18 * MIN)), 'Unusually big hour after a calm one. 42 min left, until 11:00');
  assert.equal(clockWords(says([], T + HOUR, T)), 'Argus last checked at 10:00'); assert.equal(clockWords('replay'), 'Argus is paused during a replay.'); assert.equal(clockWords('missing'), 'Argus cannot be reached right now.'); assert.equal(clockWords('loading'), 'Loading…');
});
test('its row in a phone\'s Settings says a running warning in the few words it has room for, and anything else as the clock does', () => {
  assert.equal(rowWords(says([warning(T)], T + 18 * MIN)), 'Bigger move · 42 min left'); assert.equal(rowWords(says([warning(T, 'wakes')], T + 18 * MIN)), 'Big after a calm hour · 42 min left');
  assert.equal(rowWords(says([warning(T), warning(T + 20 * MIN, 'storm')], T + 30 * MIN)), 'One of the biggest · Bigger move · 50 min left');
  for (const s of [says([], T, T - MIN), says([], T + HOUR, T), 'replay', 'loading', 'missing'] as Says[]) assert.equal(rowWords(s), clockWords(s));
  // Its lines end between the parts, never within one: a language that says "of warnings, none" would read "warnings" at a glance.
  for (const parts of [['Предупреждений нет. ', 'Проверено 20:38'], ['警告なし。', '20:38 に確認'], ['One of the biggest · ', 'Bigger move · ', '50 min left'], ['Argus last checked at 10:01'], ['Noch 42 Min.']]) assert.deepEqual(rowParts(parts.join('')), parts);
  assert.deepEqual(rowParts(''), []);
  // The date of an earlier day is one piece, whatever dots a language puts in it.
  assert.match(lookedAt(T - 24 * HOUR, T), /^\w{3}\u00a0\d+\u00a010:00$/); for (const date of ['30. Dez. 20:38', '30 дек. 20:38', '30 de dez. 20:38'].map(s => s.replaceAll(' ', '\u00a0'))) assert.deepEqual(rowParts(`Keine Warnung. Geprüft um ${date}`), ['Keine Warnung. ', `Geprüft um ${date}`]);
});
test('a mark says its kind and its moment, several in one how many they are and from when to when', () => {
  const day = (t: number): string => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(t);
  assert.equal(markWords([warning(T, 'storm')]), `One of the biggest hours in recent weeks · ${day(T)} 10:00`); assert.equal(markWords([warning(T), warning(T + 2 * HOUR), warning(T + 3 * HOUR)]), `3 warnings · ${day(T)} 10:00 – 13:00`);
  assert.equal(markWords([warning(T - 24 * HOUR), warning(T)]), `2 warnings · ${day(T - 24 * HOUR)} 10:00 – ${day(T)} 10:00`);
  // The list is kept for good: one of another year has its year.
  assert.match(markWords([warning(T - 500 * 24 * HOUR)]), / \d{4} 10:00$/);
});
test('how it ended, how often one came true, and since when it is recorded', () => {
  assert.deepEqual((['came', 'not', 'soon', 'open'] as const).map(e => endWords(e, 0)), ['It came true.', 'It did not come true.', 'The hour is over. The outcome appears in a few minutes.', 'The outcome is not known.']);
  assert.equal(endWords('runs', 42), 'The hour is not over: 42 min left.'); assert.equal(endWords('runs', null), 'The hour is not over yet.', 'a replay may stand still: no minutes');
  const list = Array.from({ length: 12 }, (_, i) => warning(T - i * 3 * HOUR, 'bigger', i < 7)); assert.equal(countWords(countFor(list, 'bigger')!), 'Of the last 12 warnings of this kind, 7 came true.'); assert.equal(countWords(countFor(list, 'storm')!), 'Of the last 12 warnings, 7 came true.');
  assert.equal(kindCount({ n: 12, came: 7, kind: 'bigger' }), 'Bigger move: 7 of 12'); assert.match(sinceWords(T), /^Recorded since \w{3} \d+$/); assert.equal(moveText(0.4), '0.40 %');
});
test('nothing it says is a promise, a signal, a direction or a word for the market', () => {
  const help = argusHelp(), all = [help.tip, ...help.body, ...(help.rows ?? []).flat(), ...(help.sections ?? []).flatMap(s => [s.title, ...s.text]), neverSays(), noticeWords(warning(T), T + HOUR), ...KINDS.flatMap(k => [kindName(k), kindPhrase(k), kindShort(k)]),
    ...['replay', 'loading', 'missing'].map(s => clockWords(s as Says)), clockWords(says([warning(T)], T)), clockWords(says([], T)), clockWords(says([], T + HOUR, T)), ...(['came', 'not', 'soon', 'open', 'runs'] as const).map(e => endWords(e, 5))];
  for (const text of all) { assert.doesNotMatch(text, /\bwill\b|\bsignal|accura|\bquiet\b|\bbuy\b|\bsell\b|\bprofit|%|\bcockpit\b/i, text); assert.ok(text.trim() === text && text.length > 0); }
  assert.equal(noticeWords(warning(T, 'storm'), T + HOUR), 'Argus warns: one of the biggest hours in recent weeks. Until 11:00, up or down.');
});
