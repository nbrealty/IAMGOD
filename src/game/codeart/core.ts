// Code-made art core: seeded randomness, tileable noise materials and the small drawing kit the
// facade and vehicle generators share. Runtime-agnostic: it only needs a canvas factory, so the
// same code bakes art in the browser (the game) and in Node (tools/codeart/preview.ts).
//
// Why procedural at runtime instead of big bitmaps: a facade is drawn as vectors + tileable
// noise patterns, so it can be re-baked at exactly the pixel density the screen needs (crisp at
// any zoom) without shipping or decoding multi-megabyte images. See cache.ts for the tiering.

/* eslint-disable @typescript-eslint/no-explicit-any */
export type Ctx = CanvasRenderingContext2D;
export type AnyCanvas = HTMLCanvasElement | OffscreenCanvas | any;
export type CanvasFactory = (w: number, h: number) => AnyCanvas;

let factory: CanvasFactory = (w, h) => {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  return c;
};
export function setCanvasFactory(f: CanvasFactory) {
  factory = f;
}
export function makeCanvas(w: number, h: number): AnyCanvas {
  return factory(Math.max(1, Math.round(w)), Math.max(1, Math.round(h)));
}
export function ctxOf(c: AnyCanvas): Ctx {
  return c.getContext("2d") as Ctx;
}

// ---- seeded random ------------------------------------------------------------

export class Rng {
  private a: number;
  constructor(seed: number) {
    this.a = seed >>> 0 || 1;
  }
  next(): number {
    this.a = (this.a + 0x6d2b79f5) >>> 0;
    let t = this.a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(lo: number, hi: number): number {
    return lo + (hi - lo) * this.next();
  }
  int(lo: number, hi: number): number {
    return Math.floor(this.range(lo, hi + 1));
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}

export function hashStr(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

// ---- colour -------------------------------------------------------------------

export type RGB = [number, number, number];
export function hex(h: string): RGB {
  const s = h.replace("#", "");
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}
export function css(c: RGB, a = 1): string {
  return a >= 1 ? `rgb(${c[0] | 0},${c[1] | 0},${c[2] | 0})` : `rgba(${c[0] | 0},${c[1] | 0},${c[2] | 0},${a})`;
}
// k<1 darkens with a cool hue shift; k>1 lightens toward warm white (never mud-to-black).
export function shade(c: RGB, k: number): RGB {
  if (k < 1) return [c[0] * k * 0.94, c[1] * k * 0.97, Math.min(255, c[2] * k * 1.06 + 6)];
  const t = Math.min(1, k - 1);
  return [c[0] + (255 - c[0]) * t, c[1] + (248 - c[1]) * t, c[2] + (230 - c[2]) * t];
}
export function sh(h: string, k: number, a = 1): string {
  return css(shade(hex(h), k), a);
}

// ---- noise --------------------------------------------------------------------

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

// Periodic value noise: wraps every `period` cells, so baked tiles repeat seamlessly.
export function vnoise(x: number, y: number, seed: number, period: number): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed), c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  const u = fade(xf), v = fade(yf);
  const top = a + (b - a) * u;
  return top + (c + (d - c) * u - top) * v;
}
export function fbm(x: number, y: number, seed: number, period: number, oct = 5): number {
  let s = 0, amp = 0.5, n = 0, f = 1;
  for (let i = 0; i < oct; i++) {
    s += amp * vnoise(x * f, y * f, seed + i * 31, period * f);
    n += amp;
    amp *= 0.5;
    f *= 2;
  }
  return s / n;
}

// ---- tileable materials (cached per kind + colour) ---------------------------------

export type MaterialKind = "stucco" | "brick" | "concrete" | "wood" | "tile" | "siding" | "glass";
const TILE = 128; // generated small (cheap per-pixel noise), drawn at 2x via the pattern transform
const matCache = new Map<string, AnyCanvas>();

// A seamless 256px material tile in the given colour. Drawn as a pattern by the facades, so the
// texture density stays constant in world units at any bake resolution.
export function materialTile(kind: MaterialKind, color: string, seed = 7): AnyCanvas {
  const key = `${kind}|${color}|${seed}`;
  const hit = matCache.get(key);
  if (hit) return hit;
  const c = makeCanvas(TILE, TILE);
  const g = ctxOf(c);
  const img = g.createImageData(TILE, TILE);
  const d = img.data;
  const base = hex(color);
  const P = 4; // base noise cells per tile
  for (let y = 0; y < TILE; y++) {
    for (let x = 0; x < TILE; x++) {
      const u = (x / TILE) * P, v = (y / TILE) * P;
      let k = 1;
      const n = fbm(u, v, seed, P, 5);
      const grain = vnoise((x / TILE) * 48, (y / TILE) * 48, seed + 99, 48);
      switch (kind) {
        case "stucco":
          k = 0.86 + n * 0.24 + (grain - 0.5) * 0.12;
          break;
        case "concrete":
          k = 0.84 + n * 0.22 + (grain > 0.8 ? 0.1 : grain < 0.12 ? -0.1 : 0);
          break;
        case "wood": {
          const rings = Math.sin(u * 3 + n * 14) * 0.5 + 0.5;
          k = 0.8 + rings * 0.16 + n * 0.08;
          if (x % 32 < 2) k = 0.55;
          break;
        }
        case "siding": {
          const row = y % 16;
          k = 0.9 + n * 0.12 + (row < 2 ? -0.28 : row < 3 ? 0.1 : 0) - (row / 16) * 0.08;
          break;
        }
        case "tile": {
          const tx = x % 16, ty = y % 16;
          const id = Math.floor(x / 16) * 7 + Math.floor(y / 16) * 13;
          k = 0.9 + hash2(id, 3, seed) * 0.16 + n * 0.06 + (tx < 1 || ty < 1 ? -0.3 : 0) + (tx < 3 && ty >= 1 ? 0.08 : 0);
          break;
        }
        case "brick": {
          const bh = 8, bw = 21;
          const row = Math.floor(y / bh);
          const xo = x + (row % 2) * 10;
          const col = Math.floor(xo / bw);
          const bx = ((xo % bw) + bw) % bw, by = y % bh;
          const mortar = bx < 1 || by < 1;
          const tone = 0.82 + hash2(col % 6, row % 16, seed) * 0.3;
          k = mortar ? 1.45 + n * 0.1 : tone * (0.92 + n * 0.16) + (by >= 1 && by < 2 ? 0.1 : 0) - (by > bh - 2 ? 0.1 : 0);
          break;
        }
        case "glass": {
          const streak = vnoise((x / TILE) * 3, (y / TILE) * 24, seed + 5, 3);
          k = 0.75 + n * 0.25 + streak * 0.2;
          break;
        }
      }
      const i = (y * TILE + x) * 4;
      // warm lights / cool darks keep surfaces from going grey
      d[i] = Math.min(255, base[0] * k + (k - 0.9) * 14);
      d[i + 1] = Math.min(255, base[1] * k);
      d[i + 2] = Math.min(255, base[2] * k + (0.9 - k) * 16);
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  matCache.set(key, c);
  return c;
}

// Fill a path/rect with a material at `density` tiles per 1000 design units.
export function fillMaterial(g: Ctx, kind: MaterialKind, color: string, x: number, y: number, w: number, h: number, scale = 1, seed = 7) {
  const tile = materialTile(kind, color, seed);
  const pat = g.createPattern(tile, "repeat");
  if (!pat) {
    g.fillStyle = color;
    g.fillRect(x, y, w, h);
    return;
  }
  // pattern space follows the current transform; scale the 256px tile to `scale * 256` design units
  if (pat.setTransform) {
    const m = (typeof DOMMatrix !== "undefined" ? new DOMMatrix() : null) as DOMMatrix | null;
    if (m) pat.setTransform(m.scale(scale * 2, scale * 2)); // 128px tile spans 256 design units
  }
  g.fillStyle = pat;
  g.fillRect(x, y, w, h);
}

// ---- drawing kit -----------------------------------------------------------------

export const INK = "#1a0f14";

export function rrect(g: Ctx, x: number, y: number, w: number, h: number, r: number) {
  const rr = Math.min(r, w / 2, h / 2);
  g.beginPath();
  g.moveTo(x + rr, y);
  g.arcTo(x + w, y, x + w, y + h, rr);
  g.arcTo(x + w, y + h, x, y + h, rr);
  g.arcTo(x, y + h, x, y, rr);
  g.arcTo(x, y, x + w, y, rr);
  g.closePath();
}

export function inkRect(g: Ctx, x: number, y: number, w: number, h: number, fill: string, lw = 5, r = 0) {
  if (r) rrect(g, x, y, w, h, r);
  else {
    g.beginPath();
    g.rect(x, y, w, h);
  }
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = lw;
  g.strokeStyle = INK;
  g.stroke();
}

export function vgrad(g: Ctx, x: number, y0: number, y1: number, stops: [number, string][]): CanvasGradient {
  const gr = g.createLinearGradient(x, y0, x, y1);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  return gr;
}

export const SIGN_FONTS = [
  `900 {S}px "Arial Black", "Helvetica Neue", Inter, system-ui, sans-serif`,
  `800 {S}px "Futura", "Avenir Next", Inter, system-ui, sans-serif`,
  `700 {S}px "Georgia", "Times New Roman", "DejaVu Serif", serif`,
  `italic 800 {S}px "Brush Script MT", "Georgia", "DejaVu Serif", serif`,
];
export function fontOf(tpl: string, size: number) {
  return tpl.replace("{S}", String(Math.round(size)));
}

// Fit text into a width by shrinking the font size.
export function fitFont(g: Ctx, text: string, tpl: string, size: number, maxW: number): number {
  let s = size;
  g.font = fontOf(tpl, s);
  while (s > 12 && g.measureText(text).width > maxW) {
    s *= 0.92;
    g.font = fontOf(tpl, s);
  }
  return s;
}

// Neon lettering: wide soft bloom, tight bloom, coloured tube with ink outline, hot pale core.
export function neonText(g: Ctx, text: string, x: number, y: number, tpl: string, size: number, color: string, maxW: number) {
  const s = fitFont(g, text, tpl, size, maxW);
  g.save();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = fontOf(tpl, s);
  g.lineJoin = "round";
  g.shadowColor = color;
  g.shadowBlur = s * 0.45;
  g.fillStyle = color;
  g.fillText(text, x, y);
  g.shadowBlur = s * 0.18;
  g.fillText(text, x, y);
  g.shadowBlur = 0;
  g.lineWidth = Math.max(4, s * 0.1);
  g.strokeStyle = INK;
  g.strokeText(text, x, y);
  g.fillStyle = color;
  g.fillText(text, x, y);
  g.fillStyle = css(shade(hex(color), 1.75));
  g.globalAlpha = 0.9;
  g.font = fontOf(tpl, s * 0.97);
  g.fillText(text, x, y - s * 0.01);
  g.restore();
}

// Painted sign lettering: drop shadow, ink outline, fill, lighter top half.
export function paintText(g: Ctx, text: string, x: number, y: number, tpl: string, size: number, fill: string, maxW: number) {
  const s = fitFont(g, text, tpl, size, maxW);
  g.save();
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = fontOf(tpl, s);
  g.lineJoin = "round";
  g.lineWidth = Math.max(4, s * 0.16);
  g.strokeStyle = "rgba(0,0,0,0.45)";
  g.strokeText(text, x + s * 0.05, y + s * 0.07);
  g.strokeStyle = INK;
  g.strokeText(text, x, y);
  g.fillStyle = fill;
  g.fillText(text, x, y);
  g.beginPath();
  g.rect(x - maxW, y - s, maxW * 2, s * 0.95);
  g.clip();
  g.fillStyle = css(shade(hex(fill), 1.35), 0.55);
  g.fillText(text, x, y);
  g.restore();
}

// Soft light pool (lamps, lit windows): additive radial glow.
export function glowSpot(g: Ctx, x: number, y: number, r: number, color: string, a = 0.5) {
  g.save();
  g.globalCompositeOperation = "lighter";
  const gr = g.createRadialGradient(x, y, 0, x, y, r);
  gr.addColorStop(0, css(hex(color), a));
  gr.addColorStop(1, css(hex(color), 0));
  g.fillStyle = gr;
  g.fillRect(x - r, y - r, r * 2, r * 2);
  g.restore();
}

// The house finish, applied to a baked canvas: upper-left key light on the art only, then a bold
// dark sticker outline behind it (the hand-made facades all carry one).
export function finishSprite(src: AnyCanvas, outlinePx: number): AnyCanvas {
  const w = src.width, h = src.height;
  const g = ctxOf(src);
  g.save();
  g.globalCompositeOperation = "source-atop";
  const key = g.createLinearGradient(0, 0, w, h);
  key.addColorStop(0, "rgba(255,240,215,0.10)");
  key.addColorStop(0.55, "rgba(0,0,0,0)");
  key.addColorStop(1, "rgba(10,6,30,0.22)");
  g.fillStyle = key;
  g.fillRect(0, 0, w, h);
  g.restore();

  const out = makeCanvas(w, h);
  const o = ctxOf(out);
  // silhouette in ink
  const sil = makeCanvas(w, h);
  const s = ctxOf(sil);
  s.drawImage(src, 0, 0);
  s.globalCompositeOperation = "source-in";
  s.fillStyle = INK;
  s.fillRect(0, 0, w, h);
  const steps = 12;
  for (let i = 0; i < steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    o.drawImage(sil, Math.cos(a) * outlinePx, Math.sin(a) * outlinePx);
  }
  o.drawImage(src, 0, 0);
  return out;
}
