// The page's words lie in two folders: a part of the page that not every edition has (src/app/closed-parts.ts) keeps its own beside it. As the
// page is built, and by the development server, they are put into the pack of the same language (`textPacks`, a plugin of both configurations),
// so the page fetches the files it always did. Which text belongs in which pack is said by `astray`, for the tests of the packs.
import fs from 'node:fs';
import path from 'node:path';
import type { Plugin } from 'vite';

/** A text is `closed` where closed files alone ask for it, and `open` where any other file does. */
export type Side = 'open' | 'closed';
export const SIDES: readonly Side[] = ['open', 'closed'];

/** The folders of the page's packs, and of the guide's. */
export const PACKS = {
  page: { open: 'src/app/i18n', closed: 'src/app/closed/i18n' },
  guide: { open: 'src/app/guide/i18n', closed: 'src/app/closed/guide/i18n' },
} as const satisfies Record<string, Readonly<Record<Side, string>>>;

type Pack = Readonly<Record<string, unknown>>;
/** A folder's packs by their language; none where there is no such folder. */
export function packsIn<T = unknown>(folder: string): Map<string, Record<string, T>> {
  const found = new Map<string, Record<string, T>>();
  for (const name of fs.existsSync(folder) ? fs.readdirSync(folder) : []) {
    if (/^[a-z]{2}\.json$/.test(name)) found.set(name.slice(0, 2), JSON.parse(fs.readFileSync(path.join(folder, name), 'utf8')) as Record<string, T>);
  }
  return found;
}

type Both<T> = Readonly<Record<Side, T>>;
/** The texts of a language that do not stand where they belong, each with the file they belong in; none in a good pair of packs. */
export function astray(code: string, folders: Both<string>, packs: Both<Pack>, asked: Both<Pick<ReadonlySet<string>, 'has' | 'keys'>>): string[] {
  const out: string[] = [], file = (side: Side): string => `${folders[side]}/${code}.json`;
  const has = (side: Side, text: string): boolean => Object.hasOwn(packs[side], text);
  for (const side of SIDES) {
    const other: Side = side === 'open' ? 'closed' : 'open', why = side === 'open' ? 'closed files alone ask for it' : 'open files ask for it';
    for (const text of Object.keys(packs[side])) {
      if (asked[other].has(text)) out.push(`"${text}" is in ${file(side)} and belongs in ${file(other)}: ${why}`);
      else if (!asked[side].has(text)) out.push(`"${text}" is in ${file(side)}, and nothing asks for it any more`);
    }
    for (const text of asked[side].keys()) if (!has(side, text) && !has(other, text)) out.push(`"${text}" is missing from ${file(side)}`);
  }
  return out;
}

/** The two packs of a language as one; a text that stands in both is an error, since it belongs in one of them. */
export function together(open: string, closed: string, where: string): string {
  const own = JSON.parse(open) as Pack, more = JSON.parse(closed) as Pack, twice = Object.keys(more).filter(text => Object.hasOwn(own, text));
  if (twice.length) throw new Error(`${where}: ${twice.map(text => `"${text}"`).join(', ')} in both packs of the language`);
  return JSON.stringify({ ...own, ...more });
}

/** Adds the closed pack of a language to the open one as the page asks for it. Where there is none, the file is the bundler's as ever. */
export function textPacks(root = process.cwd()): Plugin {
  const more = new Map<string, string>(Object.values(PACKS).map(({ open, closed }) => [open, closed]));
  return {
    name: 'lmf-text-packs',
    enforce: 'pre',
    load(id) {
      const file = path.relative(root, id).replace(/\\/g, '/'), name = path.posix.basename(file), folder = more.get(path.posix.dirname(file));
      const added = folder !== undefined && /^[a-z]{2}\.json$/.test(name) ? path.resolve(root, folder, name) : null;
      if (added === null || !fs.existsSync(added)) return null;
      this.addWatchFile(added);
      return together(fs.readFileSync(path.resolve(root, file), 'utf8'), fs.readFileSync(added, 'utf8'), file);
    },
  };
}
