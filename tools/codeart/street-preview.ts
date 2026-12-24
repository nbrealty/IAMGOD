// Bun script: paints a slice of the real boulevard layout (sceneData) with the real painted art and
// the code-made lots, so the look can be judged without a browser.
//   CANVAS_DIR=/path/node_modules bun tools/codeart/street-preview.ts X0 X1 OUT.png
import { createRequire } from "node:module";
import { writeFileSync } from "node:fs";
const require = createRequire(process.env.CANVAS_DIR + "/");
const { createCanvas, loadImage, DOMMatrix } = require("@napi-rs/canvas");
(globalThis as any).DOMMatrix = DOMMatrix;
const core = await import("../../src/game/codeart/core.ts");
core.setCanvasFactory((w: number, h: number) => createCanvas(w, h));
const S = await import("../../src/game/sceneData.ts");
const { bakeFacade } = await import("../../src/game/codeart/facades.ts");
const { bakeCar, makeCarSpec } = await import("../../src/game/codeart/vehicles.ts");

const X0 = Number(process.argv[2] ?? 9300), X1 = Number(process.argv[3] ?? 11000);
const OUT = process.argv[4] ?? "/tmp/fxprev/street-view.png";
const Y0 = 0, Y1 = 2000, Z = Number(process.env.Z ?? 0.75); // world → px
const cv = createCanvas(Math.round((X1 - X0) * Z), Math.round((Y1 - Y0) * Z));
const g = cv.getContext("2d");
g.scale(Z, Z);
g.translate(-X0, -Y0);
const root = new URL("../../public/", import.meta.url).pathname;
const imgs = new Map<string, any>();
async function img(p: string) { if (!imgs.has(p)) { try { imgs.set(p, await loadImage(root + p)); } catch { imgs.set(p, null); } } return imgs.get(p); }

// ground
const tile = async (name: string, x0: number, y0: number, x1: number, y1: number, world: number) => {
  const im = await img("tiles/" + name);
  const pat = g.createPattern(im, "repeat");
  pat.setTransform(new DOMMatrix().scale(world / im.width, world / im.width));
  g.fillStyle = pat; g.fillRect(x0, y0, x1 - x0, y1 - y0);
};
await tile("backlot.jpg", X0, 0, X1, S.NORTH_SIDEWALK_TOP, 420);
await tile("code-sidewalk.jpg", X0, S.NORTH_SIDEWALK_TOP, X1, S.ROAD_TOP, 130);
await tile("code-asphalt.jpg", X0, S.ROAD_TOP, X1, S.ROAD_BOTTOM, 220);
await tile("backlot.jpg", X0, S.ROAD_BOTTOM, X1, S.SOUTH_SIDEWALK_TOP, 420);
await tile("code-sidewalk.jpg", X0, S.SOUTH_SIDEWALK_TOP, X1, S.SOUTH_SIDEWALK_BOTTOM, 130);
await tile("grass.jpg", X0, S.SOUTH_SIDEWALK_BOTTOM, X1, Y1, 230);
for (const cs of S.CROSS_STREETS) { await tile("code-asphalt.jpg", cs.x - 90, 0, cs.x + 90, Y1, 220); }

const aspectOf = (b: any) => b.code ? b.code.aspect : (imgs.get("buildings/" + b.sprite + ".png")?.width / imgs.get("buildings/" + b.sprite + ".png")?.height || b.aspect || 0.9);
for (const f of [...S.NORTH_FRONTAGES, ...S.SOUTH_FRONTAGES, ...S.RES_FRONTAGES]) for (const b of f.buildings) if (b.sprite) await img("buildings/" + b.sprite + ".png");
for (const f of [...S.NORTH_FRONTAGES, ...S.SOUTH_FRONTAGES, ...S.RES_FRONTAGES]) S.layoutFrontage(f, aspectOf);

async function drawB(b: any) {
  const H = (b.ch ?? 4) * 84;
  let im: any = null;
  if (b.code) im = bakeFacade(b.code, Math.round(H * Z * 1.5), b.haze ?? 0);
  else if (b.sprite) im = await img("buildings/" + b.sprite + ".png");
  if (!im) return;
  const w = H * (im.width / im.height);
  const cx = (b.x ?? 0) + (b.width ?? w) / 2;
  if (cx + w < X0 || cx - w > X1) return;
  const base = b.baseY ?? (b.side === "north" ? S.NORTH_BASELINE : S.SOUTH_BASELINE);
  g.drawImage(im, cx - w / 2, base - H, w, H);
}
for (const b of S.BACKDROP_BUILDINGS) await drawB(b);
const actors: { y: number; d: () => Promise<void> }[] = [];
for (const f of [...S.NORTH_FRONTAGES, ...S.SOUTH_FRONTAGES, ...S.RES_FRONTAGES]) for (const b of f.buildings) actors.push({ y: b.baseY ?? (b.side === "north" ? S.NORTH_BASELINE : S.SOUTH_BASELINE), d: () => drawB(b) });
// a few cars
for (let i = 0; i < 10; i++) {
  const spec = makeCarSpec(4000 + i * 13);
  const y = [S.ROAD_TOP + 34, S.ROAD_TOP + 74, S.ROAD_BOTTOM - 72, S.ROAD_BOTTOM - 34][i % 4];
  const x = X0 + ((i * 397) % (X1 - X0));
  actors.push({ y, d: async () => { const c = bakeCar(spec, 120); const w = spec.h * spec.aspect; g.drawImage(c, x - w / 2, y - spec.h, w, spec.h); } });
}
actors.sort((a, b) => a.y - b.y);
for (const a of actors) await a.d();
writeFileSync(OUT, cv.toBuffer("image/png"));
console.log("wrote", OUT, cv.width, cv.height);
