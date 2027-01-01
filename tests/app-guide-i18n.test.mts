import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { LANGUAGES } from '../src/app/i18n.ts';
import { figureStrings, markupOf, PICTURES } from '../src/app/guide/strings.ts';
import { setGuideWords, tg } from '../src/app/guide/words.ts';
import { guideTexts, picturesSource } from '../scripts/i18n-guide.mts';
import { appRoot } from '../scripts/i18n-keys.mts';
import { PACKS, SIDES, astray, packsIn } from '../scripts/text-packs.mts';

const sourceOf = (file: string): string => fs.readFileSync(path.join(appRoot, 'guide', file), 'utf8'), figuresSource = picturesSource();
// The guide's own texts, and those of its closed sections (src/app/closed-parts.ts), which stand in packs of their own.
const asked = await guideTexts(), strings = [...asked.open], folders = PACKS.guide;
const packs = { open: packsIn<string>(folders.open), closed: packsIn<string>(folders.closed) };
const languages = LANGUAGES.filter(l => l.code !== 'en').map(l => l.code);
const everyPack = SIDES.flatMap(side => [...packs[side]].map(([code, pack]) => ({ pack, asked: asked[side], file: `${folders[side]}/${code}.json` })));

test('the guide has words to translate: its text and what its pictures draw', () => {
  assert.ok(strings.length > 150, `only ${strings.length} texts`);
  assert.ok(strings.includes('The flow column'), 'a section title');
  assert.ok(strings.includes('Zoomed out'), 'a word a picture draws');
  assert.ok(strings.some(s => s.startsWith('The heatmap and the book show what traders')), 'a paragraph');
  assert.equal((figuresSource.match(/\btg\(/g) ?? []).length, figureStrings(figuresSource).length, 'every tg() in the pictures is given a plain literal, so its text can be found');
  assert.ok(!strings.some(s => /<|>/.test(s)), 'no markup in what is translated');
  // A picture in a file of its own had its words in English in every language, and nothing said so.
  assert.ok(strings.includes('The panel of lamps')); assert.deepEqual(fs.readdirSync(path.join(appRoot, 'guide')).filter(f => f.endsWith('.ts') && !['strings.ts', 'words.ts', ...PICTURES].includes(f) && figureStrings(sourceOf(f)).length), [], 'words drawn in a file that is not among them');
});

test('every language has a guide pack, and it says every text of the guide and nothing the guide no longer says', () => {
  for (const code of languages) {
    assert.ok(packs.open.has(code), `no guide pack for ${code}`);
    assert.deepEqual(astray(code, folders, { open: packs.open.get(code) ?? {}, closed: packs.closed.get(code) ?? {} }, asked), [], code);
  }
  for (const { pack, file } of everyPack) for (const [key, value] of Object.entries(pack)) assert.ok(typeof value === 'string' && value.trim().length > 0, `${file}: "${key.slice(0, 40)}" is empty`);
  for (const side of SIDES) assert.ok(!packs[side].has('en'), 'English is the source text and has no pack');
});

test('a translation keeps the markup of its text: bold, italic, code spans, key caps and placeholders', () => {
  for (const { pack, file } of everyPack) {
    for (const [key, value] of Object.entries(pack)) {
      const a = markupOf(key), b = markupOf(value), where = `${file}: "${key.slice(0, 50)}"`;
      assert.equal(b.bold, a.bold, `${where}: bold marks`);
      assert.equal(b.italic, a.italic, `${where}: italic marks`);
      assert.equal(b.code, a.code, `${where}: code marks`);
      assert.deepEqual(b.placeholders, a.placeholders, `${where}: placeholders`);
      assert.equal(b.keys.length, a.keys.length, `${where}: key caps`);
      // A key cap is a key on the keyboard and stays as written; only the mouse wheel, which is not one, is named in the language.
      a.keys.forEach((cap, i) => { if (cap !== 'Wheel') assert.equal(b.keys[i], cap, `${where}: the key ${cap}`); });
      assert.ok(!/<|>/.test(value), `${where}: markup`);
    }
  }
});

test('a pack is a translation: almost no text is left as it is in English', () => {
  for (const { pack, asked: texts, file } of everyPack) {
    const same = Object.entries(pack).filter(([key, value]) => key === value && key.length > 12).map(([key]) => key);
    assert.ok(same.length <= Math.ceil(texts.size * 0.03), `${file} leaves ${same.length} texts in English: ${same.slice(0, 3).join(' | ')}`);
  }
});

test('the guide says a word in its language, fills its placeholders, and keeps English for a word it does not have', () => {
  setGuideWords({ 'Zoomed out': 'Alejado', '{n} min ago': 'hace {n} min' });
  assert.equal(tg('Zoomed out'), 'Alejado');
  assert.equal(tg('{n} min ago', { n: 75 }), 'hace 75 min');
  assert.equal(tg('Hover'), 'Hover');
  assert.equal(tg('{n} min', { n: 3 }), '3 min');
  setGuideWords({});
  assert.equal(tg('Zoomed out'), 'Zoomed out');
});
