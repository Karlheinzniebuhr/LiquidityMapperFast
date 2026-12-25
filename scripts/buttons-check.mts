// Is what a button shows in the middle of the button? The built page is opened in Chrome at a real 150 % (a phone at 300 %) and taken through its
// panels, and every button on the way that shows a drawing is looked at: how the drawing is laid, and by its pixels where it is.
//
//   npm run buttons:check                          the page in dist/ (build it first)
//   npm run buttons:check -- <folder or address> [--scale 1.25] [--design retro95] [--theme light] [--only Macro]
//
// src/app/lone-marks.css has the reason and the one way to draw such a mark. A button fails where its drawing is laid in another way (an <svg> in it,
// a typed ×, a mask placed by hand), where it shows none, and where the drawing is off, measured twice. .github/workflows/pages.yml asks this of every
// push to master before it publishes; the daily run and a run by hand are not held up. What cannot be judged (no Chrome, a place that does not open)
// is said, and passes. The page is offline here: what comes with the markets' data is not seen, and tests/app-lone-marks.test.mts reads the stylesheets.
import { fork, spawn } from 'node:child_process';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import zlib from 'node:zlib';
import { DESIGN_IDS } from '../src/app/look.ts';

/** Screen pixels a drawing may be off the middle of its button: one laid by hand is off by a half or more wherever it is off at all. Beside words twice that: their line stands on whole pixels too. */
const near = (alone: boolean, scale: number): number => Math.max(.4, scale / 4) * (alone ? 1 : 2);

/** Seconds after which no further visit starts: a slow machine says what it left out, and passes. */
const LONG = 240;

/** Buttons not judged in full, and why: `none` of it, or only the drawing's `height`. A new one belongs in lone-marks.css, not here. */
const KEPT: readonly { readonly button: string; readonly asks: 'none' | 'height'; readonly why: string }[] = [
  { button: '.fps-meter, .mc-lamps, .mc-inst, .led-btn:is(.mc-all, .mc-compass, .mc-horizon)', asks: 'none', why: 'a graph, or a meter with a face of its own' },
  { button: '.install-bar', asks: 'none', why: 'an arrow made of lamps' },
  { button: ':root[data-frame="bevel"] .on', asks: 'none', why: 'Classic 95 moves what a pressed button shows by a pixel, as that desktop did' },
  { button: '.map-select, .map-draw, .map-draw-phone, .mc-pen', asks: 'height', why: 'a lamp stands before the drawing' },
  { button: '.waves-btn', asks: 'height', why: 'two waves that run sideways' },
  { button: '.bar-expand', asks: 'height', why: 'a strip as wide as the bar, its arrow at the end where the one that folds it is' },
  { button: '.dock-tile', asks: 'none', why: 'the dock\'s drawings stand on one line, as they do over its words' },
  { button: '.fig-play, .replay-play', asks: 'height', why: 'a triangle stands by its weight, right of the middle of its box' },
];

interface Place { readonly name: string; readonly go?: string; readonly wait?: number; /** Then every button in here is pressed, one after the other. */ readonly press?: string }
/** `plants`: first tries itself on buttons known to be right and wrong. */
interface Visit { readonly name: string; readonly phone?: boolean; readonly plants?: boolean; readonly places: readonly Place[] }
/** What is pressed on a page: not the choice of a coin or a time frame, which opens nothing, and of a row of instruments one stands for all. */
const show = (panes: string): string => `check.show({ ${panes} })`, ALL = ':is(button, [role="button"], summary):not(.seg:not(.map-layer, .cvd-views) > button:not(.chart-type), .mc-inst ~ .mc-inst)', macro = { go: `void views.go('macro')`, wait: 3500 };
const VISITS: readonly Visit[] = [
  { name: 'Macro', places: [{ name: 'the chart', ...macro, press: `${ALL}:not(.mc-rail *)` }] },
  { name: 'the map', plants: true, places: [{ name: 'the page', press: ALL }] },
  { name: 'its panels', places: [
    { name: 'footprint, Bar stats, scripts', go: show('footprint: true, stats: true, script: true, cvd: true, book: true'), wait: 900, press: '.pane-head button, .stats-gear, .cvd-gear' },
    { name: 'depth, open interest, delta', go: show('footprint: false, depth: true, oi: true, delta: true, stats: false, script: false'), wait: 900, press: '.pane-head button' },
    { name: 'long/short, funding, large trades', go: show('depth: false, oi: false, delta: false, ls: true, funding: true, lt: true'), wait: 900, press: '.pane-head button' },
    { name: 'sizes', go: show('ls: false, funding: false, lt: false, sizes: true, stats: true'), wait: 900, press: '.pane-head button' },
  ] },
  { name: 'its tools', places: [
    { name: 'the drawing tools', go: `check.press('.map-draw')`, wait: 500, press: '.draw-rail button' },
    { name: 'the replay', go: `check.press('.map-goto'); await wait(300); check.press(/Replay/)`, wait: 900 },
    { name: 'an anchored VWAP', go: `store.set({ vwap: { ...store.state.vwap, on: true, anchors: [{ id: 'a1', time: Date.now() - 36e5, name: 'A' }] } }); check.press(/^Settings: VWAP/)` },
    { name: 'a script', go: `check.press(/^Settings: Scripts/); await wait(600); check.press(/^Add|Use this|Add to/i)`, wait: 700 },
    { name: 'its text', go: `check.press(/^Settings: Scripts/); await wait(600); check.press(/^Edit|Open/i)`, wait: 600 },
    { name: 'the bar being arranged', go: `document.querySelector('.toolbar').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, clientX: 700, clientY: 20 })); await wait(400); check.press(/Arrange|Edit|Customi[sz]e/i)`, wait: 800 },
    { name: 'the screenshot tool', go: `check.press('.icon-btn[data-shortcut="screenshot"]')`, wait: 2500 },
    { name: 'the Guide', go: `check.press(/^Guide/); await wait(1200); check.press('.guide-hit, .guide-link', 3); await wait(500); check.press('.guide-hit, .guide-link', 8); await wait(500); check.press('.guide-hit, .guide-link', 14)`, wait: 600 },
  ] },
  { name: 'the tools of Macro', places: [
    { name: 'the chart', ...macro, press: '.mc-rail button' },
    { name: 'the Compass and the Horizon', go: `views.page.compass.set({ on: true }); views.page.horizon.show()`, wait: 1200 },
    { name: 'the tour', go: `void views.page.tour.take()`, wait: 2400 },
    { name: 'the course', go: `void views.page.course.take()`, wait: 2400 },
  ] },
  { name: 'a phone', phone: true, places: [
    { name: 'the page', press: ALL },
    ...[1, 2, 3, 4].map(i => ({ name: `tab ${i + 1}`, go: `check.press('.dock-tab', ${i})`, wait: 700, press: '.dock button, .pane-head button' })),
  ] },
  { name: 'a phone with Macro', phone: true, places: [
    { name: 'the chart', ...macro, press: `${ALL}:not(.mc-pen)` },
    { name: 'the drawing tools', go: `check.press('.mc-pen')`, wait: 600, press: '.mc-rail button' },
  ] },
  { name: 'every design', places: DESIGN_IDS.map(id => ({ name: id, go: `check.wear('${id}'); ${show('footprint: false, stats: true, script: true, cvd: true, book: true')}`, wait: 500 })) },
];

type Box = readonly [left: number, top: number, right: number, bottom: number];
type Off = readonly [right: number, down: number] | null;
/** `low`: how far the line its words stand on is below its own middle (a heading that folds has more room above than below). */
interface Button { kind: string; name: string; box: Box; low: number; alone: boolean; wrong: string; clear: boolean }
interface Picture { w: number; h: number; n: number; px: Buffer }

/** Runs in the page once: `check`, which opens and leaves the places above, and says of every button on screen how its drawing is laid. */
function inPage(none: string, height: string): void {
  const win = window as unknown as { __hlm: { store: { state: Record<string, unknown>; set(patch: object): void } }; check: object; open: unknown }, { store } = win.__hlm, ALL_BUTTONS = 'button, [role="button"], summary', LETTER = /[\p{L}\p{N}]/u;
  const seen = (e: Element): boolean => e.checkVisibility({ opacityProperty: true, visibilityProperty: true }) && e.getBoundingClientRect().width > 2, label = (e: HTMLElement): string => `${e.className}|${e.ariaLabel ?? e.innerText.trim().slice(0, 60)}`;
  const all = (within: string): HTMLElement[] => [...document.querySelectorAll<HTMLElement>(within)].filter(seen), frame = (): Promise<void> => new Promise(done => { requestAnimationFrame(() => done()); });
  const mask = (s: CSSStyleDeclaration): string => s.maskImage || s.getPropertyValue('-webkit-mask-image') || 'none', RULE = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\'%3E%3Csvg x=\'';
  const there = (s: CSSStyleDeclaration): boolean => s.content !== 'none' && s.content !== 'normal' && s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
  /** A mask with a picture, a shape cut out, or a triangle made of borders. */
  const drawn = (s: CSSStyleDeclaration): boolean => mask(s).includes('url(') || (s.clipPath !== 'none' && !s.clipPath.startsWith('inset')) || (s.width === '0px' && s.height === '0px' && parseFloat(s.borderLeftWidth) + parseFloat(s.borderTopWidth) + parseFloat(s.borderBottomWidth) > 4);
  const look = (): Button[] => {
    const out: Button[] = [], dpr = devicePixelRatio;
    for (const b of all(ALL_BUTTONS)) {
      delete b.dataset.marks; if (b.matches(none)) continue; const r = b.getBoundingClientRect(); if (r.width < 6 || r.height < 6) continue;
      const css = getComputedStyle(b), said = parseFloat(css.fontSize) > 0 ? b.innerText.trim() : '', words = LETTER.test(said) || !!b.querySelector('kbd'), alone = !words && !b.matches(height), marks: string[] = [], hand: string[] = []; let ruled = false;
      // A drawing over its word, or at the first of several lines, is not meant to be in the middle of the button.
      if (words && css.display.includes('flex') && (css.flexDirection.startsWith('column') || /start|baseline/.test(css.alignItems))) continue;
      const px = (name: string): number => parseFloat(css.getPropertyValue(name)) || 0, low = words ? (px('padding-top') + px('border-top-width') - px('padding-bottom') - px('border-bottom-width')) / 2 : 0;
      for (const at of ['before', 'after'] as const) {
        const p = getComputedStyle(b, `::${at}`); if (!there(p)) continue; const typed = /^"(.+)"$/.exec(p.content)?.[1]?.trim();
        if (typed) { if (!LETTER.test(typed)) hand.push(`a typed ${typed}`); continue; } const missing = at === 'before' && p.maskSize === '100% 100%' && p.position === 'absolute' && !mask(p).includes('url('); if (missing) { hand.push('missing: its name in lone-marks.css is not there'); continue; }
        if (!drawn(p) || ruled) continue; marks.push(at); // After the drawing: the sign in its corner that there is more behind it.
        if (at === 'before' && mask(p).startsWith(RULE) && p.maskSize === '100% 100%' && p.position === 'absolute' && css.position !== 'static' && [p.top, p.right, p.bottom, p.left].every(v => Math.abs(parseFloat(v)) < .02)) ruled = true; else hand.push(`a mark on ::${at} placed by hand`);
      }
      for (const e of b.querySelectorAll<HTMLElement | SVGElement>('*')) {
        delete e.dataset.mark; if (e.parentElement?.closest('svg') || !seen(e)) continue; const tag = e.tagName.toLowerCase();
        const own = getComputedStyle(e), at = e.getBoundingClientRect(), full = mask(own).startsWith(RULE) && own.maskSize === '100% 100%' && [at.left - r.left - px('border-left-width') - px('padding-left'), at.top - r.top - px('border-top-width') - px('padding-top'), r.right - at.right - px('border-right-width') - px('padding-right'), r.bottom - at.bottom - px('border-bottom-width') - px('padding-bottom')].every(v => Math.abs(v) < .02);
        if (full) ruled = true; else if (/^(?:svg|img|canvas)$/.test(tag)) hand.push(`an <${tag}>`); else if (!LETTER.test((e as HTMLElement).innerText ?? '') && [own, ...['::before', '::after'].map(side => getComputedStyle(e, side)).filter(there)].some(drawn)) hand.push(`a <${tag}> cut to a shape`); else continue;
        marks.push('in'); e.dataset.mark = '';
      }
      if (said && !words) hand.push(`a typed ${said.slice(0, 3)}`); if (!marks.length && !hand.length) continue; b.dataset.marks = marks.join(' ');
      const mx = r.left + r.width / 2, my = r.top + r.height / 2, name = `${b.tagName.toLowerCase()}${[...b.classList].map(c => `.${c}`).join('')} “${(b.ariaLabel || said || b.title).replace(/\s+/g, ' ').slice(0, 44)}”`;
      const open = [[mx, my], [r.left + 1.5, my], [r.right - 1.5, my], [mx, r.top + 1.5], [mx, r.bottom - 1.5]].every(([x, y]) => { const e = document.elementFromPoint(x!, y!); return !!e && b.contains(e); });
      out.push({ kind: `${name} ${b.ariaPressed ?? b.ariaExpanded ?? ''} ${Math.round(r.width)}x${Math.round(r.height)}`, name, box: [Math.round(r.left * dpr), Math.round(r.top * dpr), Math.round(r.right * dpr), Math.round(r.bottom * dpr)], low: low * dpr, alone, wrong: !alone ? '' : hand.length ? `its drawing is ${hand.join(' and ')}` : ruled ? '' : 'its drawing is not laid by the shared rule', clear: open && r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight });
    }
    return out;
  };
  let held = { ...store.state }; win.open = () => null;
  const unfold = (): void => { for (const d of document.querySelectorAll<HTMLDetailsElement>('.panel details, dialog[open] details, .sheet details')) if (seen(d)) d.open = true; };
  const back = (): void => {
    for (const x of all('.panel-x:not(.pane-x), .sheet-x, .guide-x, .lv-close, .px-x')) x.click();
    for (let i = 0; i < 2; i++) document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true }));
    // A modal window hears only a real Escape: left open, it lies over every button after it.
    for (const d of document.querySelectorAll<HTMLDialogElement>('dialog[open]')) { d.dispatchEvent(new Event('cancel', { cancelable: true })); if (d.open) d.close(); }
    document.body.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true })); store.set(held);
  };
  win.check = {
    look, back,
    press(what: string | RegExp, nth = 0) { const e = typeof what === 'string' ? all(what)[nth] : all('button, summary, [role="tab"], [role="menuitem"], .menu-item, label').filter(x => what.test(`${x.ariaLabel ?? ''} ${x.innerText}`.trim()))[nth]; if (!e) throw new Error(`nothing to press: ${String(what)}`); e.click(); },
    show(panes: object) { store.set({ show: { ...store.state.show as object, ...panes } }); },
    wear(design: string) { store.set({ look: { ...store.state.look as object, design } }); },
    hold() { held = { ...store.state }; },
    keys: (within: string) => [...new Set(all(within).map(label))],
    /** Press the one of this name, give what it brings a quarter of a second to come, open its folds, and look. */
    async next(within: string, key: string) {
      back(); await frame(); const e = all(within).find(x => label(x) === key); if (!e) return []; const had = all(ALL_BUTTONS).length; e.click();
      for (let i = 0, end = performance.now() + 260; performance.now() < end && (i < 2 || all(ALL_BUTTONS).length === had); i++) await frame();
      unfold(); await frame(); await frame(); return look();
    },
    /** Buttons of odd sizes in odd places, half of them drawn by the shared rule and half with an <svg> in the middle: the check's own test. */
    plant(on: boolean) {
      document.querySelector('.planted')?.remove(); if (!on) return; const field = document.createElement('div'); field.className = 'planted'; field.style.cssText = 'position: fixed; inset: 0; z-index: 2147483647; background: #222;'; document.body.append(field);
      for (let i = 0; i < 48; i++) {
        const b = document.createElement('button'), side = 17 + i % 12 * .75, byRule = i % 2 === 0; b.className = byRule ? 'lone' : ''; b.ariaLabel = `planted ${byRule ? 'by the rule' : 'by hand'} ${i}`;
        b.style.cssText = `position: absolute; left: ${20 + i % 12 * 41.3}px; top: ${20 + Math.floor(i / 12) * 43.7}px; box-sizing: border-box; width: ${side}px; height: ${side}px; min-width: 0; min-height: 0; margin: 0; padding: 0; display: grid; place-items: center; border: 1px solid #888; border-radius: 0; background: #000; color: #fff; --lone: var(--lone-cross-9);`;
        if (!byRule) b.innerHTML = '<svg width="9" height="9" viewBox="0 0 9 9" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M1 1l7 7M8 1L1 8"/></svg>'; field.append(b);
      }
    },
  };
  const style = document.createElement('style'), hide = 'visibility: hidden !important', pink = 'html[data-no-marks="box"] [data-marks]'; document.head.append(style);
  style.textContent = `*, *::before, *::after { transition: none !important; animation: none !important; } html[data-no-marks] [data-marks~="before"]::before, html[data-no-marks] [data-marks~="after"]::after, html[data-no-marks] [data-marks] [data-mark], html[data-no-marks] [data-marks] [data-mark] * { ${hide}; }
    ${pink} { background: #f0f !important; border-color: #f0f !important; border-image: none !important; border-radius: 0 !important; box-shadow: none !important; outline: none !important; filter: none !important; mask: none !important; clip-path: none !important; opacity: 1 !important; color: transparent !important; } ${pink}::before, ${pink}::after, ${pink} * { ${hide}; }`;
}

/** An 8-bit PNG as its bytes of colour. */
function picture(png: Buffer): Picture {
  let at = 8, w = 0, h = 0, n = 4; const parts: Buffer[] = [];
  while (at < png.length) { const size = png.readUInt32BE(at), kind = png.toString('latin1', at + 4, at + 8), data = png.subarray(at + 8, at + 8 + size); if (kind === 'IHDR') { w = data.readUInt32BE(0); h = data.readUInt32BE(4); n = data[9] === 6 ? 4 : 3; } else if (kind === 'IDAT') parts.push(data); at += 12 + size; }
  const raw = zlib.inflateSync(Buffer.concat(parts)), row = w * n, px = Buffer.allocUnsafe(row * h);
  for (let y = 0; y < h; y++) for (let i = 0, filter = raw[y * (row + 1)]!, from = y * (row + 1) + 1, to = y * row; i < row; i++) {
    const a = i >= n ? px[to + i - n]! : 0, b = y ? px[to + i - row]! : 0, v = raw[from + i]!;
    if (filter < 3) { px[to + i] = v + (filter === 1 ? a : filter === 2 ? b : 0); continue; } if (filter === 3) { px[to + i] = v + ((a + b) >> 1); continue; }
    const c = i >= n && y ? px[to + i - row - n]! : 0, p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c); px[to + i] = v + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
  }
  return { w, h, n, px };
}
/** How far the middle of what two pictures differ in is from the middle of a box, right and down, in their pixels; null where they are the same. */
export function offset(one: Picture, two: Picture, [l, t, r, b]: Box): Off {
  const across = new Float64Array(r - l), down = new Float64Array(b - t); let most = 0;
  for (let y = t; y < b; y++) for (let x = l; x < r; x++) { const i = (y * one.w + x) * one.n, d = Math.max(Math.abs(one.px[i]! - two.px[i]!), Math.abs(one.px[i + 1]! - two.px[i + 1]!), Math.abs(one.px[i + 2]! - two.px[i + 2]!)); most = Math.max(most, d); across[x - l] = Math.max(across[x - l]!, d); down[y - t] = Math.max(down[y - t]!, d); }
  if (most < 12) return null;
  // An edge pixel counts by how much of it is covered. Fainter than a fifth is the button's own corners and letters, which no two pictures smooth alike.
  const middle = (line: Float64Array): number => { let i = 0, j = line.length - 1; const faint = most * .2; while (line[i]! < faint) i++; while (line[j]! < faint) j--; return (i + 1 - line[i]! / most + j + line[j]! / most) / 2 - line.length / 2; };
  return [middle(across), middle(down)];
}
/** The box as it was painted, all in one colour: the browser moves its edges to whole pixels, and may move a window's with it. */
function painted(p: Picture, box: Box): Box {
  const x = Math.floor((box[0] + box[2]) / 2), y = Math.floor((box[1] + box[3]) / 2), pink = (u: number, v: number): boolean => { const i = (v * p.w + u) * p.n; return u >= 0 && v >= 0 && u < p.w && v < p.h && p.px[i]! > 170 && p.px[i + 1]! < 90 && p.px[i + 2]! > 170; };
  if (!pink(x, y)) return box; let l = x, r = x, t = y, b = y; while (pink(l - 1, y)) l--; while (pink(r + 1, y)) r++; while (pink(x, t - 1)) t--; while (pink(x, b + 1)) b++;
  const found: Box = [l, t, r + 1, b + 1]; return found.every((v, i) => Math.abs(v - box[i]!) <= 2) ? found : box;
}

const sleep = (ms: number): Promise<void> => new Promise(done => { setTimeout(done, ms); });
const CHROMES = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/usr/bin/google-chrome', '/usr/bin/chromium', '/usr/bin/chromium-browser'];
const TYPES: Record<string, string> = { html: 'text/html', js: 'text/javascript', css: 'text/css', json: 'application/json', wasm: 'application/wasm', png: 'image/png', svg: 'image/svg+xml', webmanifest: 'application/manifest+json' };

async function serve(from: string): Promise<{ address: string; close(): void }> {
  if (/^https?:/.test(from)) return { address: from, close() {} };
  const root = path.resolve(from); if (!fs.existsSync(path.join(root, 'index.html'))) throw new Error(`no page in ${root}: build it first`);
  const server = http.createServer((ask, answer) => {
    const name = decodeURIComponent(new URL(ask.url!, 'http://page').pathname), file = path.join(root, name.endsWith('/') ? `${name}index.html` : name);
    if (!file.startsWith(root) || !fs.existsSync(file) || !fs.statSync(file).isFile()) { answer.statusCode = 404; answer.end(); return; }
    answer.setHeader('content-type', TYPES[path.extname(file).slice(1)] ?? 'application/octet-stream'); fs.createReadStream(file).pipe(answer);
  });
  await new Promise<void>(done => { server.listen(0, '127.0.0.1', done); });
  return { address: `http://127.0.0.1:${(server.address() as { port: number }).port}/`, close: () => { server.close(); server.closeAllConnections(); } };
}

/** The page in a Chrome of its own, whose screen really has this scale; it reaches nothing but the page's own address. */
async function open(address: string, scale: number, phone: boolean) {
  const chrome = CHROMES.find(c => c && fs.existsSync(c)); if (!chrome) throw new Error('no Chrome here (CHROME_PATH names one)');
  const [width, height] = phone ? [412, 880] : [1716, 1030], profile = fs.mkdtempSync(path.join(os.tmpdir(), 'buttons-check-'));
  const program = spawn(chrome, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${profile}`, '--no-first-run', '--no-default-browser-check', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disable-lcd-text',
    `--window-size=${width},${height}`, `--force-device-scale-factor=${scale}`, `--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE ${new URL(address).hostname}`, ...(process.env.CI ? ['--no-sandbox'] : []), 'about:blank'], { stdio: 'ignore' });
  process.once('exit', () => { program.kill(); });
  const close = async (): Promise<void> => { program.kill(); for (let i = 0; i < 20; i++) { await sleep(150); try { fs.rmSync(profile, { recursive: true, force: true }); return; } catch { /* still held */ } } };
  try {
    const port = path.join(profile, 'DevToolsActivePort'); for (let i = 0; i < 300 && !(fs.existsSync(port) && fs.readFileSync(port, 'utf8').includes('\n')); i++) await sleep(100);
    const pages = await (await fetch(`http://127.0.0.1:${fs.readFileSync(port, 'utf8').split('\n')[0]}/json/list`)).json() as { type: string; webSocketDebuggerUrl: string }[];
    const socket = new WebSocket(pages.find(p => p.type === 'page')!.webSocketDebuggerUrl); await new Promise((done, fail) => { socket.onopen = done; socket.onerror = () => fail(new Error('Chrome does not answer')); });
    let last = 0; const waiting = new Map<number, { done(v: unknown): void; fail(e: Error): void }>();
    socket.onmessage = event => { const m = JSON.parse(String(event.data)) as { id?: number; result?: unknown; error?: { message: string } }, w = m.id === undefined ? undefined : waiting.get(m.id); if (!w) return; waiting.delete(m.id!); if (m.error) w.fail(new Error(m.error.message)); else w.done(m.result); };
    socket.onclose = () => { for (const w of waiting.values()) w.fail(new Error('Chrome has gone')); };
    const send = <T,>(method: string, params: object = {}): Promise<T> => new Promise((done, fail) => { waiting.set(++last, { done: done as (v: unknown) => void, fail }); socket.send(JSON.stringify({ id: last, method, params })); });
    const run = async <T,>(code: string): Promise<T> => { const r = await send<{ result: { value: T }; exceptionDetails?: { text: string; exception?: { description?: string } } }>('Runtime.evaluate', { expression: code, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error((r.exceptionDetails.exception?.description ?? r.exceptionDetails.text).split('\n')[0]); return r.result.value; };
    if (phone) { await send('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: 0, mobile: true }); await send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 5 }); }
    await send('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-reduced-motion', value: 'reduce' }] });
    await send('Page.enable'); await send('Page.navigate', { url: `${address}?tour=0&persist=0&source=browser` });
    for (let i = 0; ; i++) { if (await run<boolean>('!!window.__hlm?.store && !!document.querySelector("button")').catch(() => false)) break; if (i > 400) throw new Error('the page does not start'); await sleep(150); }
    if (Math.abs(await run<number>('devicePixelRatio') - scale) > .01) throw new Error('this Chrome does not take the scale');
    const kept = (asks: string): string => JSON.stringify(KEPT.filter(k => k.asks === asks).map(k => k.button).join(', ')); await sleep(900); await run(`(${String(inPage)})(${kept('none')}, ${kept('height')})`);
    /** Where the drawings of these buttons are; `well`: in the box as it was painted. */
    const offsets = async (boxes: readonly Box[], well: boolean): Promise<Off[]> => {
      if (!boxes.length) return []; const edge = (i: 0 | 1 | 2 | 3): number => (i < 2 ? Math.min : Math.max)(...boxes.map(b => b[i])) / scale;
      // A picture of the part of the page they are in, a third of the time of a whole one. Every 20 CSS pixels are a whole number of the screen's at any scale.
      const x = Math.max(0, Math.floor(edge(0) / 20 - .3) * 20), y = Math.max(0, Math.floor(edge(1) / 20 - .3) * 20), clip = { x, y, width: Math.ceil((edge(2) - x) / 20 + .3) * 20, height: Math.ceil((edge(3) - y) / 20 + .3) * 20, scale: 1 }, at = boxes.map(([l, t, r, b]): Box => [l - x * scale, t - y * scale, r - x * scale, b - y * scale]);
      const shot = async (without: string): Promise<Picture> => { await run(without ? `document.documentElement.dataset.noMarks = '${without}'` : 'delete document.documentElement.dataset.noMarks'); return picture(Buffer.from((await send<{ data: string }>('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true, clip })).data, 'base64')); };
      const on = await shot(''), without = await shot('marks'), box = well ? await shot('box') : null; await run('delete document.documentElement.dataset.noMarks'); return at.map(b => offset(on, without, box ? painted(box, b) : b));
    };
    return { run, close, offsets };
  } catch (error) { await close(); throw error; }
}

const told = (b: Button, off: Off, scale: number): string => {
  if (!off) return b.alone ? 'it shows nothing' : ''; const say = (n: number, one: string, other: string): string => Math.abs(n) > near(b.alone, scale) ? `${Math.abs(n).toFixed(1)} screen pixels ${n > 0 ? one : other}` : '';
  const parts = [b.alone ? say(off[0], 'right', 'left') : '', say(off[1] - b.low, 'low', 'high')].filter(Boolean); return parts.length ? `its drawing is ${parts.join(' and ')}` : '';
};
/** `hidden`: buttons seen but never measured, out of the window's edge or under something else. */
interface Found { looked: number; hidden: number; faults: { place: string; button: string; wrong: string; measured: boolean }[]; missed: string[]; /** The pixels of the planted buttons say what they should. */ proven?: boolean }
async function visit(v: Visit, address: string, asked: number | undefined, styled: string): Promise<Found> {
  const scale = asked ?? (v.phone ? 3 : 1.5), page = await open(address, scale, !!v.phone), found: Found = { looked: 0, hidden: 0, faults: [], missed: [] }, seen = new Set<string>(), pressed = new Set<string>(), hidden = new Set<string>();
  const judge = async (place: string, all: readonly Button[]): Promise<void> => {
    for (const b of all) if (!b.clear) hidden.add(b.kind);
    const now = all.filter(b => !seen.has(b.kind) && (b.clear || b.wrong)); if (!now.length) return; const clear = now.filter(b => b.clear), wrong = new Map(now.map(b => [b.kind, b.wrong]));
    if (clear.length) {
      const off = await page.offsets(clear.map(b => b.box), false), doubt = new Set(clear.filter((b, i) => !b.wrong && told(b, off[i]!, scale)).map(b => b.kind));
      // Again, where it stands by then and in the box as it was painted, so that a thing in motion is not taken for a fault.
      if (doubt.size) { await sleep(250); const again = (await page.run<Button[]>('check.look()')).filter(b => b.clear && doubt.has(b.kind)), sure = await page.offsets(again.map(b => b.box), true); again.forEach((b, i) => wrong.set(b.kind, told(b, sure[i]!, scale))); }
    }
    for (const b of now) { seen.add(b.kind); found.looked++; const w = wrong.get(b.kind); if (w) found.faults.push({ place: `${v.name}, ${place}`, button: b.name, wrong: w, measured: !b.wrong }); }
  };
  try {
    if (v.plants && !asked) {
      await page.run('check.plant(true)'); const all = (await page.run<Button[]>('check.look()')).filter(b => b.name.includes('planted')), off = await page.offsets(all.map(b => b.box), true), by = (how: string) => all.map((b, i) => ({ b, off: told(b, off[i]!, scale) })).filter(x => x.b.name.includes(how)), rule = by('by the rule'), hand = by('by hand');
      found.proven = rule.length === 24 && hand.length === 24 && rule.every(x => !x.b.wrong && !x.off) && hand.every(x => x.b.wrong) && hand.filter(x => x.off).length >= 6; await page.run('check.plant(false)');
    }
    if (styled) { await page.run(`{ const { store } = window.__hlm, s = ${styled}; store.set({ ...(s.design ? { look: { ...store.state.look, design: s.design } } : {}), ...(s.theme ? { theme: s.theme, themePicked: true } : {}) }); check.hold(); }`); await sleep(400); }
    for (const p of v.places) {
      try { if (p.go) { await page.run(`(async () => { const { store, views } = window.__hlm, wait = ms => new Promise(r => setTimeout(r, ms)); ${p.go} })()`); await sleep(p.wait ?? 300); } } catch (error) { found.missed.push(`${v.name}, ${p.name}: ${error instanceof Error ? error.message : String(error)}`); await page.run('check.back()'); continue; }
      await judge(p.name, await page.run('check.look()')); if (!p.press) { await page.run('check.back()'); continue; }
      await page.run('check.hold()'); const within = JSON.stringify(p.press);
      for (const key of await page.run<string[]>(`check.keys(${within})`)) { if (pressed.has(key)) continue; pressed.add(key); await judge(`after a press on ${key.split('|')[1] || key.split('|')[0]!}`, await page.run(`check.next(${within}, ${JSON.stringify(key)})`)); }
      await page.run('check.back()');
    }
  } finally { await page.close(); }
  found.hidden = [...hidden].filter(kind => !seen.has(kind)).length; return found;
}

async function main(args: readonly string[]): Promise<void> {
  const value = (name: string): string | undefined => { const i = args.indexOf(name); return i < 0 ? undefined : args[i + 1]; }, from = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--')) ?? 'dist', only = value('--only'), one = VISITS.find(v => v.name === value('--visit'));
  if (one) {
    process.once('disconnect', () => { process.exit(); });
    const scale = value('--scale'), styled = value('--design') || value('--theme') ? JSON.stringify({ design: value('--design'), theme: value('--theme') }) : '', told = await visit(one, from, scale ? Number(scale) : undefined, styled).catch((error: unknown): string => error instanceof Error ? error.message : String(error));
    process.send!(told, () => { process.disconnect(); }); return;
  }
  // Each visit in a program of its own: to read a picture takes a tenth of a second, in which the others would stand still.
  const site = await serve(from), left = VISITS.filter(v => !only || v.name.includes(only)), all: Found[] = [], began = Date.now(), at = (): number => Math.round((Date.now() - began) / 1000), kept = args.filter((a, i) => (a.startsWith('--') ? a : args[i - 1] ?? '').startsWith('--') && ![a, args[i - 1]].includes('--only'));
  const visitApart = (v: Visit): Promise<Found | string> => new Promise(done => { const program = fork(process.argv[1]!, [site.address, '--visit', v.name, ...kept]); let told: Found | string = 'its program stopped'; program.on('message', m => { told = m as Found | string; }); program.on('exit', () => { done(told); }); });
  try {
    await Promise.all(Array.from({ length: Math.min(6, Math.max(4, os.availableParallelism() >> 1)) }, async () => { for (let v = left.shift(); v; v = left.shift()) {
      const f = at() > LONG ? `${at()} seconds have gone` : await visitApart(v); if (typeof f === 'string') { console.log(`::warning::Buttons: ${v.name} was not looked at (${f})`); continue; } all.push(f); console.log(`${v.name}: ${f.looked} buttons with a drawing, ${f.faults.length} wrong${f.hidden ? `, ${f.hidden} more out of sight and not measured` : ''} (${at()} s)`);
    } }));
  } finally { site.close(); }
  for (const m of all.flatMap(f => f.missed)) console.log(`  not looked at: ${m}`);
  const blind = all.some(f => f.proven === false), faults = [...new Map(all.flatMap(f => f.faults).map(f => [f.button + f.wrong, f])).values()].filter(f => !blind || !f.measured);
  if (blind) console.log('::warning::Buttons: the pixels were not trusted. In this browser a drawing laid by hand does not measure as off, or one laid by the shared rule does.');
  if (!faults.length) return;
  console.error(['', 'What these buttons show is not in the middle of them, or is laid in a way that is off at one scale of the screen or another:', ...faults.map(f => `  ${f.button}\n      ${f.wrong} (${f.place})`), '',
    'This is not published. Name the button in the two lists of src/app/lone-marks.css and its drawing in its own rule, or make it with lone() (src/app/ui/lone.ts); the head of that file says how. Then: npm run buttons:check',
    'A run of the workflow by hand publishes without this check.'].join('\n'));
  if (process.env.GITHUB_ACTIONS) console.log('::error::Not published: the drawing of a button is not in its middle. The log names the button and what to do.');
  process.exitCode = 1;
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) await main(process.argv.slice(2));
