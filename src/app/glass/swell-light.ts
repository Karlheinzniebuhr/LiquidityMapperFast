import { lightness, mixHex } from '../colour.ts';
import { textLimit } from './surface.ts';
import { AHEAD, BEHIND, SHADE, TONE, crosses, type SwellNow } from './swell.ts';

/**
 * The light of the swells (swell.ts) where a 2D canvas draws it: over the glass of the Studio's small picture, and on the Studio's own surface, so that a
 * wave is seen to cross the window and not to run round it. It is a gradient round the swell's middle with the sheet's own profile across it: a crest and
 * two fainter ones behind, their colours a little apart. `glow` is light added to a dark page. A light page takes none, so there a swell is the soft shade
 * on both sides of a crest left clear (`shade`), and on its glass, which has a tint to be seen against, a wash of the light's colour (`wash`).
 */
export type SwellLight = 'glow' | 'shade' | 'wash';

/** The light at `x` half widths ahead of a crest, as the sheet's shader has it (sheet-waves.ts `line`); `soft`: the smaller, the wider the crest. */
export const crestAt = (x: number, soft: number): number =>
  Math.exp(-x * x * soft) + 0.34 * Math.exp(-((x + Math.PI) ** 2) * soft) + 0.1 * Math.exp(-((x + 2 * Math.PI) ** 2) * soft);
/** The shade there on a light page: long behind the crest, short before it, and none on it. */
export const shadeAt = (x: number, soft: number): number => Math.exp((x > -0.6 ? -0.3 : -0.1) * (x + 0.6) ** 2) * (1 - Math.min(1, crestAt(x, soft)));

/** How dense a wash is, and the stops of a gradient. */
const WASH = 0.42, STOPS = 52, made = new Map<string, readonly string[]>();

/** The gradient's colours from `AHEAD` to `BEHIND`, one set for each kind of light, softness and parting of the colours; the same for every swell. */
function coloursOf(kind: SwellLight, soft: number, split: number): readonly string[] {
  const key = `${kind}|${soft.toFixed(2)}|${split.toFixed(3)}`, had = made.get(key);
  if (had) return had;
  const tint = kind === 'glow' ? TONE : kind === 'wash' ? TONE.map(v => v * WASH) : SHADE.map(v => 1 - v), at = kind === 'shade' ? shadeAt : crestAt, out: string[] = [];
  for (let i = 0; i <= STOPS; i++) {
    const x = AHEAD - (AHEAD + BEHIND) * i / STOPS, c = [at(x - split, soft) * tint[0]!, at(x, soft) * tint[1]!, at(x + split, soft) * tint[2]!], most = Math.max(...c, 1e-4);
    out.push(`rgba(${c.map(v => Math.round(255 * (kind === 'shade' ? 1 - v / most : v / most))).join(',')},${Math.min(1, most).toFixed(4)})`);
  }
  if (made.size > 48) made.clear();
  made.set(key, out);
  return out;
}

/** Lay the light of every swell that touches the box over it, `gain` times as strong as the swell is high. On a dark page the caller adds it (`lighter`). */
export function laySwells(ctx: CanvasRenderingContext2D, swells: readonly SwellNow[], light: { kind: SwellLight; soft: number; split: number; gain: number }, x: number, y: number, w: number, h: number): void {
  if (typeof ctx.createRadialGradient !== 'function' || !(light.gain > 0)) return;
  const colours = coloursOf(light.kind, light.soft, light.split), was = ctx.globalAlpha;
  for (const s of swells) {
    if (!crosses(s, x, y, w, h)) continue;
    const inner = Math.max(0, s.reach - BEHIND * s.width), outer = Math.max(inner + 1, s.reach + AHEAD * s.width), g = ctx.createRadialGradient(s.x, s.y, inner, s.x, s.y, outer);
    // From the outside in; what would lie behind the ring's own middle is left out.
    for (let i = 0; i <= STOPS; i++) { const at = (s.reach + (AHEAD - (AHEAD + BEHIND) * i / STOPS) * s.width - inner) / (outer - inner); if (at >= 0 && at <= 1) g.addColorStop(at, colours[i]!); }
    ctx.fillStyle = g; ctx.globalAlpha = Math.min(1, s.amp * light.gain); ctx.fillRect(x, y, w, h);
  }
  ctx.globalAlpha = was;
}

/** How strong the light on the Studio's own surface is, dark and light, its most, how soft and how parted; it is drawn at an eighth of its size. */
const ON_DARK = 0.3, ON_LIGHT = 0.4, MOST = 0.42, SOFT = 2.4, SPLIT = 0.08, DOWN = 8;

/** The most of the light that `texts` standing on a see-through `surface` itself can be read in (4.6:1, surface.ts `textLimit`). */
export function mostUnder(surface: string, texts: readonly string[], dark: boolean): number {
  const limit = textLimit(surface, texts, dark), ink = `#${(dark ? TONE : SHADE).map(v => Math.round(v * 255).toString(16).padStart(2, '0')).join('')}`;
  let lo = 0, hi = MOST;
  for (let i = 0; i < 10; i++) { const mid = (lo + hi) / 2, y = lightness(mixHex(surface, ink, mid)); if (dark ? y <= limit : y >= limit) lo = mid; else hi = mid; }
  return lo;
}

/** The Studio's own surface: a canvas under its content and over its colour (.ls-swell). `most`: the most light it takes, however many swells cross there. */
export interface SwellSurface { show(swells: readonly SwellNow[], box: { x: number; y: number; w: number; h: number }): void; clear(): void }
export function swellSurface(canvas: HTMLCanvasElement, dark: boolean, most = MOST): SwellSurface {
  let lit = false;
  const cap = Math.max(0.01, Math.min(MOST, most)), light = { kind: dark ? 'glow' as const : 'shade' as const, soft: SOFT, split: SPLIT, gain: (dark ? ON_DARK : ON_LIGHT) / cap };
  canvas.style.opacity = cap.toFixed(3);
  const clear = (): void => { if (!lit) return; lit = false; canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height); };
  return {
    show(swells, box) {
      const on = swells.filter(s => crosses(s, box.x, box.y, box.w, box.h)), ctx = on.length && typeof canvas.getContext === 'function' ? canvas.getContext('2d') : null;
      if (!ctx) { clear(); return; }
      const w = Math.max(8, Math.round(box.w / DOWN)), h = Math.max(8, Math.round(box.h / DOWN)), kx = w / Math.max(1, box.w), ky = h / Math.max(1, box.h);
      if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
      ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, w, h);
      ctx.setTransform(kx, 0, 0, ky, -box.x * kx, -box.y * ky);
      laySwells(ctx, on, light, box.x, box.y, box.w, box.h);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      lit = true;
    },
    clear,
  };
}
