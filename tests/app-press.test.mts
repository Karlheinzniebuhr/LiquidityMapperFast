import assert from 'node:assert/strict';
import fs from 'node:fs';
import test, { type TestContext } from 'node:test';
import { onceAwakeFor, Press } from '../src/app/press.ts';
import { pageClock } from './page-clock.mts';

test('a wait is as long as it says on a page that is awake, and is over when it is stopped', t => {
  const { awake, busy } = pageClock(t); let done = 0; const act = (): void => { done++; };
  for (const ms of [450, 420, 400, 380, 240]) {
    done = 0; onceAwakeFor(ms, act); awake(ms - 1); assert.equal(done, 0, `${ms} ms`); awake(1); assert.equal(done, 1, `${ms} ms`); awake(2000); assert.equal(done, 1, 'once');
    // Its timers late by a frame each time, as they are while the page draws: the wait is not the longer for it.
    done = 0; onceAwakeFor(ms, act); let took = 0; while (!done) { busy(12); took += 12; } assert.ok(took >= ms && took < ms + 24, `${ms} ms: ${took}`);
  }
  done = 0; onceAwakeFor(0, act); assert.equal(done, 0, 'never at once'); awake(0); assert.equal(done, 1);
  for (const after of [0, 30, 449]) { const stop = onceAwakeFor(450, act); awake(after); stop(); awake(2000); stop(); } assert.equal(done, 1);
});

test('work of whatever length counts as a fifth of the wait at most: what the hand did meanwhile is heard first', t => {
  const { awake, busy } = pageClock(t); let done = 0; const act = (): void => { done++; };
  for (const ms of [450, 420, 400, 240]) for (const work of [100, 600, 60_000]) {
    done = 0; onceAwakeFor(ms, act); busy(work); awake(Math.floor(ms * 0.8)); assert.equal(done, 0, `${ms} ms, after ${work} ms of work`); awake(ms * 0.1); assert.equal(done, 1);
    // Work a little after the landing, and again.
    done = 0; onceAwakeFor(ms, act); awake(20); busy(work); awake(40); busy(work); awake(ms * 0.4); assert.equal(done, 0, `${ms} ms, twice ${work}`); awake(ms * 0.4); assert.equal(done, 1);
  }
});

test('a wait never ends with work: whenever that was, the page is awake for a tenth of a second behind it, and what the hand did meanwhile is heard first', t => {
  const { awake, busy } = pageClock(t); let done = 0; const act = (): void => { done++; };
  for (const ms of [450, 420, 400, 380, 240]) for (const work of [110, 700, 60_000]) for (const before of [1, 10, 25]) {
    done = 0; onceAwakeFor(ms, act); awake(ms - before); busy(work); assert.equal(done, 0, `${ms} ms, ${work} ms of work ${before} ms before its end`); awake(99); assert.equal(done, 0); awake(1); assert.equal(done, 1);
  }
  // One that is only to come behind what is under way does not wait for that.
  done = 0; onceAwakeFor(0, act); busy(900); assert.equal(done, 1);
});

// A page that tells of its presses, and a change that comes by itself in the middle of one. A mouse is always 1, a finger 7 unless said otherwise.
const rig = (t: TestContext) => {
  const { awake, busy } = pageClock(t), page = new EventTarget(), press = new Press(page), said: string[] = [];
  const tell = (type: string, by = 'mouse', buttons = 0, more: object = {}): void => { page.dispatchEvent(Object.assign(new Event(type), { pointerType: by, buttons, pointerId: by === 'mouse' ? 1 : 7, isPrimary: true, detail: type === 'click' ? 1 : 0, ...more })); };
  // The page's own answer to a click, which comes after what listens at the window first.
  page.addEventListener('click', () => { said.push('answered'); });
  const change = (): void => { said.push('changed'); };
  return { page, press, said, tell, change, after: awake, busy };
};

test('with nobody pressing, a change is made at once', t => {
  const r = rig(t); r.press.whenOver(r.change); assert.deepEqual(r.said, ['changed']);
  r.tell('pointermove'); r.tell('pointerup'); r.tell('click'); r.after(1000); r.press.whenOver(r.change); assert.deepEqual(r.said, ['changed', 'answered', 'changed']);
});

test('a mouse holds a key: the change waits until the click is answered, and is made once however often it was asked for', t => {
  const r = rig(t); r.tell('pointerdown', 'mouse', 1); for (let i = 0; i < 3; i++) r.press.whenOver(r.change);
  r.tell('pointermove', 'mouse', 1); r.after(5000); assert.deepEqual(r.said, [], 'as long as the key is held');
  r.tell('pointerup'); r.tell('click'); assert.deepEqual(r.said, ['answered']);
  r.after(0); assert.deepEqual(r.said, ['answered', 'changed']); r.after(1000); assert.equal(r.said.length, 2);
});

test('a finger\'s click comes as an event of its own after the lift: the change does not slip in between, nor wait for one that never comes', t => {
  const r = rig(t); r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.tell('pointerup', 'touch'); r.after(120); assert.deepEqual(r.said, []);
  r.tell('click', 'touch'); r.after(0); assert.deepEqual(r.said, ['answered', 'changed']);
  r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.tell('pointerup', 'touch'); r.after(399); assert.equal(r.said.length, 2); r.after(1); assert.equal(r.said.length, 3, 'a press that ends in no click');
  // A page at work for longer than that hears of the click late: it is still answered first.
  r.said.length = 0; r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.tell('pointerup', 'touch'); r.busy(1500); r.after(80); assert.deepEqual(r.said, []); r.tell('click', 'touch'); r.after(0); assert.deepEqual(r.said, ['answered', 'changed']);
});

test('a press that turns into scrolling is over at once', t => {
  const r = rig(t); r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.tell('pointercancel', 'touch'); r.after(0); assert.deepEqual(r.said, ['changed']);
});

test('a button let go where the page is not told of it does not hold a change back for good: the mouse comes back with none held', t => {
  const r = rig(t); r.tell('pointerdown', 'mouse', 1); r.press.whenOver(r.change); r.after(60_000); assert.deepEqual(r.said, []);
  r.tell('pointermove', 'mouse', 0); r.after(0); assert.deepEqual(r.said, ['changed']);
  // Another pointer passing by says nothing about a finger that is still down.
  r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.tell('pointermove', 'mouse', 0); r.after(1000); assert.equal(r.said.length, 1);
});

test('a second press begun before the change was made is answered first too', t => {
  const r = rig(t); r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.tell('pointerup', 'touch'); r.after(200); r.tell('pointerdown', 'touch', 1); r.after(5000); assert.deepEqual(r.said, []);
  r.tell('pointerup', 'touch'); r.tell('click', 'touch'); r.after(0); assert.deepEqual(r.said, ['answered', 'changed']);
});

test('with several fingers down the press is over when the last has lifted; what another of them does, or the keyboard, does not end it', t => {
  const r = rig(t), other = { pointerId: 8, isPrimary: false }; r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change);
  r.tell('pointerdown', 'touch', 1, other); r.tell('pointercancel', 'touch', 0, other); r.after(1000); assert.deepEqual(r.said, [], 'the second one taken for scrolling');
  r.tell('pointerdown', 'pen', 1, { pointerId: 9 }); r.tell('pointerup', 'pen', 0, { pointerId: 9 }); r.tell('click', 'pen', 0, { pointerId: 9 }); r.after(1000); assert.deepEqual(r.said, ['answered'], 'a pen\'s click elsewhere');
  r.tell('click', '', 0, { detail: 0 }); r.after(1000); assert.deepEqual(r.said, ['answered', 'answered'], 'Enter on what has the focus');
  r.tell('pointerup', 'touch'); r.tell('click', '', 0, { detail: 0 }); r.after(200); assert.deepEqual(new Set(r.said), new Set(['answered']), 'nor does it settle the click that is still to come');
  r.tell('click', 'touch'); r.after(0); assert.equal(r.said.at(-2), 'answered'); assert.equal(r.said.at(-1), 'changed');
});

test('the click one hand is still owed is awaited whatever becomes of the other', t => {
  const r = rig(t), pen = { pointerId: 9 }; r.tell('pointerdown', 'pen', 1, pen); r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.tell('pointerup', 'touch'); r.after(100); r.tell('pointercancel', 'pen', 0, pen); r.after(150); assert.deepEqual(r.said, [], 'the pen was taken for scrolling');
  r.tell('click', 'touch'); r.after(0); assert.deepEqual(r.said.splice(0), ['answered', 'changed']);
  // Where none comes the wait is over all the same, counted from that lift.
  r.tell('pointerdown', 'pen', 1, pen); r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.tell('pointerup', 'touch'); r.after(100); r.tell('pointercancel', 'pen', 0, pen); r.after(299); assert.deepEqual(r.said, []); r.after(1); assert.deepEqual(r.said, ['changed']);
});

test('a lift the page is never told of holds nothing back for good: the next first finger, or the window being left, says that it is gone', t => {
  const r = rig(t); r.tell('pointerdown', 'touch', 1); r.press.whenOver(r.change); r.after(60_000); assert.deepEqual(r.said, []);
  r.tell('pointerdown', 'touch', 1, { pointerId: 12 }); r.tell('pointerup', 'touch', 0, { pointerId: 12 }); r.tell('click', 'touch'); r.after(0); assert.deepEqual(r.said.splice(0), ['answered', 'changed']);
  for (const type of ['blur', 'pagehide']) {
    r.tell('pointerdown', 'mouse', 1); r.press.whenOver(r.change); r.tell(type, '', 0, {}); r.after(399); assert.deepEqual(r.said, [], 'its click may still come'); r.after(1); assert.deepEqual(r.said.splice(0), ['changed'], type);
    r.tell(type); r.press.whenOver(r.change); assert.deepEqual(r.said.splice(0), ['changed'], 'with nothing down it says nothing');
  }
  // A field that loses the focus within the page is not the window.
  const field = Object.assign(new Event('blur'), {}); Object.defineProperty(field, 'target', { value: {} }); r.tell('pointerdown', 'mouse', 1); r.press.whenOver(r.change); (r.page as EventTarget).dispatchEvent(field); r.after(1000); assert.deepEqual(r.said, []);
});

// Read from the source, as the toolbar is built in a page. In the page itself: a press held while Pro's part arrives (2026-12-31: a mouse lost it on every key of the bar).
test('what a membership brings into the bar comes through one door, and that waits for the press under way', () => {
  const toolbar = fs.readFileSync('src/app/toolbar.ts', 'utf8');
  for (const [name, does] of [['placePositions(button: HTMLElement | null)', 'this.#positions = button'], ['placeInner(id: InnerControl, button: HTMLElement | null)', 'this.#inner[id] = button']]) assert.ok(toolbar.includes(`  ${name}: void { ${does}; this.syncPositionsAccess(); }\n`), name);
  assert.ok(toolbar.includes('  syncPositionsAccess(): void { this.#press.whenOver(this.#followAccess); }\n'));
  const at = toolbar.indexOf('  readonly #followAccess = (): void => {\n'), follow = toolbar.slice(at, toolbar.indexOf('\n  };\n', at)); assert.ok(at > 0);
  // A phone's bar holds nothing of it, so it is left alone; the desktop's is not built again under a folded deck's open pop-up, which that would close: closing asks again.
  assert.match(follow, /if \(!compactBar\(\)\) \{ if \(!this\.#deckPopover && this\.#plusDeckKey\(\) !== this\.#plusDeckShown\) this\.#arrange\(\); return; \}/);
  assert.equal(follow.match(/#arrange\(\)/g)?.length, 1); assert.match(follow, /this\.#sheetPlus !== this\.#plusKey\(\)\) this\.#fillPlus\(this\.#sheet\.body\);/);
  // So does an open panel that is written again: its button may be the one under the finger.
  assert.ok(toolbar.includes('  refreshOpenPanel(): void { this.#press.whenOver(this.#redrawOpen); }\n')); assert.equal(toolbar.match(/this\.#open\.redraw\(\)/g)?.length, 1, 'by that door alone');
  // And behind it, until a field being worked is left, or the list the page draws for one is closed: what is chosen there is told to that field.
  const redraw = toolbar.slice(toolbar.indexOf('  readonly #redrawOpen = (): void => {\n'), toolbar.indexOf('    this.#open.redraw();\n')); assert.match(redraw, /listed = body\.querySelector<HTMLElement>\('select\.open'\);/); assert.match(redraw, /const field = listed \?\? /); assert.match(redraw, /if \(field\) \{[^]*field\.addEventListener\(listed \? LIST_CLOSED : 'blur', [^]*\{ once: true \}\);\s*\}\s*return;\s*\}/);
  const pop = toolbar.slice(toolbar.indexOf('  #toggleDeckPopover('), toolbar.indexOf('\n  }\n', toolbar.indexOf('  #toggleDeckPopover('))), close = pop.slice(pop.indexOf('onClose: () => {'), pop.indexOf('\n      },', pop.indexOf('onClose: () => {')));
  assert.match(close, /window\.setTimeout\(\(\) => \{ this\.syncPositionsAccess\(\); \}, 0\);/);
});
