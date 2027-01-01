import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { PACKS, packsIn, textPacks, together } from '../scripts/text-packs.mts';

/** The plugin's answer for a file of `root`, and the files it had watched. */
function ask(root: string, file: string): { source: string | null; watched: string[] } {
  const watched: string[] = [], { load } = textPacks(root) as unknown as { load(this: { addWatchFile(file: string): void }, id: string): string | null };
  const source = load.call({ addWatchFile: each => { watched.push(path.relative(root, each).replace(/\\/g, '/')); } }, path.join(root, file).replace(/\\/g, '/'));
  return { source, watched };
}

test('a closed pack goes into the open one of the same language, as the page asks for that', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'lmf-packs-'));
  const write = (file: string, pack: Record<string, string>): void => { fs.mkdirSync(path.dirname(path.join(root, file)), { recursive: true }); fs.writeFileSync(path.join(root, file), JSON.stringify(pack, null, 1)); };
  try {
    write('src/app/i18n/de.json', { Map: 'Karte' }); write('src/app/i18n/fr.json', { Map: 'Carte' }); write('src/app/guide/i18n/de.json', { 'Start here': 'Hier beginnen' });
    assert.deepEqual(ask(root, 'src/app/i18n/de.json'), { source: null, watched: [] }, 'without one the file is left to the bundler');
    write('src/app/closed/i18n/de.json', { Extra: 'Mehr' });
    const { source, watched } = ask(root, 'src/app/i18n/de.json');
    assert.deepEqual(JSON.parse(source!), { Map: 'Karte', Extra: 'Mehr' });
    assert.deepEqual(watched, ['src/app/closed/i18n/de.json'], 'the development server reads it again when it changes');
    for (const other of ['src/app/i18n/fr.json', 'src/app/guide/i18n/de.json', 'src/app/closed/i18n/de.json', 'src/app/public/i18n/de.json', 'src/app/i18n.ts']) assert.equal(ask(root, other).source, null, other);
    write('src/app/closed/guide/i18n/de.json', { 'A chapter': 'Ein Kapitel' });
    assert.deepEqual(JSON.parse(ask(root, 'src/app/guide/i18n/de.json').source!), { 'Start here': 'Hier beginnen', 'A chapter': 'Ein Kapitel' });
    write('src/app/closed/i18n/de.json', { Map: 'Plan' });
    assert.throws(() => ask(root, 'src/app/i18n/de.json'), /src\/app\/i18n\/de\.json: "Map" in both packs of the language/);
  } finally { fs.rmSync(root, { recursive: true, force: true }); }
});

test('two packs are one with every text of both', () => {
  assert.equal(together('{"a":"1"}', '{"b":{"one":"2","other":"3"}}', 'x'), '{"a":"1","b":{"one":"2","other":"3"}}');
  assert.throws(() => together('{"a":"1","b":"2"}', '{"b":"3","a":"4"}', 'x'), /x: "b", "a" in both packs/);
});

test('both builds of the site have the plugin, since both make files of the same packs', () => {
  for (const config of ['vite.config.mts', 'vite.plus.config.mts']) assert.match(fs.readFileSync(config, 'utf8'), /plugins: \[[^\n]*textPacks\(\)/, config);
  assert.ok(packsIn(PACKS.page.open).size >= 11 && packsIn(PACKS.guide.open).size >= 11);
  assert.equal(packsIn('src/app/no-such-folder').size, 0);
});
