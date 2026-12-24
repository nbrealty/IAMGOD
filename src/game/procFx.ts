// Procedural FX textures — every pixel here is computed from math, no image files.
//
// The recipe (the same one used for code-only game art):
//   1. a seeded hash → smooth VALUE NOISE on a lattice (quintic fade, so no grid seams)
//   2. fBm: several octaves of noise summed at doubling frequency / halving amplitude
//   3. DOMAIN WARP: feed noise into the coordinates of more noise → swirly, organic motion
//   4. shape masks (radial falloff, angular rays, vertical shafts) multiply the noise
//   5. a PALETTE RAMP maps the scalar field to colour + alpha (never raw grey → colour by lerp)
// Each texture is baked ONCE into an offscreen canvas and cached by key, then drawn with
// drawImage + additive blending every frame, so the per-frame cost is a blit, not a noise eval.
//
// Used by godOverlay.ts for the halo behind a prayer, the column of light on a blessing, the
// omen ripple, and the smoke of a Dark Night.

type RGB = [number, number, number];

// ---- noise -----------------------------------------------------------------

function hash2(x: number, y: number, seed: number): number {
  let h = (x * 374761393 + y * 668265263 + seed * 982451653) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}

const fade = (t: number) => t * t * t * (t * (t * 6 - 15) + 10);

// Tileable value noise: wraps every `period` lattice cells so baked textures can scroll seamlessly.
function vnoise(x: number, y: number, seed: number, period = 1 << 30): number {
  const xi = Math.floor(x), yi = Math.floor(y);
  const xf = x - xi, yf = y - yi;
  const x0 = ((xi % period) + period) % period, y0 = ((yi % period) + period) % period;
  const x1 = (x0 + 1) % period, y1 = (y0 + 1) % period;
  const a = hash2(x0, y0, seed), b = hash2(x1, y0, seed);
  const c = hash2(x0, y1, seed), d = hash2(x1, y1, seed);
  const u = fade(xf), v = fade(yf);
  return (a + (b - a) * u) + ((c + (d - c) * u) - (a + (b - a) * u)) * v;
}

function fbm(x: number, y: number, seed: number, octaves = 5, period?: number): number {
  let sum = 0, amp = 0.5, norm = 0, f = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * vnoise(x * f, y * f, seed + i * 17, period ? period * f : undefined);
    norm += amp;
    amp *= 0.5;
    f *= 2;
  }
  return sum / norm;
}

// Domain-warped fBm (Inigo Quilez's warp): q = fbm(p), r = fbm(p + 4q), out = fbm(p + 4r).
function warped(x: number, y: number, seed: number): number {
  const qx = fbm(x, y, seed), qy = fbm(x + 5.2, y + 1.3, seed);
  const rx = fbm(x + 4 * qx + 1.7, y + 4 * qy + 9.2, seed + 3);
  const ry = fbm(x + 4 * qx + 8.3, y + 4 * qy + 2.8, seed + 3);
  return fbm(x + 4 * rx, y + 4 * ry, seed + 7);
}

// ---- palette ---------------------------------------------------------------

function hexRGB(hex: string): RGB {
  const h = hex.replace("#", "");
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
}
const mix = (a: RGB, b: RGB, t: number): RGB => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// A 3-stop ramp from one key colour: deep shadow of the hue → the hue → near-white hot core.
// Hue-shifting the dark end (instead of mixing toward black) is what keeps glows from going muddy.
function ramp(hex: string): (t: number) => RGB {
  const mid = hexRGB(hex);
  const dark: RGB = [mid[0] * 0.35 + 20, mid[1] * 0.2 + 8, mid[2] * 0.45 + 40];
  const hot: RGB = mix(mid, [255, 250, 235], 0.8);
  return (t) => (t < 0.55 ? mix(dark, mid, t / 0.55) : mix(mid, hot, (t - 0.55) / 0.45));
}

const smooth = (a: number, b: number, x: number) => {
  const t = Math.max(0, Math.min(1, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// ---- bake helpers ----------------------------------------------------------

const cache = new Map<string, HTMLCanvasElement>();

function bake(key: string, w: number, h: number, fn: (u: number, v: number) => [RGB, number]): HTMLCanvasElement {
  const hit = cache.get(key);
  if (hit) return hit;
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  const img = g.createImageData(w, h);
  const d = img.data;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const [rgb, a] = fn(x / (w - 1), y / (h - 1));
      const i = (y * w + x) * 4;
      d[i] = rgb[0];
      d[i + 1] = rgb[1];
      d[i + 2] = rgb[2];
      d[i + 3] = Math.max(0, Math.min(255, a * 255));
    }
  }
  g.putImageData(img, 0, 0);
  cache.set(key, c);
  return c;
}

// ---- the textures ----------------------------------------------------------

// A radiant halo: warped-noise plasma inside a soft disc, with noisy angular god-rays.
export function haloTexture(hex: string): HTMLCanvasElement {
  const col = ramp(hex);
  return bake(`halo:${hex}`, 160, 160, (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1;
    const r = Math.hypot(x, y);
    const ang = Math.atan2(y, x);
    // rays: noise sampled around the circle (period-wrapped so there's no seam at ±π)
    const rays = Math.pow(fbm((ang / (Math.PI * 2) + 0.5) * 24, 0.5, 11, 3, 24), 2.2);
    const plasma = warped(x * 1.6 + 3, y * 1.6 + 7, 5);
    const core = smooth(0.55, 0.0, r);
    const rayMask = smooth(1.0, 0.25, r) * rays * 1.6;
    const t = Math.min(1, core * (0.55 + plasma * 0.6) + rayMask * 0.5);
    const a = Math.min(1, core * 0.85 + rayMask) * smooth(1.0, 0.7, r);
    return [col(t), a];
  });
}

// A column of light with drifting dust and flickering streaks — the blessing.
export function shaftTexture(hex: string): HTMLCanvasElement {
  const col = ramp(hex);
  return bake(`shaft:${hex}`, 48, 256, (u, v) => {
    const x = u * 2 - 1;
    const edge = Math.pow(smooth(1.0, 0.0, Math.abs(x)), 1.6); // soft, rounded sides
    const streak = fbm(u * 4, v * 0.8, 21, 4); // long vertical streaks
    const motes = Math.pow(vnoise(u * 18, v * 70, 33), 26) * 2.2; // sparse bright dust
    const base = smooth(0, 0.85, v); // brighter toward the ground (light lands there)
    const t = Math.min(1, edge * (0.35 + streak * 0.5) * (0.4 + base * 0.6) + motes * edge);
    const a = Math.min(1, edge * (0.25 + streak * 0.55) * (0.15 + base * 0.85) + motes * edge);
    return [col(t), a];
  });
}

// A thin noisy ring — the omen's ripple through the air.
export function ringTexture(hex: string): HTMLCanvasElement {
  const col = ramp(hex);
  return bake(`ring:${hex}`, 160, 160, (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1;
    const r = Math.hypot(x, y);
    const ang = Math.atan2(y, x) / (Math.PI * 2) + 0.5;
    const wobble = (fbm(ang * 16, 0.3, 41, 3, 16) - 0.5) * 0.12;
    const band = Math.exp(-Math.pow((r - 0.7 - wobble) / 0.06, 2));
    const glow = Math.exp(-Math.pow((r - 0.7 - wobble) / 0.16, 2)) * 0.35;
    const fadeOut = smooth(1.0, 0.88, r); // nothing reaches the square's edge
    return [col(Math.min(1, band * 0.9 + 0.1)), Math.min(1, band + glow) * fadeOut];
  });
}

// Heavy, slow smoke — a Dark Night of the Soul settling over someone.
export function smokeTexture(hex: string): HTMLCanvasElement {
  const col = ramp(hex);
  return bake(`smoke:${hex}`, 128, 160, (u, v) => {
    const x = u * 2 - 1, y = v * 2 - 1;
    const r = Math.hypot(x * 1.1, y * 0.85);
    const n = warped(u * 2.2 + 11, v * 2.6 + 4, 61);
    const mask = smooth(1.0, 0.2, r);
    const t = Math.min(1, 0.15 + n * 0.85);
    return [col(t), Math.min(1, mask * smooth(0.25, 0.7, n))];
  });
}

// Pre-bake the textures the overlay will need so the first blessing doesn't hitch.
export function warmFx(colors: string[]) {
  for (const c of colors) {
    haloTexture(c);
    shaftTexture(c);
  }
}
