import test from 'node:test';
import assert from 'node:assert/strict';
import { FakePage } from './fake-dom.mts';
import { contrastRatio, mixHex } from '../src/app/colour.ts';
import { PALETTES } from '../src/app/theme.ts';
import { CREST, PACE, createSheetWaves, type WaveLook } from '../src/app/glass/sheet-waves.ts';
import { GAP_MS, HEIGHT, MAX_SWELLS, SHADE, TONE, beat, createSea, crosses, stillSwell, swellAt, swellFrom, type Sea, type SwellNow } from '../src/app/glass/swell.ts';
import { crestAt, laySwells, mostUnder, shadeAt, swellSurface } from '../src/app/glass/swell-light.ts';

/** The windows the swells are tried over: a large screen, a laptop's, a small one, a phone's, a phone on its side. */
const WINDOWS = [[2560, 1313], [1707, 930], [1280, 720], [390, 844], [844, 390]] as const;

/** Numbers that look random and are the same in every run. */
function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (s * 1664525 + 1013904223) >>> 0; return s / 2 ** 32; };
}
/** The edge a place lies beyond, on the window stretched to a square: the side a swell comes from. */
function sideOf(x: number, y: number, w: number, h: number): string {
  const dx = (x - w / 2) / w, dy = (y - h / 2) / h;
  return Math.abs(dx) > Math.abs(dy) ? (dx < 0 ? 'left' : 'right') : dy < 0 ? 'top' : 'bottom';
}

test('a swell comes from beyond the window, comes up out of sight, crosses all of it with whatever stands in the middle, and is gone', () => {
  for (const [w, h] of WINDOWS) {
    const random = rng(w), box = [w / 2 - w / 5, h / 2 - h / 4, 2 * w / 5, h / 2] as const;
    for (let i = 0; i < 300; i++) {
      const s = swellFrom(i / 300, w, h, 1_000, random), name = `${w}x${h} from ${s.turn.toFixed(2)}`;
      assert.ok(s.x < 0 || s.x > w || s.y < 0 || s.y > h, `${name}: (${s.x.toFixed()}, ${s.y.toFixed()}) is no place on the window`);
      assert.ok(s.near - s.from > 1.5 * s.width, `${name}: its crest sets out well outside`);
      const first = swellAt(s, 1_000)!;
      assert.equal(first.amp, 0, 'from nothing');
      let last = first, passed = 0, most = 0, t = 1_000;
      for (; ;) {
        const now = swellAt(s, t += 33);
        if (!now) break;
        assert.ok(now.reach > last.reach && Math.abs(now.amp - last.amp) < 0.02, `${name}: no start and no end anyone sees, at ${t}`);
        if (crosses(now, ...box)) passed++;
        most = Math.max(most, now.amp); last = now;
      }
      assert.ok(most <= HEIGHT[1] && most > 0.4, `${name}: stands ${most.toFixed(2)} high`);
      assert.ok(last.amp < 0.001, 'to nothing');
      for (const [cx, cy] of [[0, 0], [w, 0], [0, h], [w, h]] as const) assert.ok(last.reach > Math.hypot(cx - s.x, cy - s.y), `${name}: over every corner`);
      assert.ok(passed * 33 > 3_000, `${name}: over the Studio for ${passed * 33} ms`);
      assert.ok(t < 75_000, `${name}: gone after ${t} ms`);
    }
  }
});

test('no two swells running come from the same side or after the same pause, and there are never more than two', () => {
  const constant = [0, 0.25, 0.5, 0.75, 0.999999].map(v => () => v), STEP = 50;
  for (const [w, h] of WINDOWS) for (const random of [rng(7), rng(8), ...constant]) {
    const sea = createSea(() => ({ w, h }), random), starts: { at: number; side: string; late: boolean }[] = [];
    let known = new Set<string>(), full = false;
    for (let t = 5_000; t < 1_200_000; t += STEP) {
      const now = sea.at(t), here = new Set(now.map(s => `${s.x},${s.y}`));
      assert.ok(now.length <= MAX_SWELLS);
      for (const s of now) if (!known.has(`${s.x},${s.y}`)) starts.push({ at: t, side: sideOf(s.x, s.y, w, h), late: full });
      known = here; full = now.length === MAX_SWELLS;
    }
    assert.equal(starts[0]!.at, 5_000, 'the first sets out as the Studio opens');
    assert.ok(starts.length > 30);
    // One that would have been the third waits for the first to be gone: its pause is a longer one.
    const pauses = starts.slice(1).map((s, i) => ({ ms: s.at - starts[i]!.at, late: s.late }));
    starts.slice(1).forEach((s, i) => assert.notEqual(s.side, starts[i]!.side, `twice running from the ${s.side}`));
    for (const p of pauses) assert.ok(p.ms >= GAP_MS[0] && (p.late || p.ms <= GAP_MS[1] + STEP), `a pause of ${p.ms} ms`);
    pauses.slice(1).forEach((p, i) => { if (!p.late && !pauses[i]!.late) assert.ok(Math.abs(p.ms - pauses[i]!.ms) >= (GAP_MS[1] - GAP_MS[0]) / 4 - STEP, `${pauses[i]!.ms} ms, then ${p.ms} ms`); });
  }
  const sides = new Set<string>(), sea = createSea(() => ({ w: 1707, h: 930 }), rng(3));
  for (let t = 0; t < 900_000; t += 500) for (const s of sea.at(t)) sides.add(sideOf(s.x, s.y, 1707, 930));
  assert.deepEqual([...sides].sort(), ['bottom', 'left', 'right', 'top'], 'they come from all round');
});

test('the swells are no less calm than the rings of the live page, and between them there is nothing to draw', () => {
  // How long a place waits from one crest to the next (sheet-waves.ts): what the eye's edge answers to.
  for (const [w, h] of WINDOWS) for (let i = 0; i < 200; i++) {
    const s = swellFrom(i / 200, w, h, 0, rng(i));
    assert.ok(Math.PI * s.width / s.pace >= Math.PI * CREST / PACE, `a wave every ${(Math.PI * s.width / s.pace).toFixed(1)} s`);
  }
  const sea = createSea(() => ({ w: 390, h: 844 }), () => 0.9);
  assert.equal(sea.at(0).length, 1);
  assert.equal(sea.wait(10), 0, 'one is under way');
  let t = 0;
  while (t < 60_000 && sea.at(t).length) t += 33;
  const next = Math.ceil(t + sea.wait(t));
  assert.ok(next > t + 1_000 && next <= GAP_MS[1], `gone after ${t} ms, and then a rest`);
  assert.equal(sea.at(next - 5).length, 0);
  assert.equal(sea.at(next).length, 1, 'the next one is there when it said');
  sea.still();
  assert.equal(sea.wait(next), 0);
  assert.equal(sea.at(next).length, 1, 'after Solid it begins as after opening');
  // Two that draw them, begun at different times, draw in the same frames, 25 a second at most.
  for (const hz of [42, 60, 144]) {
    const drawnFrom = (from: number): number[] => { const out: number[] = []; let last = -Infinity; for (let i = from; i < 10 * hz; i++) { const at = 1000 * i / hz; if (beat(at) !== beat(last)) { out.push(i); last = at; } } return out; };
    const a = drawnFrom(0), b = drawnFrom(hz + 1);
    assert.deepEqual(b.slice(1), a.slice(a.length - b.length + 1), `${hz} frames a second`);
    assert.ok(a.length <= 250 && a.length >= 200);
  }
});

test('with reduced motion one swell lies still across the small picture', () => {
  for (const [w, h] of [[740, 450], [370, 216]] as const) {
    const s = stillSwell(w, h), middle = Math.hypot(w / 2 - s.x, h / 2 - s.y);
    assert.ok(Math.abs(middle - s.reach) < 1, 'its crest goes through the middle');
    assert.ok(s.x < 0 && s.y > h && crosses(s, 0, 0, w, h));
    assert.deepEqual(stillSwell(w, h), s);
  }
});

test('the light of a swell: a crest and two fainter ones behind it; on a light page a clear crest between two shades', () => {
  for (const soft of [1.9, 4, 7]) {
    assert.ok(Math.abs(crestAt(0, soft) - 1) < 0.01);
    assert.ok(crestAt(-Math.PI, soft) < 0.4 && crestAt(-2 * Math.PI, soft) < crestAt(-Math.PI, soft));
    assert.ok(crestAt(1.7, soft) < 0.01, 'nothing runs ahead of it');
    assert.ok(shadeAt(0, soft) < 0.01 && shadeAt(-1.5, soft) > 0.5 && shadeAt(1.6, soft) > 0.2);
  }
});

test('texts that stand on the Studio\'s own see-through surface can be read in the strongest light a swell throws on it, in every theme', () => {
  const hex = (c: readonly number[]): string => `#${c.map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
  let dark = 0, light = 0;
  for (const [name, p] of Object.entries(PALETTES)) {
    const most = mostUnder(p.panel, [p.text, p.muted], p.dark), lit = mixHex(p.panel, hex(p.dark ? TONE : SHADE), most);
    for (const text of [p.text, p.muted]) assert.ok(contrastRatio(text, lit) >= Math.min(4.6, contrastRatio(text, p.panel)) - 0.05, `${name}: ${text} on ${lit} has ${contrastRatio(text, lit).toFixed(2)}`);
    assert.ok(most >= 0 && most <= 0.42);
    if (p.dark) dark = Math.max(dark, most); else light = Math.max(light, most);
  }
  assert.ok(dark > 0.08 && light > 0.08, 'and it is seen');
});

/** A 2D canvas that only writes down what light is laid on it. */
function recorder(): { canvas: HTMLCanvasElement; fills: { alpha: number; box: number[] }[]; clears: () => number; stops: () => number } {
  const fills: { alpha: number; box: number[] }[] = [];
  let clears = 0, stops = 0;
  const ctx = {
    globalAlpha: 1, fillStyle: '', setTransform() {}, clearRect() { clears++; }, fillRect(...box: number[]) { fills.push({ alpha: ctx.globalAlpha, box }); },
    createRadialGradient: (_x: number, _y: number, r0: number, _x1: number, _y1: number, r1: number) => { assert.ok(r0 >= 0 && r1 > r0); return { addColorStop(at: number, colour: string) { assert.ok(at >= 0 && at <= 1 && /^rgba\(\d+,\d+,\d+,[01]\.\d+\)$/.test(colour), `${at} ${colour}`); stops++; } }; },
  };
  return { canvas: { width: 0, height: 0, style: {}, getContext: () => ctx } as unknown as HTMLCanvasElement, fills, clears: () => clears, stops: () => stops };
}

test('the light is laid only where a swell is, and what the Studio\'s surface takes of it has a most', () => {
  const near: SwellNow = { x: -200, y: 300, reach: 500, width: 100, amp: 0.6 }, far: SwellNow = { ...near, reach: 3_000 }, r = recorder(), ctx = r.canvas.getContext('2d')!;
  for (const kind of ['glow', 'shade', 'wash'] as const) laySwells(ctx, [near, far], { kind, soft: 3, split: 0.1, gain: 0.5 }, 0, 0, 400, 400);
  assert.deepEqual(r.fills.map(f => [f.alpha, ...f.box]), Array.from({ length: 3 }, () => [0.3, 0, 0, 400, 400]), 'the one that has passed costs nothing');
  assert.equal(ctx.globalAlpha, 1);
  assert.ok(r.stops() > 60);
  for (const most of [undefined, 0.1]) {
    const s = recorder(), surface = swellSurface(s.canvas, true, most), box = { x: 100, y: 100, w: 1152, h: 704 };
    surface.show([far], box);
    assert.deepEqual([s.fills.length, s.clears()], [0, 0], 'nothing is touched while no swell is there');
    surface.show([near, { ...near, amp: 1.5 }], box);
    const cap = Number(s.canvas.style.opacity);
    assert.ok(cap <= (most ?? 0.42) + 1e-9 && s.fills.length === 2 && s.fills.every(f => f.alpha <= 1), 'the canvas itself is the most, whatever lies over whatever');
    assert.ok(s.canvas.width * s.canvas.height < 20_000, 'and small');
    const clears = s.clears();
    surface.clear(); surface.clear();
    assert.equal(s.clears(), clears + 1, 'cleared once, when the swells stop');
  }
});

/** A card that notes what it is asked to draw, a page whose frames and clock the test moves, and a sheet on it. */
function sheet(o: { sea?: Sea; swells?: (now: readonly SwellNow[]) => void } = {}, size: readonly [number, number] = [1280, 800]) {
  const page = new FakePage(), away = page.install(), kept = { performance: globalThis.performance, setTimeout: globalThis.setTimeout, clearTimeout: globalThis.clearTimeout, raf: globalThis.requestAnimationFrame, caf: globalThis.cancelAnimationFrame, info: console.info };
  const consts = new Map<string, number>(), constant = (n: string): number => { if (!consts.has(n)) consts.set(n, consts.size + 1); return consts.get(n)!; };
  const drawn: { at: number; n: number; rings: number[][]; shapes: number[][] }[] = [], sources: string[] = [], timers = new Map<number, { at: number; run: () => void }>(), frames = new Map<number, (t: number) => void>();
  [window.innerWidth, window.innerHeight] = size;
  let now = 10_000, id = 0, n = 0, rings: number[] = [], shapes: number[] = [], lost = false, gone = 0;
  const calls: Record<string, (...a: any[]) => unknown> = {
    getExtension: name => (name === 'WEBGL_lose_context' ? { loseContext: () => { gone++; } } : null), isContextLost: () => lost,
    createShader: () => ({}), shaderSource: (_s, text) => { sources.push(text); }, createProgram: () => ({}), getProgramParameter: () => true, getUniformLocation: (_p, name) => name,
    uniform1i: (loc, v) => { if (loc === 'n') n = v; }, uniform4fv: (_l, v) => { rings = [...v]; }, uniform2fv: (_l, v) => { shapes = [...v]; },
    drawArrays: () => { drawn.push({ at: now, n, rings: Array.from({ length: n }, (_, i) => rings.slice(4 * i, 4 * i + 4)), shapes: Array.from({ length: n }, (_, i) => shapes.slice(2 * i, 2 * i + 2)) }); },
  };
  const gl = new Proxy({}, { get: (_t, name) => typeof name !== 'string' ? undefined : /^[A-Z0-9_]+$/.test(name) ? constant(name) : calls[name] ?? (() => ({})) });
  Object.assign(globalThis, {
    performance: { now: () => now }, console: Object.assign(console, { info: () => {} }),
    setTimeout: (run: () => void, ms: number) => { timers.set(++id, { at: now + ms, run }); return id; }, clearTimeout: (t: number) => { timers.delete(t); },
    requestAnimationFrame: (run: (t: number) => void) => { frames.set(++id, run); return id; }, cancelAnimationFrame: (f: number) => { frames.delete(f); },
  });
  const canvas = Object.assign(document.createElement('canvas'), { getContext: () => gl }) as unknown as HTMLCanvasElement, said: boolean[] = [];
  const look: WaveLook = { clear: false, picture: 0.5, rim: 0.7, split: 0.6, inside: 0.3, frost: 0.2, ribs: false };
  const waves = createSheetWaves(canvas, { dark: true, buy: [0, 1, 0], sell: [1, 0, 0] }, { studio: () => ({ x: 300, y: 100, w: 700, h: 500 }), gain: () => 0.75, changed: () => { said.push(waves.ready); }, ...o })!;
  return {
    waves, look, canvas, drawn, sources, said, timers, frames, gone: () => gone,
    hide(on: boolean) { (document as unknown as { hidden: boolean }).hidden = on; for (const fn of [...(page.listeners.get('visibilitychange') ?? [])]) fn({} as never); },
    /** Let `ms` go by, a frame every `step`. */
    run(ms: number, step = 1000 / 60) {
      for (const end = now + ms; now < end;) {
        now += step;
        for (const [k, t] of [...timers]) if (t.at <= now) { timers.delete(k); t.run(); }
        for (const [k, run] of [...frames]) { frames.delete(k); run(now); }
      }
    },
    away() { waves.destroy(); Object.assign(globalThis, { performance: kept.performance, setTimeout: kept.setTimeout, clearTimeout: kept.clearTimeout, requestAnimationFrame: kept.raf, cancelAnimationFrame: kept.caf }); console.info = kept.info; away(); },
  };
}

test('over a view without trades the sheet draws the sea\'s swells and nothing else, 25 times a second at most and only while one is under way', () => {
  // On this window a swell takes 24 seconds from first to last, and with these numbers the next sets out after 34.
  const told: number[] = [], h = sheet({ sea: createSea(() => ({ w: 390, h: 844 }), () => 0.9), swells: now => { told.push(now.length); } }, [390, 844]);
  try {
    assert.doesNotMatch(h.sources[1]!.slice(h.sources[1]!.indexOf('void main')), /buyC|sellC/, 'neither side\'s colour is in it');
    h.waves.show(h.look);
    h.run(2_000);
    assert.ok(h.drawn.length >= 45 && h.drawn.length <= 51, `${h.drawn.length} drawings in two seconds`);
    const { n, rings, shapes } = h.drawn.at(-1)!;
    assert.ok(n === 1 && rings[0]![0]! > 390 && rings[0]![1]! < 0, 'one swell, round a place beyond the window');
    assert.ok(shapes[0]![0]! > 0.2 && shapes[0]![0]! <= HEIGHT[1], 'at the person\'s Strength');
    assert.equal(told.at(-1), 1, 'and the Studio\'s surface is told of it');
    h.run(26_000);
    assert.equal(h.frames.size, 0, 'it is gone, and no frame is asked for');
    assert.deepEqual([h.drawn.at(-1)!.n, told.at(-1), h.timers.size], [0, 0, 1], 'one drawing more, without it, and a timer for the next');
    const rest = h.drawn.length;
    h.run(4_000);
    assert.equal(h.drawn.length, rest);
    h.run(4_000);
    assert.ok(h.drawn.length > rest && h.drawn.at(-1)!.n === 1, 'which wakes it');
    // Solid: gone at once, and nothing more comes.
    h.waves.calm(); h.waves.show({ ...h.look, still: true });
    h.run(100);
    const solid = h.drawn.length;
    assert.equal(h.drawn.at(-1)!.n, 0);
    h.run(60_000);
    assert.equal(h.drawn.length, solid);
    // Under a Studio that covers the window nothing is drawn either.
    h.waves.show(h.look); h.run(200);
    assert.ok(h.drawn.length > solid && h.drawn.at(-1)!.n === 1, 'back in glass it begins as after opening');
    h.waves.show(null); h.run(100);
    const covered = h.drawn.length;
    h.run(60_000);
    assert.equal(h.drawn.length, covered);
  } finally { h.away(); }
});

test('the swells stop with a hidden page and a closed Studio, and for good on a computer that cannot keep up', () => {
  const sea = (): Sea => createSea(() => ({ w: 1280, h: 800 }), rng(5));
  let h = sheet({ sea: sea() });
  try {
    h.waves.show(h.look); h.run(3_000);
    h.hide(true);
    assert.deepEqual([h.frames.size, h.timers.size], [0, 0], 'hidden: neither a frame nor a timer');
    const before = h.drawn.length;
    h.run(20_000);
    assert.equal(h.drawn.length, before);
    h.hide(false); h.run(500);
    assert.ok(h.drawn.length > before);
    h.waves.destroy();
    assert.deepEqual([h.frames.size, h.timers.size, h.gone()], [0, 0, 1], 'closed: nothing is left, the card is given back');
  } finally { h.away(); }
  h = sheet({ sea: sea() });
  try {
    h.waves.show(h.look); h.run(1_000);
    assert.equal(h.waves.ready, true);
    h.run(6_000, 60);
    assert.equal(h.waves.ready, false, 'frames of 60 ms on end');
    assert.deepEqual(h.said, [true, false], 'and the calm picture is asked for again');
    assert.deepEqual([h.frames.size, h.timers.size], [0, 0]);
  } finally { h.away(); }
});

test('the sheet over the live page is what it was: the orders\' rings in their sides\' colours, from where the orders are, and no swell', () => {
  const h = sheet();
  try {
    assert.match(h.sources[1]!.slice(h.sources[1]!.indexOf('void main')), /sellC : buyC/);
    h.waves.show(h.look); h.run(200);
    const still = h.drawn.length;
    h.run(60_000);
    assert.equal(h.drawn.length, still, 'without an order nothing is drawn');
    assert.equal(h.timers.size, 0, 'and nothing is waited for');
    h.waves.order(400, 300, 900_000, 50_000, 1); h.run(1_000);
    assert.deepEqual(h.drawn.at(-1)!.rings.map(r => [r[0], r[1], r[3]]), [[400, 300, 1]]);
    h.waves.ring(0.8); h.run(100);
    assert.deepEqual(h.drawn.at(-1)!.rings.map(r => r[3]), [1, 2], 'and the Studio\'s own');
  } finally { h.away(); }
});
