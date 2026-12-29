/**
 * A script's explanation is the comment at the top of its text: the one place that goes along when a script is copied, exported or handed to an AI
 * assistant. Here it is found, read as paragraphs, and written back; nothing else of the text is touched.
 */

/** The first comment of a text where nothing but blank lines stands before it: where it lies, and its words without the marks of a comment. */
export interface ScriptNote { readonly from: number; readonly to: number; readonly text: string }

/** Words as they are kept: every kind of line end the same, no spaces at a line's end, no empty lines before or after. */
const tidy = (text: string): string => text.replace(/\r\n?|[\v\f\u0085\u2028\u2029]/g, '\n').split('\n').map(l => l.trimEnd()).join('\n').replace(/^\n+|\n+$/g, '');

/** A run of `//` lines without a gap, or one block. Null where the text begins with something else. */
export function noteOf(source: string): ScriptNote | null {
  const from = source.length - source.replace(/^(?:\uFEFF?[^\S\n]*\n)+|^\uFEFF/, '').length, rest = source.slice(from), block = /^\s*\/\*([^]*?)\*\//.exec(rest);
  if (block) { const text = tidy(block[1]!.split('\n').map((l, i) => i ? l.replace(/^\s*\* ?/, '').replace(/^\s+(?=\S)/, '') : l.replace(/^\*? ?/, '')).join('\n')); return text ? { from, to: from + block[0].length, text } : null; }
  const lines = /^(?:[^\S\n]*\/\/[^\n]*(?:\n|$))+/.exec(rest); if (!lines) return null;
  const run = lines[0].replace(/\n$/, ''), text = tidy(run.split('\n').map(l => l.replace(/^\s*\/\/ ?/, '')).join('\n')); return text ? { from, to: from + run.length, text } : null;
}

/** The text with these words for its explanation: put in the place of those it has, or above everything; without words it has none. As it was where they are the same. */
export function withNote(source: string, words: string): string {
  const had = noteOf(source), text = tidy(words); if (text === (had?.text ?? '')) return source;
  const lines = text ? text.split('\n').map(l => l ? `// ${l}` : '//').join('\n') : ''; if (!had) return `${lines}\n${source}`;
  const before = source.slice(0, had.from), after = source.slice(had.to), below = /^[^\S\n]*(?:\n|$)/;
  return before + lines + (!below.test(after) ? (lines ? '\n' : '') + after.trimStart() : lines ? after : after.replace(below, ''));
}
/** Whether two texts are the same script but for the words at their top. */
export const sameCode = (a: string, b: string): boolean => a === b || withNote(a, '') === withNote(b, '');

/** A line that is only drawn, to set a heading off. */
const RULE = /^[-=*_#~+.\s]{3,}$/, LIST = /^\s*(?:[-*•–]|\d{1,2}[.)])\s/;
/** A line shorter than this was ended by hand; a longer one by the width of an editor. */
const WRAPS = 56;
/**
 * The words as paragraphs to read. An empty line begins a new one; the lines of a list, and lines ended short, stay apart (`\n`), and lines an
 * editor broke run on. "Name: " at the start says what the title over them says already.
 */
export function paragraphsOf(text: string, name = ''): string[] {
  const out: string[] = [], own = name.trim().toLowerCase(); let held = '', last = '';
  for (const raw of [...tidy(text).split('\n'), '']) {
    const line = raw.trim(); if (!line || RULE.test(line)) { if (held) out.push(held); held = last = ''; continue; }
    held = !held ? line : held + (LIST.test(raw) || last.length < WRAPS ? '\n' : ' ') + line; last = line;
  }
  const first = out[0]; if (own && first && first.toLowerCase().startsWith(`${own}:`) && first.length > own.length + 1) { const rest = first.slice(own.length + 1).trim(); out[0] = rest.charAt(0).toUpperCase() + rest.slice(1); }
  return out;
}
