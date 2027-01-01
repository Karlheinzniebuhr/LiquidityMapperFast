import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import ts from 'typescript';
import { LANGUAGES, type Entry } from '../src/app/i18n.ts';
import { keysBySide, plainTexts, sources, template } from '../scripts/i18n-keys.mts';
import { PACKS, SIDES, astray, packsIn } from '../scripts/text-packs.mts';
import { INDICATORS } from '../src/app/macro/catalog.ts';

/**
 * Files that carry the page's words: everything but the guide's long text, the language machinery, workers and brand tables, and the scripts'
 * language (`script/lang/`: its words are the language's own, `Math` or `Invalid Date`, which scripts read as code; what a person reads of it
 * goes through `script/messages.ts`), the tools offered to agents in the browser (`agent/`: English for agents, like the published reference),
 * the frame-rate panel's report for an AI assistant (`fps/report.ts`, English for the same reason), the Run locally prompt and its commands
 * (`run-local/prompt.ts`, English for an assistant to follow, with a line asking it to answer in the page's language), and the standalone
 * heatmap WebGL2 core (`heatmap/gl.ts`: its diagnostic errors are caught by `canvas.ts` and logged to `console.info`, never shown to the user),
 * and the columns and README of the data downloads (`data/csv.ts`: files read the same in every language).
 */
const SKIPPED = /^(format\.ts|(?:closed\/)?guide\/|venues\.ts|i18n|boot\.ts|worker\/|wire\.ts|watermark\.ts|theme\.ts$|browser\/feeds|script\/lang\/|script\/daily\.ts$|agent\/|fps\/report\.ts|run-local\/prompt\.ts|ai-connect\/prompt\.ts|bar\/prompt\.ts|heatmap\/gl\.ts$|data\/csv\.ts)/;

/**
 * Every English text the page asks to have translated (the calls to t() and tn() in the source, the guide's own chrome included). What closed
 * files alone ask for (src/app/closed-parts.ts) is apart: it stands in packs of its own, and only there.
 */
const asked = keysBySide(), folders = PACKS.page;
const packs = { open: packsIn<Entry>(folders.open), closed: packsIn<Entry>(folders.closed) };
/** Every pack of the page, with what its side of the page asks for. */
const everyPack = SIDES.flatMap(side => [...packs[side]].map(([code, pack]) => ({ pack, code, keys: asked[side], file: `${folders[side]}/${code}.json` })));

const placeholders = (text: string): string[] => [...text.matchAll(/\{(\w+)\}/g)].map(m => m[1]!).sort();
const forms = (entry: Entry): string[] => typeof entry === 'string' ? [entry] : Object.values(entry).filter((v): v is string => typeof v === 'string');

test('the page has words to translate, and every one of them is a plain English sentence', () => {
  assert.ok(asked.open.size > 350, `only ${asked.open.size} texts found`);
  for (const key of [...asked.open.keys(), ...asked.closed.keys()]) {
    assert.ok(!/<|>/.test(key), `markup in a key: ${key}`);
  }
});

test('every language the page lists has a pack, and every pack belongs to a listed language', () => {
  for (const side of SIDES) {
    if (asked[side].size) for (const { code } of LANGUAGES) if (code !== 'en') assert.ok(packs[side].has(code), `no pack for ${code} in ${folders[side]}`);
    for (const code of packs[side].keys()) assert.ok(LANGUAGES.some(l => l.code === code), `a pack for ${code} in ${folders[side]}, which is not listed`);
    assert.ok(!packs[side].has('en'), 'English is the source text and has no pack');
  }
});

test('every pack says every text its side of the page asks for, and no other (the guide\'s long text is apart)', () => {
  for (const { code } of LANGUAGES) {
    if (code === 'en') continue;
    const wrong = astray(code, folders, { open: packs.open.get(code) ?? {}, closed: packs.closed.get(code) ?? {} }, asked);
    assert.deepEqual(wrong.slice(0, 8), [], `${code}: ${wrong.length} texts of ${asked.open.size + asked.closed.size}`);
  }
});

test('a translation says every placeholder the English does, and holds no markup', () => {
  for (const { pack, file } of everyPack) {
    for (const [key, entry] of Object.entries(pack)) {
      for (const text of forms(entry)) {
        assert.deepEqual(placeholders(text), placeholders(key), `${file}: placeholders of "${key}"`);
        assert.ok(text.trim().length > 0, `${file}: "${key}" is empty`);
        assert.ok(!/[<>]/.test(text), `${file}: markup in the translation of "${key}"`);
        assert.ok(!/&\w+;|&#/.test(text), `${file}: an entity in the translation of "${key}"`);
      }
    }
  }
});

test('a count that changes the wording has the forms its language needs', () => {
  for (const { pack, code, keys, file } of everyPack) {
    const needed = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    for (const [key, entry] of Object.entries(pack)) {
      if (!keys.has(key) || typeof entry === 'string') continue;
      for (const form of needed) assert.ok(typeof entry[form] === 'string', `${file}: "${key}" lacks the "${form}" form`);
    }
  }
});

test('a text asked for as it stands is one plain text in every pack, not a count\'s forms (t() would show it in English)', () => {
  const plain = plainTexts();
  for (const { pack, file } of everyPack) assert.deepEqual([...plain].filter(key => typeof pack[key] === 'object'), [], `${file}: give these to tn(), or one text in the pack`);
});

test('a text in the pack of the other side is told with the file it belongs in; so is one that is missing or left over', () => {
  const files = { open: 'a', closed: 'b' }, both = { open: new Set(['Map', 'Book']), closed: new Set(['Secret']) };
  const wrong = (open: Record<string, string>, closed: Record<string, string>): string[] => astray('de', files, { open, closed }, both);
  assert.deepEqual(wrong({ Map: 'Karte', Book: 'Buch' }, { Secret: 'Geheim' }), []);
  assert.deepEqual(wrong({ Map: 'Karte', Book: 'Buch', Secret: 'Geheim' }, {}), ['"Secret" is in a/de.json and belongs in b/de.json: closed files alone ask for it']);
  assert.deepEqual(wrong({ Map: 'Karte' }, { Secret: 'Geheim', Book: 'Buch' }), ['"Book" is in b/de.json and belongs in a/de.json: open files ask for it']);
  assert.deepEqual(wrong({ Map: 'Karte', Old: 'Alt' }, { Secret: 'Geheim' }), ['"Old" is in a/de.json, and nothing asks for it any more', '"Book" is missing from a/de.json']);
});

/** ---- text the page shows that is not going through t() ---------------------------------------------------------------------------- */

const proseLike = (s: string): boolean => /[A-Za-z]{2}/.test(s) && (/\s/.test(s.trim()) ? /[a-z]{2}/i.test(s) : /^[A-Z][a-z]{2,}/.test(s));
// The live levels' attribution is the data's credit line, matched against what the levels service writes; like "Powered by HyperTracker" it
// stands in English in every language (2026-11-24).
const EXCLUDE = new Set(['chip blocked faulty', 'chip blocked', 'muted blocked', 'LiquidityMapperFast', 'Karl', 'Plus', 'Pro', 'Skiron', 'Argus', 'Powered by MarketLens and HyperTracker']);
// A KeyboardEvent.code (BracketLeft, Digit1, KeyF) is the name of a place on the keyboard: the shortcuts table matches by it, and no one reads it.
const KEY_CODE = /^(Bracket|Digit|Key|Numpad|Arrow|Shift|Control|Alt|Meta)([A-Z]|d)/;
const notText = (s: string): boolean => EXCLUDE.has(s) || KEY_CODE.test(s) && !/s/.test(s) || /[<>{}]|;[^ ]|^[^ ]*;|=>|^[.#[]|https?:|\.(png|svg|css|json|ts)$|^\d+(\.\d+)?px |monospace|sans-serif|^[a-z]+(-[a-z0-9]+)+( [a-z0-9-]+)*$|^[a-z]+ [a-z]$|^(M|L|C|A|Z)[\d\s.,-]/.test(s) || /^[a-z]+(-[a-z]+)* (current|on|off|v|h|in|open|plain)$/.test(s);
const CALL_SKIP = /(^|\.)(querySelector|querySelectorAll|closest|matches|setProperty|getPropertyValue|addEventListener|removeEventListener|getItem|setItem|removeItem|createElement|createElementNS|getElementById|set|get|has|delete|getAttribute|importScripts|fetch|WebSocket|postMessage|log|warn|error|info|debug|test|includes|startsWith|endsWith|replace|replaceAll|split|join|indexOf|push|Number|String|parseInt|parseFloat|toggle|add|remove|dispatchEvent|Error|URL|Worker|matchMedia|measureText|createLinearGradient|addColorStop|assert|equal|Symbol|RegExp|padStart|padEnd|localeCompare|append|before|after|select|toggleAttribute|animate|requestFullscreen|scrollIntoView|focus|execCommand|canPlayType|decodeURIComponent|encodeURIComponent|JSON\.parse|JSON\.stringify|Intl\.\w+|DOMParser|Date)$/;
const ASSIGN_TEXT = /(^|\.)(textContent|innerText|title|placeholder|ariaLabel|label|text|alt)$/;
const PROP_SKIP = /^(class|type|id|key|role|kind|source|mode|value|rel|href|src|target|name|display|position|color|background|font|cursor|width|height|tag|icon|data|slug|layout|theme|state|status|side|dir|unit|market|scope|marketType|svg|path|html|selector|css|shape|tool|style|format|from|to|variant|tab|section|group|code|tier|anchor|align|origin|channel|event|method|url|endpoint|topic|stat|view|axis|ladderShow|show|sort|zone)$/;

/** Text in the source that a person would read, written outside t(): where a new string forgot to go through it. */
function untranslated(): string[] {
  const found: string[] = [];
  for (const { file, rel } of sources()) {
    if (SKIPPED.test(rel)) continue;
    const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    (function visit(node: ts.Node): void {
      if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node) || ts.isTypeNode(node) || ts.isTypeAliasDeclaration(node) || ts.isInterfaceDeclaration(node)) return;
      if (ts.isCallExpression(node) && ['t', 'tn', 'tc'].includes(node.expression.getText())) return;
      if ((ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) && proseLike(node.text) && !notText(node.text)) {
        const p = node.parent;
        let loud = false;
        if (ts.isPropertyAssignment(p) && p.initializer === node) loud = !PROP_SKIP.test(p.name.getText());
        else if (ts.isCallExpression(p)) { const callee = p.expression.getText(); loud = !CALL_SKIP.test(callee); if (callee.endsWith('setAttribute')) loud = p.arguments[1] === node && /^(aria-label|title|placeholder|alt|aria-description)$/.test(p.arguments[0]?.getText().slice(1, -1) ?? ''); }
        else if (ts.isNewExpression(p)) loud = p.expression.getText() === 'Option' && p.arguments?.[0] === node;
        else if (ts.isBinaryExpression(p)) {
          const op = p.operatorToken.kind;
          if (op === ts.SyntaxKind.EqualsToken) loud = p.right === node && ASSIGN_TEXT.test(p.left.getText());
          else loud = [ts.SyntaxKind.QuestionQuestionToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.PlusToken].includes(op);
        }
        else if (ts.isConditionalExpression(p) && p.condition !== node) loud = true;
        else if (ts.isArrayLiteralExpression(p) || ts.isReturnStatement(p) || ts.isArrowFunction(p) || ts.isVariableDeclaration(p) || ts.isParenthesizedExpression(p) || ts.isAsExpression(p) || ts.isPropertyDeclaration(p)) loud = true;
        if (loud) found.push(`${rel}:${sf.getLineAndCharacterOfPosition(node.getStart()).line + 1}  ${node.text.slice(0, 70)}`);
      }
      ts.forEachChild(node, visit);
    })(sf);
  }
  return found;
}

/** Words that are deliberately the same in every language: names, abbreviations, the status words a server sends and code reads. */
const ALLOWED = new Set<string>();
/** Who published an indicator of the Macro view, the service its on-chain figures are from, and the letters of a pattern's points. */
const MACRO_NAMES = new Set([...INDICATORS.map(i => i.since.by), 'Bitview', 'B / XA', 'D / BC', 'D / XA']), macroName = (line: string): boolean => /^(macro\/|draw\/kit\/)/.test(line) && MACRO_NAMES.has(line.slice(line.indexOf('  ') + 2));
/** Files that hold only such names: the trader groups' nicknames, HyperTracker's own, the same in every language. */
const NAME_FILES = ['trader-names.ts:',
  // Words a tool of the drawing toolbox is also found by when someone types them, in the English they are known by everywhere; never shown.
  'draw/kit/aliases.ts:'];
/** The two bots' names, standing alone: a name is the same in every language. */
const BOT_NAME = /^\S+  (?:Skiron|Argus)$/;
/** Words of the scripts' language, the same in every language: the places of table.place. What a person reads of them is said through t(). */
const SCRIPT_WORDS = / {2}(top|bottom) (left|middle|right)$/;

test('no text a person reads is left outside t() (add a new sentence to the page the way the others are: t(\'...\'))', () => {
  const left = untranslated().filter(line => !ALLOWED.has(line) && !macroName(line) && !NAME_FILES.some(file => line.startsWith(file)) && !BOT_NAME.test(line) && !SCRIPT_WORDS.test(line));
  assert.deepEqual(left, []);
});

test('the template for a new language has every text, and a form for each way that language counts', () => {
  for (const code of ['ru', 'uk', 'ja', 'es']) {
    const pack = template(code, asked.open);
    assert.deepEqual(Object.keys(pack).sort(), [...asked.open.keys()].sort(), code);
    const counted = pack['{n} notes'];
    const forms = new Intl.PluralRules(code).resolvedOptions().pluralCategories;
    if (forms.length > 1) { assert.ok(typeof counted === 'object'); assert.deepEqual(Object.keys(counted as object).sort(), [...forms].sort(), code); assert.equal((counted as Record<string, string>).one, '{n} note'); }
    else assert.equal(counted, '{n} notes', `${code} counts one way: a plain text`);
  }
});
