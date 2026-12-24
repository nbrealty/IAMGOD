// Node preview of the in-game procedural art (src/game/codeart). Renders contact sheets so the
// look can be judged by eye. Needs @napi-rs/canvas available (pass its folder in CANVAS_DIR):
//   CANVAS_DIR=/path/to/node_modules node --experimental-strip-types tools/codeart/preview.mjs
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(process.env.CANVAS_DIR + "/");
const { createCanvas, DOMMatrix } = require("@napi-rs/canvas");
globalThis.DOMMatrix = DOMMatrix;
const core = await import("../../src/game/codeart/core.ts");
core.setCanvasFactory((w, h) => createCanvas(w, h));
const { makeSpec, bakeFacade } = await import("../../src/game/codeart/facades.ts");
const extra = process.env.EXTRA ? await import(process.env.EXTRA) : null;

function sheet(items, rowH, out, bg = "#2a2838") {
  const W = items.reduce((s, c) => s + c.width * (rowH / c.height) + 16, 16);
  const s = createCanvas(Math.ceil(W), rowH + 32);
  const g = s.getContext("2d");
  g.fillStyle = bg; g.fillRect(0, 0, s.width, s.height);
  let x = 16;
  for (const c of items) { const w = c.width * (rowH / c.height); g.drawImage(c, x, 16, w, rowH); x += w + 16; }
  writeFileSync(out, s.toBuffer("image/png"));
}
const kinds = (process.argv[2] ?? "shop,twostory,midrise,tower,bungalow,duplex").split(",");
const n = Number(process.argv[3] ?? 5);
for (const k of kinds) {
  const t0 = performance.now();
  const items = [];
  for (let i = 0; i < n; i++) items.push(bakeFacade(makeSpec(1000 + i * 17, k), k === "tower" ? 900 : 600));
  console.log(k, Math.round((performance.now() - t0) / n), "ms each");
  sheet(items, k === "tower" ? 700 : 420, `/tmp/fxprev/gen-${k}.png`);
}
if (extra) await extra.default({ createCanvas, sheet, core });
