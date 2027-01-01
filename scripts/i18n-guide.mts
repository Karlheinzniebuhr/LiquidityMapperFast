// Every text of the guide a language pack has to cover, with the English as the starting value, for a new language:
//
//   npm run i18n:guide -- ko > src/app/guide/i18n/ko.json     (then translate the values)
//   npm run i18n:guide -- ko closed                           (the texts of its closed sections: src/app/closed/guide/i18n/ko.json; text-packs.mts)
//
// The guide's own words (its sections, captions, key rows and what its pictures draw) live apart from the page's words so that a page that never
// opens the guide never downloads them; tests/app-guide-i18n.test.mts fails until every pack has every text, keeps each text's markup
// (`**bold**`, `*italic*`, `code`, [[Key]] caps, {placeholders}) and has nothing the guide no longer says.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { closed } from '../src/app/closed/index.ts';
import { SECTIONS } from '../src/app/guide/content.ts';
import { guideStrings, PICTURES } from '../src/app/guide/strings.ts';
import { isClosed } from './closed/index.mts';
import { appRoot, sources } from './i18n-keys.mts';
import type { Side } from './text-packs.mts';

/** What the pictures' files say, one after the other. */
export const picturesSource = (): string => PICTURES.map(file => fs.readFileSync(path.join(appRoot, 'guide', file), 'utf8')).join('\n');

/** The guide's texts: its own, and those that only its closed sections and closed pictures have. */
export async function guideTexts(): Promise<Record<Side, Set<string>>> {
  const pictures = sources().filter(({ rel }) => isClosed(`src/app/${rel}`)).map(({ file }) => fs.readFileSync(file, 'utf8')).join('\n');
  const open = new Set(guideStrings(SECTIONS, picturesSource()));
  return { open, closed: new Set(guideStrings(await closed.guide?.() ?? [], pictures).filter(text => !open.has(text))) };
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const side: Side = process.argv.slice(2).includes('closed') ? 'closed' : 'open';
  process.stdout.write(`${JSON.stringify(Object.fromEntries([...(await guideTexts())[side]].map(text => [text, text])), null, 1)}\n`);
}
