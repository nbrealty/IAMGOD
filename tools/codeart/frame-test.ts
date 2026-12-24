// Bun smoke test: runs the REAL game renderer headlessly (napi canvas + a tiny DOM shim) and
// saves frames, so the in-game look and per-frame cost can be checked without a browser.
//   CANVAS_DIR=/path/node_modules bun tools/codeart/frame-test.ts [mode] [out.png]
import { createRequire } from "node:module";
import { writeFileSync, readFileSync } from "node:fs";
const require = createRequire(process.env.CANVAS_DIR + "/");
const napi = require("@napi-rs/canvas");
const { createCanvas, DOMMatrix } = napi;
const PUB = new URL("../../public", import.meta.url).pathname;
(globalThis as any).DOMMatrix = DOMMatrix;
(globalThis as any).document = { createElement: (t: string) => (t === "canvas" ? createCanvas(1, 1) : {}) };
class ShimImage {
  inner: any = null; complete = false; naturalWidth = 0; naturalHeight = 0; decoding = "async";
  onload: (() => void) | null = null; onerror: (() => void) | null = null; private _src = "";
  get src() { return this._src; }
  set src(v: string) {
    this._src = v;
    try {
      const im = new napi.Image();
      im.src = readFileSync(PUB + decodeURI(v));
      this.inner = im; this.naturalWidth = im.width; this.naturalHeight = im.height; this.complete = true;
      queueMicrotask(() => this.onload?.());
    } catch { this.complete = true; queueMicrotask(() => this.onerror?.()); }
  }
  get width() { return this.naturalWidth; } get height() { return this.naturalHeight; }
}
(globalThis as any).Image = ShimImage;
// napi drawImage/createPattern need the real image object: unwrap the shim transparently
const proto = createCanvas(1, 1).getContext("2d").constructor.prototype;
for (const fn of ["drawImage", "createPattern"]) {
  const orig = proto[fn];
  proto[fn] = function (img: any, ...rest: any[]) { return orig.call(this, img instanceof ShimImage ? img.inner : img, ...rest); };
}
let rafCb: ((t: number) => void) | null = null;
(globalThis as any).requestAnimationFrame = (cb: any) => { rafCb = cb; return 1; };
(globalThis as any).cancelAnimationFrame = () => {};
(globalThis as any).window = { devicePixelRatio: 2, addEventListener() {}, removeEventListener() {} };
(globalThis as any).__BUILD_ID__ = "test";

const { SoulEngine } = await import("../../src/soul/engine.ts");
const { ROSTER } = await import("../../src/soul/roster.ts");
const { GodLoop } = await import("../../src/soul/prayer.ts");
const { HollywoodRenderer } = await import("../../src/game/renderer.ts");
const { GodOverlay } = await import("../../src/game/godOverlay.ts");

const mode = process.argv[2] ?? "god";
const out = process.argv[3] ?? "/tmp/fxprev/frame.png";
const W = Number(process.env.W ?? 420), H = Number(process.env.H ?? 860), DPR = 2;
const canvas = createCanvas(W * DPR, H * DPR);
(canvas as any).getBoundingClientRect = () => ({ left: 0, top: 0, width: W, height: H });
const engine = new SoulEngine(ROSTER);
const god = new GodLoop(engine);
engine.speed = 5;
const r = new HollywoodRenderer(canvas as any, engine);
r.resize(W, H, DPR);
if (mode === "god") { r.setControlled(null); r.setGodOverlay(new GodOverlay(god)); }
else r.setControlled("lori");
r.start();
const frames = Number(process.env.FRAMES ?? 240);
let t = 0; const times: number[] = [];
const zoomAt = Number(process.env.ZOOM ?? 0);
for (let i = 0; i < frames; i++) {
  t += 1000 / 60;
  if (i === 5 && zoomAt) r.zoomButton(zoomAt);
  if (i === 6 && process.env.FOCUS) { const s = engine.souls.find((s: any) => s.id === process.env.FOCUS); if (s) r.focusSoul(s.id); }
  const a = performance.now();
  rafCb?.(t);
  const dtf = performance.now() - a; times.push(dtf); if (dtf > 60) console.log("slow frame", i, dtf.toFixed(0) + "ms");
  await new Promise((res) => setTimeout(res, 0));
}
times.sort((a, b) => a - b);
console.log(`frames ${frames}, median ${times[frames >> 1].toFixed(1)}ms, p95 ${times[Math.floor(frames * 0.95)].toFixed(1)}ms, max ${times[frames - 1].toFixed(1)}ms; prayers ${god.prayers.length}`);
writeFileSync(out, canvas.toBuffer("image/png"));
console.log("wrote", out, "baked MPx", ((r as any).codeArt.bakedPixels / 1e6).toFixed(1), "stats", JSON.stringify((r as any).codeArt.stats));
