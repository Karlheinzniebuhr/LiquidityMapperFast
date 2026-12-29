// A script's explanation: the comment at the top of its text, found, read as paragraphs and written back, nothing else of the text touched; and the box
// its "?" opens, where the person's own words are read, changed and written.
import test from 'node:test';
import assert from 'node:assert/strict';
import { noteOf, paragraphsOf, sameCode, withNote } from '../src/app/script/note.ts';
import { dressAbout, fillAbout, type NotesHost } from '../src/app/script/about-box.ts';
import { wordsOf } from '../src/app/script/about.ts';
import { examples } from '../src/app/script/examples.ts';
import { MAX_SOURCE_CHARS, type ScriptRecord } from '../src/app/script/records.ts';
import { analyze } from '../src/app/script/lang/analysis.ts';
import { FakePage, type FakeElement } from './fake-dom.mts';

const CODE = 'len = option(default=20)\n// the average\nline(sma($price.close, len))\n';
const words = (source: string): string | null => noteOf(source)?.text ?? null;

test('the first comment is the explanation, however it was written; one further down, or beside code, is not', () => {
  assert.equal(words(`// Buys when it is low.\n//\n// Sells when it is high.\n${CODE}`), 'Buys when it is low.\n\nSells when it is high.');
  assert.equal(words(`\uFEFF\n\n  // One line.  \n${CODE}`), 'One line.');
  assert.equal(words(`/**\n * A block.\n *\n * - first\n * - second\n */\n${CODE}`), 'A block.\n\n- first\n- second');
  assert.equal(words('/* short */ line(1)'), 'short'); assert.equal(words(`// a\r\n// b\r\n${CODE}`), 'a\nb');
  assert.equal(words('// only words'), 'only words');
  for (const none of ['', CODE, 'line(1) // beside', '//\n//\nline(1)', '/* */\nline(1)', '"// not a comment"']) assert.equal(words(none), null, JSON.stringify(none));
  assert.equal(words(`// first\n\n// second\n${CODE}`), 'first', 'an empty line ends it');
});

test('written and read back it is the same, the script under it untouched, and it still reads', () => {
  const said = ['One.', 'Two lines,\nand the second.', 'A paragraph.\n\n- with a list\n- of two\n\nAnd an end.', 'Marks: */ /* // ` ${x} "quoted" and ünïcode — 日本語', '   spaces before'];
  for (const source of [CODE, `// old words\n// of two lines\n${CODE}`, `/* a block */\n${CODE}`, '/* beside */ line(1)', `\n\n// after empty lines\n${CODE}`, '', '// nothing else', `// a\r\n${CODE}`]) for (const text of said) {
    const now = withNote(source, text), again = `${JSON.stringify(source)} with ${JSON.stringify(text)}`; assert.equal(words(now), text.trimEnd(), again);
    assert.equal(withNote(now, text), now, `${again}: saved again, the same`); assert.ok(sameCode(source, now), again); assert.ok(sameCode(withNote(now, ''), withNote(source, '')), again);
    if (source.includes('line(')) analyze(now);
    // What stands under it is what stood there, to the letter.
    const code = source.slice(noteOf(source)?.to ?? 0).trim(); assert.ok(now.trimEnd().endsWith(code), again);
  }
  assert.equal(withNote(`// gone\n${CODE}`, ''), CODE); assert.equal(withNote(`// gone\n${CODE}`, ' \n '), CODE); assert.equal(withNote(CODE, ''), CODE);
  assert.ok(!sameCode(CODE, CODE.replace('20', '21')));
});

test('read as paragraphs: lines an editor broke run on, lists and short lines stay apart, the name is not said twice', () => {
  const long = 'This line is as long as the width of an editor and was broken there', rest = 'so that it goes on here.';
  assert.deepEqual(paragraphsOf(`${long}\n${rest}\n\nSecond.`), [`${long} ${rest}`, 'Second.']);
  assert.deepEqual(paragraphsOf(`${long}:\n- one\n- two`), [`${long}:\n- one\n- two`]); assert.deepEqual(paragraphsOf('Red: sell\nGreen: buy'), ['Red: sell\nGreen: buy']);
  assert.deepEqual(paragraphsOf('=====\nTitle\n====='), ['Title']); assert.deepEqual(paragraphsOf('My script: it waits.', 'My script'), ['It waits.']); assert.deepEqual(paragraphsOf('My script:', 'My script'), ['My script:']);
});

function shelf(source: string, name = 'Mine', id = 's1'): NotesHost & { r: ScriptRecord; answer: 'kept' | 'long' | 'refused' } {
  const host = { answer: 'kept' as 'kept' | 'long' | 'refused', r: { id, name, source, options: {}, on: true, api: 6, height: 120, place: 'pane' } as unknown as ScriptRecord,
    scriptOf: (at: string) => at === id ? host.r : null, writeNote: (_id: string, text: string) => { if (host.answer !== 'kept') return host.answer; const next = withNote(host.r.source, text); if (next.length > MAX_SOURCE_CHARS) return 'long' as const; host.r = { ...host.r, source: next }; return 'kept' as const; } };
  return host;
}

test('its "?" says whether there is something to read, and the box is read, written, refused and left as it should be', () => {
  const done = new FakePage().install(); try {
    const host = shelf(CODE), b = document.createElement('button') as HTMLButtonElement; dressAbout(b, host.r);
    assert.equal(b.classList.contains('empty'), true); assert.equal(b.getAttribute('aria-label'), 'Add an explanation: Mine');
    let closed = 0; const body = document.createElement('div') as HTMLElement, root = body as unknown as FakeElement;
    const draw = (): void => { body.replaceChildren(); fillAbout(body, 's1', host, draw, () => { closed++; }); }, box = (): HTMLTextAreaElement | null => root.querySelector('.script-note') as unknown as HTMLTextAreaElement | null;
    const press = (said: string): void => { const key = root.querySelectorAll('button').find(x => x.textContent === said); assert.ok(key, said); key.click(); }, type = (text: string): void => { box()!.value = text; box()!.oninput!(new Event('input') as InputEvent & { currentTarget: HTMLTextAreaElement; target: Element }); };
    // Nothing written: the box to write in is what opens. What was begun is there again after it was closed.
    draw(); assert.ok(box()); type('It waits.\n\n- then <b>buys</b>'); draw(); assert.equal(box()!.value, 'It waits.\n\n- then <b>buys</b>');
    host.answer = 'refused'; press('Save'); assert.ok(box(), 'not kept: the words stay'); assert.ok(root.querySelectorAll('p').some(p => /did not let/.test(p.textContent)));
    host.answer = 'kept'; press('Save'); assert.equal(box(), null); assert.equal(host.r.source, `// It waits.\n//\n// - then <b>buys</b>\n${CODE}`);
    assert.deepEqual(root.querySelectorAll('.script-said').map(p => p.textContent), ['It waits.', '- then <b>buys</b>'], 'as text, never as markup');
    dressAbout(b, host.r); assert.equal(b.classList.contains('empty'), false); assert.equal(b.getAttribute('aria-label'), 'Explain: Mine');
    press('Edit'); assert.equal(box()!.value, 'It waits.\n\n- then <b>buys</b>'); type('Other'); press('Cancel'); assert.equal(box(), null); press('Edit'); assert.equal(box()!.value, 'It waits.\n\n- then <b>buys</b>', 'left: the words as they are kept');
    type('x'.repeat(MAX_SOURCE_CHARS)); press('Save'); assert.ok(root.querySelectorAll('p').some(p => /too long/.test(p.textContent))); type(''); press('Save'); assert.equal(host.r.source, CODE); assert.equal(closed, 1, 'nothing left to read: closed');
  } finally { done(); }
});

test('an example keeps the page’s words until its owner writes their own, and those stand first then', () => {
  for (const ex of examples()) { const w = wordsOf({ id: `ex-${ex.key}-1`, name: ex.name, source: ex.source }); assert.equal(w.own, null, `${ex.key}: as it came, no words of its owner`); }
  const ex = examples()[0]!, mine = { id: `ex-${ex.key}-1`, name: ex.name, source: withNote(ex.source, 'Mine now.') }; assert.equal(wordsOf(mine).own, 'Mine now.');
});
