// Procedural building facades in the I AM GOD house style: front elevation, bold ink outline,
// warm evening light, neon signage, hand-painted-looking materials. Every lot gets its own seed,
// so no two buildings on the boulevard are the same, and nothing here is an image file.
//
// Units: a facade is drawn in DESIGN units, K per world unit (so brick, stucco and window sizes
// stay consistent between a 1-storey shop and a 12-storey tower). bakeFacade() renders it at any
// pixel height, which is how cache.ts keeps it crisp at the screen's real density.

import {
  type Ctx, type AnyCanvas, Rng, hex, css, shade, sh, fillMaterial, inkRect, rrect, vgrad, neonText,
  paintText, glowSpot, finishSprite, makeCanvas, ctxOf, SIGN_FONTS, fontOf, INK, type MaterialKind,
} from "./core.ts";

export const K = 4; // design units per world unit
export type FacadeKind = "shop" | "twostory" | "midrise" | "tower" | "bungalow" | "duplex";

export interface FacadeSpec {
  seed: number;
  kind: FacadeKind;
  ch: number; // total height in character-heights (1 ch = 84 world units), rooftop included
  aspect: number; // canvas width / height
  name: string;
  sub: string;
  wall: MaterialKind;
  wallColor: string;
  trim: string;
  accent: string;
  neon: string;
  awning: [string, string];
  interior: string;
  door: string;
  icon: string;
  font: string;
  floors: number;
  flags: Record<string, boolean>;
}

// ---- palettes + names (all fictional) ------------------------------------------------

const PALETTES: { wall: string; trim: string; accent: string; neon: string; awning: [string, string]; interior: string; door: string }[] = [
  { wall: "#f2a7b9", trim: "#f6e7d2", accent: "#e0567f", neon: "#ff6fb0", awning: ["#ff8fb3", "#fff1e6"], interior: "#ffcf8a", door: "#7a3b52" },
  { wall: "#c84638", trim: "#2b2326", accent: "#e8b04a", neon: "#ffb547", awning: ["#1f1b24", "#d93a3a"], interior: "#ffb36b", door: "#3a2a24" },
  { wall: "#3e7f8f", trim: "#e8dcc4", accent: "#2b4c7e", neon: "#62d4ff", awning: ["#f2c14e", "#2b4c7e"], interior: "#ffd29a", door: "#284a6b" },
  { wall: "#5a2f5e", trim: "#d9c08a", accent: "#8a2b6e", neon: "#7cf6ff", awning: ["#2a1630", "#b23a8a"], interior: "#ff9f7a", door: "#3b1d3f" },
  { wall: "#e9c46a", trim: "#fff4dc", accent: "#2a9d8f", neon: "#ff7b54", awning: ["#2a9d8f", "#fff4dc"], interior: "#ffd59a", door: "#265d57" },
  { wall: "#6c8f5e", trim: "#efe3c8", accent: "#b5562f", neon: "#ffd35c", awning: ["#b5562f", "#efe3c8"], interior: "#ffc98a", door: "#3e4a30" },
  { wall: "#2e4057", trim: "#d8c7a8", accent: "#c9a227", neon: "#ffe066", awning: ["#c9a227", "#2e4057"], interior: "#ffcf8f", door: "#1f2b3a" },
  { wall: "#d77a61", trim: "#f4e9d8", accent: "#3d405b", neon: "#81f4e1", awning: ["#3d405b", "#f4e9d8"], interior: "#ffc48a", door: "#4a2c22" },
  { wall: "#8d6e97", trim: "#f2e8d5", accent: "#e0a458", neon: "#ff9ff3", awning: ["#e0a458", "#5b3f66"], interior: "#ffbf86", door: "#3f2b48" },
  { wall: "#b9b2a6", trim: "#4a4038", accent: "#d64045", neon: "#ff4d6d", awning: ["#d64045", "#f7f1e3"], interior: "#ffcc88", door: "#3a2f28" },
  { wall: "#f4f1de", trim: "#3d5a80", accent: "#e07a5f", neon: "#98c1d9", awning: ["#3d5a80", "#f4f1de"], interior: "#ffd8a0", door: "#2f4560" },
  { wall: "#264653", trim: "#e9c46a", accent: "#e76f51", neon: "#f4a261", awning: ["#e76f51", "#264653"], interior: "#ffc08a", door: "#183039" },
];

const SHOP_TYPES: { sub: string; icon: string; words: string[] }[] = [
  { sub: "DINER · OPEN 24H", icon: "cup", words: ["ROCKET", "STARDUST", "BLUE MOON", "JUKEBOX", "CHROME"] },
  { sub: "PIZZA · BY THE SLICE", icon: "pizza", words: ["VESUVIO", "TONY'S", "BIG SLICE", "NAPOLI", "LUCKY"] },
  { sub: "NAILS · LASHES", icon: "heart", words: ["GLOSS", "LUXE", "PINK LOTUS", "DIAMOND", "POSH"] },
  { sub: "BARBER · FADES", icon: "scissors", words: ["SHARP", "KINGS", "CLASSIC CUTS", "FRESH", "BLADE"] },
  { sub: "VINYL · TAPES", icon: "note", words: ["GROOVE", "WAX TRAX", "B-SIDE", "SPIN CITY", "ECHO"] },
  { sub: "COFFEE · PASTRY", icon: "cup", words: ["DAYBREAK", "MOCHA", "BREW HAUS", "SUNNY", "GRIND"] },
  { sub: "JEWELRY · GOLD", icon: "diamond", words: ["GOLDEN", "SPARKLE", "CROWN", "BRILLIANT", "ROYAL"] },
  { sub: "SOUVENIRS · GIFTS", icon: "star", words: ["HOLLYWOOD", "STAR MAP", "WALK OF", "TINSELTOWN", "MARQUEE"] },
  { sub: "TAQUERIA", icon: "pepper", words: ["EL SOL", "LA PALMA", "CASA", "FUEGO", "MI TIERRA"] },
  { sub: "COSTUMES · WIGS", icon: "mask", words: ["SHOWTIME", "ENCORE", "DRAMA", "CURTAIN", "SPOTLIGHT"] },
  { sub: "ARCADE · GAMES", icon: "bolt", words: ["PIXEL", "HI-SCORE", "NEON", "TURBO", "PLAYER 1"] },
  { sub: "BOBA · TEA", icon: "cup", words: ["TAPIOCA", "JADE", "LOTUS", "MOCHI", "BUBBLE"] },
  { sub: "LIQUOR · DELI", icon: "bottle", words: ["CORNER", "SUNSET", "VINE ST", "LUCKY 7", "GOLD"] },
  { sub: "PAWN · BUY · SELL", icon: "diamond", words: ["FAST CASH", "TOP DOLLAR", "LUCKY", "STAR", "EASY"] },
  { sub: "PSYCHIC · TAROT", icon: "eye", words: ["MYSTIC", "ORACLE", "THIRD EYE", "CELESTE", "AURA"] },
  { sub: "THRIFT · VINTAGE", icon: "star", words: ["SECOND ACT", "RETRO", "REWIND", "OLD SOUL", "VELVET"] },
];
const TOWER_NAMES = ["THE PALMERA", "BELMONT", "CARLTON ARMS", "SUNSET PLAZA", "THE ROXBURY", "MIRAMAR", "THE ALCAZAR", "BRYSON", "EL ROYALE", "THE KNICKERBOCKER", "HILLVIEW", "MONTECITO", "THE DORIAN", "LAS PALMAS"];

const SHOP_KIND_FONTS = SIGN_FONTS;

// ---- spec ------------------------------------------------------------------------

export function makeSpec(seed: number, kind: FacadeKind): FacadeSpec {
  const r = new Rng(seed * 7919 + kind.length * 104729);
  const p = r.pick(PALETTES);
  const t = r.pick(SHOP_TYPES);
  let ch = 4, aspect = 0.85, floors = 1;
  let name = r.pick(t.words), sub = t.sub;
  let wall: MaterialKind = r.pick(["stucco", "stucco", "brick", "tile"] as MaterialKind[]);
  switch (kind) {
    case "shop":
      ch = r.range(3.5, 4.1);
      aspect = r.range(0.78, 1.05);
      break;
    case "twostory":
      ch = r.range(4.4, 5.1);
      aspect = r.range(0.7, 0.92);
      floors = 2;
      break;
    case "midrise":
      floors = r.int(4, 7);
      ch = 2.2 + floors * 0.95;
      aspect = r.range(0.5, 0.72);
      name = r.pick(TOWER_NAMES);
      sub = r.pick(["APARTMENTS", "HOTEL", "RESIDENCES", "LOFTS"]);
      wall = r.pick(["stucco", "brick", "brick", "concrete"] as MaterialKind[]);
      break;
    case "tower":
      floors = r.int(8, 14);
      ch = 1.8 + floors * 0.9;
      aspect = r.range(0.34, 0.55);
      name = r.pick(TOWER_NAMES);
      sub = r.pick(["HOTEL", "TOWER", "BUILDING", "APARTMENTS"]);
      wall = r.pick(["concrete", "stucco", "brick", "glass"] as MaterialKind[]);
      break;
    case "bungalow":
      ch = r.range(2.6, 3.1);
      aspect = r.range(1.3, 1.6);
      wall = r.pick(["siding", "stucco", "siding"] as MaterialKind[]);
      break;
    case "duplex":
      floors = 2;
      ch = r.range(3.6, 4.2);
      aspect = r.range(1.0, 1.25);
      wall = r.pick(["stucco", "siding", "brick"] as MaterialKind[]);
      break;
  }
  const house = kind === "bungalow" || kind === "duplex";
  const HOUSE_COLORS = ["#f2d7a7", "#cfe3d4", "#f7c8b4", "#b9d4e8", "#f4efe1", "#e9b872", "#d6c1e6", "#9fc7a8", "#f2a7a7", "#e5d3b3"];
  return {
    seed, kind, ch, aspect, name, sub, wall,
    wallColor: house ? r.pick(HOUSE_COLORS) : p.wall, trim: p.trim, accent: p.accent, neon: p.neon, awning: p.awning, interior: p.interior, door: p.door,
    icon: t.icon, font: r.pick(SHOP_KIND_FONTS), floors,
    flags: {
      blade: r.chance(0.4), arch: r.chance(0.35), bulbs: r.chance(0.7), lamps: r.chance(0.8), plants: r.chance(0.75),
      board: r.chance(0.5), fireEscape: r.chance(0.5), balconies: r.chance(0.5), rooftopSign: r.chance(0.45),
      water: r.chance(0.6), deco: r.chance(0.5), porch: r.chance(0.6), palm: r.chance(0.5), fence: r.chance(0.5),
    },
  };
}

// ---- bake ------------------------------------------------------------------------

// Render a facade into a new canvas `pxH` pixels tall. Returns the finished sprite (outline baked).
export function bakeFacade(spec: FacadeSpec, pxH: number, haze = 0): AnyCanvas {
  const DH = spec.ch * 84 * K;
  const DW = DH * spec.aspect;
  const s = pxH / DH;
  const c = makeCanvas(DW * s, pxH);
  const g = ctxOf(c);
  g.save();
  g.scale(s, s);
  const r = new Rng(spec.seed);
  switch (spec.kind) {
    case "shop": drawShop(g, spec, DW, DH, r, false); break;
    case "twostory": drawShop(g, spec, DW, DH, r, true); break;
    case "midrise": drawTowerish(g, spec, DW, DH, r, false); break;
    case "tower": drawTowerish(g, spec, DW, DH, r, true); break;
    case "bungalow": drawHouse(g, spec, DW, DH, r, false); break;
    case "duplex": drawHouse(g, spec, DW, DH, r, true); break;
  }
  g.restore();
  const out = finishSprite(c, Math.max(1.5, 7 * s * K / 4));
  if (haze > 0) {
    // atmospheric depth for far rows: cool night haze over the art only, stronger toward the base
    const o = ctxOf(out);
    o.save();
    o.globalCompositeOperation = "source-atop";
    const gr = o.createLinearGradient(0, 0, 0, out.height);
    gr.addColorStop(0, `rgba(30,34,70,${haze * 0.9})`);
    gr.addColorStop(1, `rgba(24,26,56,${Math.min(0.92, haze * 1.6)})`);
    o.fillStyle = gr;
    o.fillRect(0, 0, out.width, out.height);
    o.restore();
  }
  return out;
}

// ---- parts -----------------------------------------------------------------------

function rooftop(g: Ctx, x0: number, x1: number, top: number, r: Rng) {
  const w = x1 - x0;
  // AC unit
  const ax = x0 + w * r.range(0.1, 0.3);
  inkRect(g, ax, top - 110, 150, 110, "#7e8592", 5);
  g.fillStyle = "#5d6370";
  for (let i = 0; i < 5; i++) g.fillRect(ax + 14 + i * 26, top - 96, 8, 80);
  // vent pipe
  inkRect(g, x0 + w * 0.48, top - 80, 24, 80, "#6e6e78", 4);
  // water tank on stilts
  if (r.chance(0.7)) {
    const tx = x0 + w * r.range(0.62, 0.78);
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(tx + 10, top);
    g.lineTo(tx + 20, top - 60);
    g.moveTo(tx + 120, top);
    g.lineTo(tx + 110, top - 60);
    g.stroke();
    inkRect(g, tx, top - 200, 130, 140, "#94673f", 5);
    g.fillStyle = "#6e4a2c";
    for (let i = 0; i < 3; i++) g.fillRect(tx, top - 180 + i * 44, 130, 6);
    g.beginPath();
    g.moveTo(tx - 10, top - 200);
    g.lineTo(tx + 65, top - 250);
    g.lineTo(tx + 140, top - 200);
    g.closePath();
    g.fillStyle = "#6b4630";
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = INK;
    g.stroke();
  }
}

function cornice(g: Ctx, x0: number, x1: number, y: number, trim: string, deco: boolean) {
  inkRect(g, x0 - 30, y - 34, x1 - x0 + 60, 54, trim, 6);
  g.fillStyle = sh(trim, 1.3);
  g.fillRect(x0 - 30, y - 34, x1 - x0 + 60, 10);
  // dentils
  g.fillStyle = sh(trim, 0.8);
  for (let x = x0 - 14; x < x1 + 20; x += 48) {
    g.fillRect(x, y + 20, 24, 18);
  }
  if (deco) {
    // art-deco stepped crest at the centre
    const cx = (x0 + x1) / 2;
    for (let i = 0; i < 3; i++) {
      inkRect(g, cx - 120 + i * 40, y - 34 - (i + 1) * 30, 240 - i * 80, 30, sh(trim, 1 - i * 0.06), 5);
    }
  }
  // shadow under the cornice
  g.fillStyle = vgrad(g, 0, y + 38, y + 90, [[0, "rgba(0,0,0,0.35)"], [1, "rgba(0,0,0,0)"]]);
  g.fillRect(x0, y + 38, x1 - x0, 52);
}

function pilasters(g: Ctx, x0: number, x1: number, y0: number, y1: number, trim: string) {
  for (const px of [x0, x1 - 56]) {
    inkRect(g, px, y0, 56, y1 - y0, sh(trim, 0.95), 5);
    g.fillStyle = sh(trim, 1.2);
    g.fillRect(px + 6, y0, 10, y1 - y0);
    g.fillStyle = sh(trim, 0.7);
    g.fillRect(px + 42, y0, 8, y1 - y0);
  }
}

function icon(g: Ctx, kind: string, cx: number, cy: number, rr: number, neon: string) {
  g.save();
  g.lineJoin = "round";
  g.lineCap = "round";
  const tube = (path: () => void, col = neon, w = rr * 0.14) => {
    g.shadowColor = col;
    g.shadowBlur = rr * 0.5;
    g.strokeStyle = col;
    g.lineWidth = w;
    path();
    g.stroke();
    g.shadowBlur = 0;
    g.strokeStyle = css(shade(hex(col), 1.7));
    g.lineWidth = w * 0.4;
    path();
    g.stroke();
  };
  switch (kind) {
    case "cup":
      tube(() => { g.beginPath(); g.moveTo(cx - rr * 0.6, cy - rr * 0.3); g.lineTo(cx - rr * 0.45, cy + rr * 0.6); g.lineTo(cx + rr * 0.45, cy + rr * 0.6); g.lineTo(cx + rr * 0.6, cy - rr * 0.3); g.closePath(); });
      tube(() => { g.beginPath(); g.arc(cx + rr * 0.68, cy + rr * 0.1, rr * 0.25, -1.4, 1.4); });
      tube(() => { g.beginPath(); for (let i = -1; i <= 1; i++) { g.moveTo(cx + i * rr * 0.25, cy - rr * 0.5); g.quadraticCurveTo(cx + i * rr * 0.25 + rr * 0.15, cy - rr * 0.75, cx + i * rr * 0.25, cy - rr); } }, "#ffffff", rr * 0.08);
      break;
    case "pizza":
      g.beginPath(); g.moveTo(cx, cy + rr * 0.8); g.lineTo(cx - rr * 0.75, cy - rr * 0.6); g.quadraticCurveTo(cx, cy - rr * 0.95, cx + rr * 0.75, cy - rr * 0.6); g.closePath();
      g.fillStyle = "#f6c453"; g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke();
      g.fillStyle = "#c8452c";
      for (const [dx, dy] of [[-0.25, -0.35], [0.22, -0.3], [0, 0.1], [-0.1, -0.1]]) { g.beginPath(); g.arc(cx + dx * rr, cy + dy * rr, rr * 0.12, 0, 7); g.fill(); }
      g.lineWidth = rr * 0.18; g.strokeStyle = "#d48a3a"; g.beginPath(); g.moveTo(cx - rr * 0.75, cy - rr * 0.6); g.quadraticCurveTo(cx, cy - rr * 0.95, cx + rr * 0.75, cy - rr * 0.6); g.stroke();
      break;
    case "heart":
      tube(() => { g.beginPath(); g.moveTo(cx, cy + rr * 0.7); g.bezierCurveTo(cx - rr * 1.1, cy - rr * 0.1, cx - rr * 0.6, cy - rr * 0.9, cx, cy - rr * 0.35); g.bezierCurveTo(cx + rr * 0.6, cy - rr * 0.9, cx + rr * 1.1, cy - rr * 0.1, cx, cy + rr * 0.7); });
      break;
    case "scissors":
      tube(() => { g.beginPath(); g.arc(cx - rr * 0.35, cy + rr * 0.45, rr * 0.22, 0, 7); });
      tube(() => { g.beginPath(); g.arc(cx + rr * 0.35, cy + rr * 0.45, rr * 0.22, 0, 7); });
      tube(() => { g.beginPath(); g.moveTo(cx - rr * 0.22, cy + rr * 0.28); g.lineTo(cx + rr * 0.45, cy - rr * 0.8); g.moveTo(cx + rr * 0.22, cy + rr * 0.28); g.lineTo(cx - rr * 0.45, cy - rr * 0.8); });
      break;
    case "note":
      tube(() => { g.beginPath(); g.ellipse(cx - rr * 0.35, cy + rr * 0.5, rr * 0.25, rr * 0.18, -0.3, 0, 7); g.moveTo(cx - rr * 0.12, cy + rr * 0.45); g.lineTo(cx - rr * 0.12, cy - rr * 0.7); g.lineTo(cx + rr * 0.55, cy - rr * 0.5); g.lineTo(cx + rr * 0.55, cy + rr * 0.3); });
      tube(() => { g.beginPath(); g.ellipse(cx + rr * 0.32, cy + rr * 0.35, rr * 0.25, rr * 0.18, -0.3, 0, 7); });
      break;
    case "diamond":
      tube(() => { g.beginPath(); g.moveTo(cx - rr * 0.7, cy - rr * 0.25); g.lineTo(cx - rr * 0.35, cy - rr * 0.65); g.lineTo(cx + rr * 0.35, cy - rr * 0.65); g.lineTo(cx + rr * 0.7, cy - rr * 0.25); g.lineTo(cx, cy + rr * 0.75); g.closePath(); g.moveTo(cx - rr * 0.7, cy - rr * 0.25); g.lineTo(cx + rr * 0.7, cy - rr * 0.25); });
      break;
    case "star":
      tube(() => { g.beginPath(); for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - Math.PI / 2; const q = i % 2 ? rr * 0.38 : rr * 0.85; const x = cx + Math.cos(a) * q, y = cy + Math.sin(a) * q; if (i) g.lineTo(x, y); else g.moveTo(x, y); } g.closePath(); }, "#ffd35c");
      break;
    case "pepper":
      g.beginPath(); g.moveTo(cx - rr * 0.6, cy - rr * 0.3); g.bezierCurveTo(cx - rr * 0.2, cy - rr * 0.7, cx + rr * 0.6, cy - rr * 0.2, cx + rr * 0.7, cy + rr * 0.6); g.bezierCurveTo(cx + rr * 0.2, cy + rr * 0.3, cx - rr * 0.4, cy + rr * 0.1, cx - rr * 0.6, cy - rr * 0.3);
      g.fillStyle = "#d62828"; g.fill(); g.lineWidth = 8; g.strokeStyle = INK; g.stroke();
      g.strokeStyle = "#4caf50"; g.lineWidth = rr * 0.14; g.beginPath(); g.moveTo(cx - rr * 0.6, cy - rr * 0.3); g.quadraticCurveTo(cx - rr * 0.8, cy - rr * 0.7, cx - rr * 0.5, cy - rr * 0.8); g.stroke();
      break;
    case "mask":
      tube(() => { g.beginPath(); g.ellipse(cx, cy, rr * 0.65, rr * 0.75, 0, 0, 7); });
      tube(() => { g.beginPath(); g.arc(cx - rr * 0.25, cy - rr * 0.15, rr * 0.12, 0, 7); g.moveTo(cx + rr * 0.37, cy - rr * 0.15); g.arc(cx + rr * 0.25, cy - rr * 0.15, rr * 0.12, 0, 7); g.moveTo(cx - rr * 0.3, cy + rr * 0.3); g.quadraticCurveTo(cx, cy + rr * 0.55, cx + rr * 0.3, cy + rr * 0.3); });
      break;
    case "bolt":
      tube(() => { g.beginPath(); g.moveTo(cx + rr * 0.15, cy - rr * 0.85); g.lineTo(cx - rr * 0.45, cy + rr * 0.1); g.lineTo(cx, cy + rr * 0.1); g.lineTo(cx - rr * 0.15, cy + rr * 0.85); g.lineTo(cx + rr * 0.45, cy - rr * 0.15); g.lineTo(cx, cy - rr * 0.15); g.closePath(); }, "#ffe14d");
      break;
    case "bottle":
      tube(() => { g.beginPath(); g.moveTo(cx - rr * 0.1, cy - rr * 0.85); g.lineTo(cx + rr * 0.1, cy - rr * 0.85); g.lineTo(cx + rr * 0.1, cy - rr * 0.4); g.quadraticCurveTo(cx + rr * 0.35, cy - rr * 0.3, cx + rr * 0.35, cy); g.lineTo(cx + rr * 0.35, cy + rr * 0.75); g.lineTo(cx - rr * 0.35, cy + rr * 0.75); g.lineTo(cx - rr * 0.35, cy); g.quadraticCurveTo(cx - rr * 0.35, cy - rr * 0.3, cx - rr * 0.1, cy - rr * 0.4); g.closePath(); });
      break;
    case "eye":
      tube(() => { g.beginPath(); g.moveTo(cx - rr * 0.8, cy); g.quadraticCurveTo(cx, cy - rr * 0.7, cx + rr * 0.8, cy); g.quadraticCurveTo(cx, cy + rr * 0.7, cx - rr * 0.8, cy); });
      tube(() => { g.beginPath(); g.arc(cx, cy, rr * 0.22, 0, 7); }, "#ffe066");
      break;
  }
  g.restore();
}

function signBoard(g: Ctx, sp: FacadeSpec, x0: number, y0: number, x1: number, y1: number, r: Rng) {
  const w = x1 - x0, h = y1 - y0;
  const board = css(shade(hex(sp.accent), 0.28));
  const arch = sp.flags.arch;
  g.save();
  const outer = () => {
    g.beginPath();
    if (arch) {
      g.moveTo(x0 - 16, y1 + 16);
      g.lineTo(x0 - 16, y0 + h * 0.3);
      g.quadraticCurveTo((x0 + x1) / 2, y0 - h * 0.35, x1 + 16, y0 + h * 0.3);
      g.lineTo(x1 + 16, y1 + 16);
      g.closePath();
    } else rrect(g, x0 - 16, y0 - 16, w + 32, h + 32, 34);
  };
  outer();
  g.fillStyle = sp.accent;
  g.fill();
  g.lineWidth = 8;
  g.strokeStyle = INK;
  g.stroke();
  // inner board, inset
  g.beginPath();
  if (arch) {
    g.moveTo(x0, y1);
    g.lineTo(x0, y0 + h * 0.32);
    g.quadraticCurveTo((x0 + x1) / 2, y0 - h * 0.27, x1, y0 + h * 0.32);
    g.lineTo(x1, y1);
    g.closePath();
  } else rrect(g, x0, y0, w, h, 24);
  g.fillStyle = board;
  g.fill();
  g.save();
  g.clip();
  // sunburst rays
  const rcx = (x0 + x1) / 2, rcy = y0 + h * 0.3;
  g.fillStyle = css(shade(hex(sp.accent), 0.5), 0.55);
  for (let i = 0; i < 18; i += 2) {
    const a0 = (i / 18) * Math.PI * 2, a1 = ((i + 1) / 18) * Math.PI * 2;
    g.beginPath();
    g.moveTo(rcx, rcy);
    g.lineTo(rcx + Math.cos(a0) * w, rcy + Math.sin(a0) * w);
    g.lineTo(rcx + Math.cos(a1) * w, rcy + Math.sin(a1) * w);
    g.closePath();
    g.fill();
  }
  // gloss
  g.fillStyle = vgrad(g, 0, y0 - h * 0.3, y1, [[0, "rgba(255,255,255,0.18)"], [0.5, "rgba(255,255,255,0)"]]);
  g.fillRect(x0, y0 - h * 0.4, w, h * 1.4);
  g.restore();
  // re-trace the inner board edge (the clip block above left a ray as the current path)
  g.beginPath();
  if (arch) {
    g.moveTo(x0, y1);
    g.lineTo(x0, y0 + h * 0.32);
    g.quadraticCurveTo((x0 + x1) / 2, y0 - h * 0.27, x1, y0 + h * 0.32);
    g.lineTo(x1, y1);
    g.closePath();
  } else rrect(g, x0, y0, w, h, 24);
  g.lineWidth = 5;
  g.strokeStyle = sh(sp.accent, 0.55);
  g.stroke();
  // marquee bulbs
  if (sp.flags.bulbs) {
    const n = Math.round(w / 34);
    for (let i = 0; i <= n; i++) {
      for (const y of [arch ? null : y0 - 8, y1 + 8]) {
        if (y === null) continue;
        const x = x0 + (w * i) / n;
        g.shadowColor = "#ffdca0";
        g.shadowBlur = 14;
        g.fillStyle = "#fff0c0";
        g.beginPath();
        g.arc(x, y, 8, 0, 7);
        g.fill();
      }
    }
    g.shadowBlur = 0;
  }
  // icon + name + sub
  const iconY = arch ? y0 + h * 0.08 : y0 + h * 0.24;
  icon(g, sp.icon, rcx, iconY, Math.min(h * 0.22, w * 0.14), sp.neon);
  neonText(g, sp.name, rcx, y0 + h * 0.6, sp.font, h * 0.3, sp.neon, w * 0.88);
  paintText(g, sp.sub, rcx, y0 + h * 0.86, SIGN_FONTS[0], h * 0.12, "#fff2d6", w * 0.82);
  g.restore();
  void r;
}

function wallLamp(g: Ctx, cx: number, cy: number) {
  glowSpot(g, cx, cy + 10, 110, "#ffc46e", 0.45);
  inkRect(g, cx - 5, cy - 40, 10, 22, "#2c221e", 3);
  g.beginPath();
  g.moveTo(cx - 24, cy - 18);
  g.lineTo(cx + 24, cy - 18);
  g.lineTo(cx + 18, cy + 30);
  g.lineTo(cx - 18, cy + 30);
  g.closePath();
  g.fillStyle = "#ffe2a0";
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = INK;
  g.stroke();
  inkRect(g, cx - 28, cy - 26, 56, 10, "#3a2c26", 3);
  inkRect(g, cx - 20, cy + 28, 40, 9, "#3a2c26", 3);
}

function awning(g: Ctx, x0: number, x1: number, y0: number, h: number, cols: [string, string]) {
  const w = x1 - x0;
  const n = Math.max(6, Math.round(w / 90));
  const sw = w / n;
  const slope = h * 0.72;
  const inset = w * 0.05;
  g.save();
  for (let i = 0; i < n; i++) {
    const c = i % 2 ? cols[1] : cols[0];
    const xa = x0 + i * sw, xb = xa + sw;
    const ta = x0 + inset + (xa - x0) * (1 - (2 * inset) / w), tb = x0 + inset + (xb - x0) * (1 - (2 * inset) / w);
    g.beginPath();
    g.moveTo(ta, y0);
    g.lineTo(tb, y0);
    g.lineTo(xb, y0 + slope);
    g.lineTo(xa, y0 + slope);
    g.closePath();
    g.fillStyle = vgrad(g, 0, y0, y0 + slope, [[0, sh(c, 1.12)], [1, sh(c, 0.82)]]);
    g.fill();
    // scalloped valance
    g.beginPath();
    g.moveTo(xa, y0 + slope);
    g.lineTo(xb, y0 + slope);
    g.lineTo(xb, y0 + h - sw * 0.35);
    g.arc(xa + sw / 2, y0 + h - sw * 0.35, sw / 2, 0, Math.PI);
    g.closePath();
    g.fillStyle = sh(c, 0.88);
    g.fill();
  }
  // outline of the whole canopy
  g.beginPath();
  g.moveTo(x0 + inset, y0);
  g.lineTo(x1 - inset, y0);
  g.lineTo(x1, y0 + slope);
  g.lineTo(x1, y0 + h - sw * 0.35);
  for (let i = n - 1; i >= 0; i--) g.arc(x0 + i * sw + sw / 2, y0 + h - sw * 0.35, sw / 2, 0, Math.PI);
  g.lineTo(x0, y0 + slope);
  g.closePath();
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.stroke();
  g.strokeStyle = "rgba(255,245,225,0.55)";
  g.lineWidth = 4;
  g.beginPath();
  g.moveTo(x0, y0 + slope);
  g.lineTo(x1, y0 + slope);
  g.stroke();
  // shadow on the wall below
  g.fillStyle = vgrad(g, 0, y0 + h, y0 + h + 70, [[0, "rgba(0,0,0,0.38)"], [1, "rgba(0,0,0,0)"]]);
  g.fillRect(x0 + 10, y0 + h, w - 20, 70);
  g.restore();
}

const GOODS = ["#e85a4f", "#f2c14e", "#4fb0c6", "#9b6ad6", "#7ccf6b", "#f08ab0", "#f4efe2"];

function shopWindow(g: Ctx, x0: number, y0: number, x1: number, y1: number, interior: string, r: Rng, frame: string, lit = true) {
  const w = x1 - x0, h = y1 - y0;
  g.save();
  g.beginPath();
  g.rect(x0, y0, w, h);
  g.clip();
  const ic = hex(interior);
  g.fillStyle = lit
    ? vgrad(g, 0, y0, y1, [[0, css(shade(ic, 1.25))], [1, css(shade(ic, 0.55))]])
    : vgrad(g, 0, y0, y1, [[0, "#3b4558"], [1, "#1c2230"]]);
  g.fillRect(x0, y0, w, h);
  if (lit) {
    // shelves of goods
    const shelves = Math.max(2, Math.round(h / 140));
    for (let s = 1; s <= shelves; s++) {
      const sy = y0 + (h * s) / (shelves + 1);
      g.fillStyle = css(shade(ic, 0.42));
      g.fillRect(x0, sy, w, 8);
      let x = x0 + 8;
      while (x < x1 - 26) {
        const gw = r.range(16, 40), gh = r.range(22, 62);
        const col = hex(r.pick(GOODS));
        rrect(g, x, sy - gh, gw, gh, 5);
        g.fillStyle = css(col);
        g.fill();
        g.lineWidth = 3;
        g.strokeStyle = css(shade(col, 0.4));
        g.stroke();
        g.fillStyle = css(shade(col, 1.3));
        g.fillRect(x + 3, sy - gh + 4, 4, gh - 10);
        x += gw + r.range(4, 12);
      }
    }
  }
  // reflections
  g.fillStyle = "rgba(255,255,255,0.22)";
  g.beginPath();
  g.moveTo(x0 + w * 0.12, y1);
  g.lineTo(x0 + w * 0.24, y1);
  g.lineTo(x0 + w * 0.24 + h * 0.6, y0);
  g.lineTo(x0 + w * 0.12 + h * 0.6, y0);
  g.closePath();
  g.fill();
  g.fillStyle = "rgba(255,255,255,0.12)";
  g.beginPath();
  g.moveTo(x0 + w * 0.4, y1);
  g.lineTo(x0 + w * 0.45, y1);
  g.lineTo(x0 + w * 0.45 + h * 0.6, y0);
  g.lineTo(x0 + w * 0.4 + h * 0.6, y0);
  g.closePath();
  g.fill();
  g.restore();
  // frame
  g.lineWidth = 8;
  g.strokeStyle = INK;
  g.strokeRect(x0, y0, w, h);
  g.strokeStyle = frame;
  g.lineWidth = 10;
  g.beginPath();
  g.moveTo((x0 + x1) / 2, y0);
  g.lineTo((x0 + x1) / 2, y1);
  g.moveTo(x0, y0 + Math.min(110, h * 0.22));
  g.lineTo(x1, y0 + Math.min(110, h * 0.22));
  g.stroke();
  if (lit) glowSpot(g, (x0 + x1) / 2, y1, w * 0.7, "#ffc278", 0.22);
}

// Upper-floor residential window: lit (warm, curtains) or dark (blinds), with sill + lintel.
function homeWindow(g: Ctx, x: number, y: number, w: number, h: number, r: Rng, trim: string) {
  const lit = r.chance(0.55);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  if (lit) {
    g.fillStyle = vgrad(g, 0, y, y + h, [[0, "#ffe3a3"], [1, "#e89a52"]]);
    g.fillRect(x, y, w, h);
    // a silhouette or a lamp now and then
    if (r.chance(0.25)) {
      g.fillStyle = "rgba(60,30,30,0.55)";
      g.beginPath();
      g.arc(x + w * 0.5, y + h * 0.55, w * 0.12, 0, 7);
      g.fill();
      g.fillRect(x + w * 0.36, y + h * 0.66, w * 0.28, h * 0.4);
    }
    // curtains
    const cc = r.pick(["#c0392b", "#8e44ad", "#16a085", "#d35400", "#f1c40f", "#2c3e50"]);
    g.fillStyle = cc;
    g.fillRect(x, y, w * 0.2, h);
    g.fillRect(x + w * 0.8, y, w * 0.2, h);
  } else {
    g.fillStyle = vgrad(g, 0, y, y + h, [[0, "#3a4660"], [1, "#1b2234"]]);
    g.fillRect(x, y, w, h);
    g.fillStyle = "rgba(200,210,230,0.15)";
    for (let k = 0; k < h; k += 12) g.fillRect(x, y + k, w, 4);
  }
  g.fillStyle = "rgba(255,255,255,0.18)";
  g.beginPath();
  g.moveTo(x + w * 0.1, y + h);
  g.lineTo(x + w * 0.3, y + h);
  g.lineTo(x + w * 0.6, y);
  g.lineTo(x + w * 0.4, y);
  g.closePath();
  g.fill();
  g.restore();
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.strokeRect(x, y, w, h);
  g.strokeStyle = sh(trim, 0.9);
  g.lineWidth = 5;
  g.beginPath();
  g.moveTo(x + w / 2, y);
  g.lineTo(x + w / 2, y + h);
  g.stroke();
  inkRect(g, x - 10, y + h, w + 20, 14, sh(trim, 1.05), 4);
  inkRect(g, x - 6, y - 16, w + 12, 14, sh(trim, 0.9), 4);
  if (lit) glowSpot(g, x + w / 2, y + h / 2, w * 0.9, "#ffbe6e", 0.18);
}

function plant(g: Ctx, cx: number, base: number, size: number, r: Rng, pot = "#b8643a") {
  g.save();
  const cols = ["#225c34", "#42964e", "#42964e", "#5fb75d"];
  for (let i = 0; i < size / 6; i++) {
    const a = r.range(-Math.PI * 0.95, -Math.PI * 0.05);
    const ln = r.range(size * 0.45, size * 0.95);
    const sx = cx, sy = base - size * 0.5;
    const ex = cx + Math.cos(a) * ln, ey = sy + Math.sin(a) * ln * 0.8;
    const mx = (sx + ex) / 2, my = (sy + ey) / 2, wv = size * 0.09;
    g.beginPath();
    g.moveTo(sx, sy);
    g.quadraticCurveTo(mx - wv, my - wv * 0.4, ex, ey);
    g.quadraticCurveTo(mx + wv, my + wv * 0.4, sx, sy);
    g.fillStyle = r.pick(cols);
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = "#12281a";
    g.stroke();
  }
  const pw = size * 0.42;
  g.beginPath();
  g.moveTo(cx - pw, base - size * 0.55);
  g.lineTo(cx + pw, base - size * 0.55);
  g.lineTo(cx + pw * 0.78, base);
  g.lineTo(cx - pw * 0.78, base);
  g.closePath();
  g.fillStyle = vgrad(g, 0, base - size * 0.55, base, [[0, sh(pot, 1.1)], [1, sh(pot, 0.75)]]);
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = INK;
  g.stroke();
  inkRect(g, cx - pw - 6, base - size * 0.6, pw * 2 + 12, size * 0.1, sh(pot, 1.15), 5);
  g.restore();
}

function palm(g: Ctx, cx: number, base: number, h: number, r: Rng) {
  g.save();
  g.lineCap = "round";
  const lean = r.range(-0.12, 0.12) * h;
  g.strokeStyle = INK;
  g.lineWidth = h * 0.06;
  g.beginPath();
  g.moveTo(cx, base);
  g.quadraticCurveTo(cx + lean * 0.2, base - h * 0.5, cx + lean, base - h);
  g.stroke();
  g.strokeStyle = "#8a6a46";
  g.lineWidth = h * 0.04;
  g.stroke();
  const tx = cx + lean, ty = base - h;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2 + r.range(-0.2, 0.2);
    const ln = h * r.range(0.2, 0.28);
    const ex = tx + Math.cos(a) * ln, ey = ty + Math.sin(a) * ln * 0.55 + ln * 0.25;
    g.beginPath();
    g.moveTo(tx, ty);
    g.quadraticCurveTo((tx + ex) / 2, ty - ln * 0.25, ex, ey);
    g.lineWidth = h * 0.05;
    g.strokeStyle = INK;
    g.stroke();
    g.lineWidth = h * 0.032;
    g.strokeStyle = r.pick(["#2f7d3a", "#3f9a46", "#4fae4f"]);
    g.stroke();
  }
  g.restore();
}

// ---- building types -----------------------------------------------------------------

function drawShop(g: Ctx, sp: FacadeSpec, DW: number, DH: number, r: Rng, twoStory: boolean) {
  const pad = 70;
  const bx0 = pad + (sp.flags.blade ? 0 : 20), bx1 = DW - pad - (sp.flags.blade ? 120 : 20);
  const base = DH - 40;
  const top = DH * (twoStory ? 0.17 : 0.24);
  rooftop(g, bx0, bx1, top, r);
  fillMaterial(g, sp.wall, sp.wallColor, bx0, top, bx1 - bx0, base - top, 1, sp.seed % 97);
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.strokeRect(bx0, top, bx1 - bx0, base - top);
  // grime streaks under the cornice
  g.fillStyle = vgrad(g, 0, top, top + (base - top) * 0.5, [[0, "rgba(30,20,20,0.25)"], [1, "rgba(30,20,20,0)"]]);
  for (let i = 0; i < 6; i++) {
    const x = bx0 + r.range(0.05, 0.95) * (bx1 - bx0);
    g.fillRect(x, top, r.range(8, 24), (base - top) * r.range(0.15, 0.4));
  }
  cornice(g, bx0, bx1, top + 10, sp.trim, sp.flags.deco);
  pilasters(g, bx0, bx1, top + 50, base, sp.trim);
  const W = bx1 - bx0;

  let y = top + 90;
  if (twoStory) {
    // upper floor: a row of homes/offices
    const n = W > 900 ? 3 : 2;
    const ww = (W - 140) / n - 60;
    for (let i = 0; i < n; i++) homeWindow(g, bx0 + 100 + i * (ww + 60), y + 30, ww, 210, r, sp.trim);
    if (sp.flags.fireEscape) fireEscape(g, bx0 + 80, bx1 - 80, y + 230, 1);
    y += 300;
  }
  const signH = twoStory ? (base - top) * 0.2 : (base - top) * 0.32;
  signBoard(g, sp, bx0 + 90, y + (sp.flags.arch ? signH * 0.2 : 20), bx1 - 90, y + signH, r);
  y += signH + 40;
  if (sp.flags.lamps) {
    wallLamp(g, bx0 + 28, y + 30);
    wallLamp(g, bx1 - 28, y + 30);
  }
  const awH = (base - top) * 0.17;
  awning(g, bx0 + 50, bx1 - 50, y, awH, sp.awning);
  y += awH + 40;
  // storefront
  const frame = css(shade(hex(sp.door), 0.7));
  inkRect(g, bx0 + 56, y - 16, W - 112, base - 90 - y + 16, frame, 6);
  const doorW = Math.min(240, W * 0.22);
  const dx0 = (bx0 + bx1 - doorW) / 2;
  const fy1 = base - 120;
  shopWindow(g, bx0 + 90, y, dx0 - 34, fy1, sp.interior, r, frame);
  shopWindow(g, dx0 + doorW + 34, y, bx1 - 90, fy1, sp.interior, r, frame);
  // window decals
  paintText(g, r.pick(["OPEN LATE", "COME IN", "WELCOME", "BEST IN LA", "SINCE 1962", "CASH ONLY"]), (bx0 + 90 + dx0 - 34) / 2, y + 50, SIGN_FONTS[0], 36, "#fff6e0", (dx0 - bx0 - 124) * 0.9);
  // door
  fillMaterial(g, "wood", sp.door, dx0, y - 30, doorW, base - 90 - y + 30, 1, sp.seed % 13);
  g.lineWidth = 7;
  g.strokeStyle = INK;
  g.strokeRect(dx0, y - 30, doorW, base - 90 - y + 30);
  shopWindow(g, dx0 + 30, y, dx0 + doorW - 30, y + (fy1 - y) * 0.6, sp.interior, r, frame);
  rrect(g, dx0 + 44, y + (fy1 - y) * 0.25, doorW - 88, 56, 8);
  g.fillStyle = "#2a2220";
  g.fill();
  neonText(g, "OPEN", dx0 + doorW / 2, y + (fy1 - y) * 0.25 + 28, SIGN_FONTS[0], 36, "#ff4d6d", doorW - 100);
  g.beginPath();
  g.arc(dx0 + doorW - 40, y + (fy1 - y) * 0.75, 11, 0, 7);
  g.fillStyle = "#e0b850";
  g.fill();
  g.lineWidth = 4;
  g.strokeStyle = INK;
  g.stroke();
  // kickplate + step
  inkRect(g, bx0 + 30, base - 90, W - 60, 90, sh(sp.trim, 0.7), 6);
  inkRect(g, dx0 - 26, base - 34, doorW + 52, 34, "#97938c", 5);
  // blade sign
  if (sp.flags.blade) {
    const bx = bx1 + 18, by0 = top + 140, by1 = Math.min(by0 + 640, base - 300);
    g.lineWidth = 9;
    g.strokeStyle = "#2a2222";
    g.beginPath();
    g.moveTo(bx1 - 30, by0 + 24);
    g.lineTo(bx + 60, by0 + 24);
    g.moveTo(bx1 - 30, by1 - 24);
    g.lineTo(bx + 60, by1 - 24);
    g.stroke();
    inkRect(g, bx, by0, 110, by1 - by0, sh(sp.accent, 0.85), 7, 24);
    inkRect(g, bx + 12, by0 + 12, 86, by1 - by0 - 24, css(shade(hex(sp.accent), 0.25)), 3, 16);
    const word = sp.sub.split(" ")[0].replace(/[^A-Z]/g, "").slice(0, 7) || "OPEN";
    const step = (by1 - by0 - 60) / word.length;
    for (let i = 0; i < word.length; i++) neonText(g, word[i], bx + 55, by0 + 30 + step * (i + 0.5), SIGN_FONTS[0], Math.min(78, step * 0.9), sp.neon, 80);
  }
  if (sp.flags.plants) {
    plant(g, bx0 + 20, base + 6, 220, r);
    plant(g, bx1 - 20, base + 6, 220, r, r.pick(["#b8643a", "#3d6e8f", "#8c4a7a", "#c9a227"]));
  }
  if (sp.flags.board) {
    const sx = bx0 + 170;
    g.beginPath();
    g.moveTo(sx, base - 150);
    g.lineTo(sx + 150, base - 150);
    g.lineTo(sx + 170, base + 6);
    g.lineTo(sx - 20, base + 6);
    g.closePath();
    g.fillStyle = "#2e2826";
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = INK;
    g.stroke();
    paintText(g, "TODAY", sx + 75, base - 98, SIGN_FONTS[0], 30, "#ffe6a8", 130);
    paintText(g, r.pick(["2 FOR 1", "SPECIAL", "$5 DEAL", "HAPPY HR"]), sx + 75, base - 54, SIGN_FONTS[0], 28, "#ffffff", 140);
  }
}

function fireEscape(g: Ctx, x0: number, x1: number, y: number, levels: number) {
  g.save();
  g.strokeStyle = "#1d1b20";
  for (let l = 0; l < levels; l++) {
    const yy = y + l * 280;
    g.lineWidth = 8;
    g.beginPath();
    g.moveTo(x0, yy);
    g.lineTo(x1, yy);
    g.moveTo(x0, yy - 70);
    g.lineTo(x1, yy - 70);
    g.stroke();
    g.lineWidth = 4;
    for (let x = x0; x <= x1; x += 26) {
      g.beginPath();
      g.moveTo(x, yy);
      g.lineTo(x, yy - 70);
      g.stroke();
    }
  }
  g.restore();
}

function drawTowerish(g: Ctx, sp: FacadeSpec, DW: number, DH: number, r: Rng, tall: boolean) {
  const pad = 60;
  const bx0 = pad, bx1 = DW - pad, base = DH - 30;
  const crown = tall ? DH * 0.08 : DH * 0.1;
  const top = crown + 60;
  const W = bx1 - bx0;
  // rooftop: sign letters or water tank + antenna
  if (sp.flags.rooftopSign) {
    const sy = top - 30;
    g.strokeStyle = "#2a2a30";
    g.lineWidth = 6;
    for (let x = bx0 + 40; x < bx1 - 30; x += 60) {
      g.beginPath();
      g.moveTo(x, sy);
      g.lineTo(x + 30, sy - 120);
      g.moveTo(x + 30, sy);
      g.lineTo(x, sy - 120);
      g.stroke();
    }
    neonText(g, sp.name.replace("THE ", ""), (bx0 + bx1) / 2, sy - 70, SIGN_FONTS[0], 130, sp.neon, W * 0.95);
  } else {
    rooftop(g, bx0, bx1, top, r);
  }
  if (tall && sp.flags.deco && !sp.flags.rooftopSign) {
    // stepped deco crown + spire
    const cx = (bx0 + bx1) / 2;
    fillMaterial(g, sp.wall === "glass" ? "concrete" : sp.wall, sp.wallColor, cx - W * 0.3, top - 140, W * 0.6, 150, 1, 3);
    g.lineWidth = 6;
    g.strokeStyle = INK;
    g.strokeRect(cx - W * 0.3, top - 140, W * 0.6, 150);
    fillMaterial(g, sp.wall === "glass" ? "concrete" : sp.wall, sp.wallColor, cx - W * 0.16, top - 260, W * 0.32, 130, 1, 4);
    g.strokeRect(cx - W * 0.16, top - 260, W * 0.32, 130);
    // lit crown windows + a gold band
    for (let i = 0; i < 4; i++) {
      g.fillStyle = "#ffd98a";
      g.fillRect(cx - W * 0.24 + i * W * 0.13, top - 110, W * 0.07, 70);
    }
    g.fillStyle = sp.accent;
    g.fillRect(cx - W * 0.16, top - 150, W * 0.32, 16);
    g.lineWidth = 10;
    g.strokeStyle = INK;
    g.beginPath();
    g.moveTo(cx, top - 260);
    g.lineTo(cx, top - 420);
    g.stroke();
    glowSpot(g, cx, top - 420, 50, "#ff4040", 0.8);
  }
  const glassTower = sp.wall === "glass";
  fillMaterial(g, sp.wall, glassTower ? "#3c5a7a" : sp.wallColor, bx0, top, W, base - top, 1, sp.seed % 97);
  g.lineWidth = 7;
  g.strokeStyle = INK;
  g.strokeRect(bx0, top, W, base - top);
  cornice(g, bx0, bx1, top + 10, sp.trim, false);
  // vertical piers
  const bays = Math.max(2, Math.round(W / 210));
  const bayW = (W - 80) / bays;
  for (let i = 0; i <= bays; i++) {
    const px = bx0 + 40 + i * bayW - 14;
    g.fillStyle = sh(sp.trim, 0.92, glassTower ? 0.9 : 0.55);
    g.fillRect(px, top + 50, 28, base - top - 50);
  }
  // floors of windows (ground floor reserved for the lobby)
  const lobbyH = Math.min(560, (base - top) * 0.22);
  const floorsTop = top + 90;
  const floorsBot = base - lobbyH - 40;
  const fh = (floorsBot - floorsTop) / sp.floors;
  for (let f = 0; f < sp.floors; f++) {
    const y = floorsTop + f * fh;
    for (let i = 0; i < bays; i++) {
      const x = bx0 + 40 + i * bayW + 26;
      homeWindow(g, x, y + fh * 0.18, bayW - 52, fh * 0.6, r, sp.trim);
    }
    if (sp.flags.balconies && !tall && f % 2 === 1) {
      for (let i = 0; i < bays; i += 2) {
        const x = bx0 + 40 + i * bayW + 10;
        inkRect(g, x, y + fh * 0.78, bayW - 20, 18, sh(sp.trim, 1.0), 4);
        g.strokeStyle = INK;
        g.lineWidth = 4;
        for (let k = x + 10; k < x + bayW - 20; k += 22) {
          g.beginPath();
          g.moveTo(k, y + fh * 0.78);
          g.lineTo(k, y + fh * 0.62);
          g.stroke();
        }
        g.beginPath();
        g.moveTo(x, y + fh * 0.62);
        g.lineTo(x + bayW - 20, y + fh * 0.62);
        g.stroke();
      }
    }
  }
  if (sp.flags.fireEscape && !tall) {
    const fx0 = bx0 + 40 + bayW * 0.1, fx1 = fx0 + bayW * 0.8;
    g.save();
    g.strokeStyle = "#1d1b20";
    for (let f = 1; f < sp.floors; f++) {
      const y = floorsTop + f * fh;
      g.lineWidth = 7;
      g.beginPath();
      g.moveTo(fx0, y);
      g.lineTo(fx1, y);
      g.moveTo(fx0, y - fh * 0.3);
      g.lineTo(fx1, y - fh * 0.3);
      g.moveTo(fx0 + 10, y);
      g.lineTo(fx1 - 10, y + fh * 0.98);
      g.stroke();
    }
    g.restore();
  }
  // lobby: canopy with the building's name, glass doors, lamps
  const ly = base - lobbyH;
  inkRect(g, bx0 + 20, ly, W - 40, lobbyH, sh(sp.trim, 0.85), 6);
  const cw = Math.min(W * 0.7, 700);
  const cx = (bx0 + bx1) / 2;
  shopWindow(g, cx - cw * 0.4, ly + lobbyH * 0.35, cx + cw * 0.4, base - 20, sp.interior, r, css(shade(hex(sp.trim), 0.5)));
  inkRect(g, cx - cw / 2, ly + 30, cw, lobbyH * 0.2, sp.accent, 6, 14);
  paintText(g, sp.name, cx, ly + 30 + lobbyH * 0.1, sp.font, lobbyH * 0.14, "#fff3d8", cw * 0.9);
  if (sp.flags.lamps) {
    wallLamp(g, cx - cw * 0.5 - 50, ly + lobbyH * 0.5);
    wallLamp(g, cx + cw * 0.5 + 50, ly + lobbyH * 0.5);
  }
  if (!tall && sp.flags.plants) {
    plant(g, bx0 + 60, base + 4, 200, r);
    plant(g, bx1 - 60, base + 4, 200, r);
  }
  // vertical sign down the side for hotels
  if (sp.sub === "HOTEL") {
    const vx = bx1 - 30, vy0 = floorsTop + fh * 0.5;
    const word = "HOTEL";
    inkRect(g, vx - 50, vy0, 100, fh * Math.min(sp.floors - 1, 4), css(shade(hex(sp.accent), 0.3)), 6, 16);
    const step = (fh * Math.min(sp.floors - 1, 4)) / word.length;
    for (let i = 0; i < word.length; i++) neonText(g, word[i], vx, vy0 + step * (i + 0.5), SIGN_FONTS[0], Math.min(80, step * 0.85), sp.neon, 80);
  }
}

function drawHouse(g: Ctx, sp: FacadeSpec, DW: number, DH: number, r: Rng, duplex: boolean) {
  const pad = 60;
  const bx0 = pad + 40, bx1 = DW - pad - 40, base = DH - 30;
  const W = bx1 - bx0;
  const eave = DH * (duplex ? 0.3 : 0.42);
  const ridge = DH * 0.08;
  const roofCol = r.pick(["#8b3a2f", "#4b4f5c", "#6a4a3a", "#2f4a5a", "#a0522d"]);
  if (sp.flags.palm) palm(g, r.chance(0.5) ? bx0 + 160 : bx1 - 160, base, DH * 0.82, r);
  // walls
  fillMaterial(g, sp.wall, sp.wallColor, bx0, eave, W, base - eave, 1, sp.seed % 97);
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.strokeRect(bx0, eave, W, base - eave);
  // gable roof with shingles
  g.save();
  g.beginPath();
  g.moveTo(bx0 - 50, eave + 10);
  g.lineTo((bx0 + bx1) / 2, ridge);
  g.lineTo(bx1 + 50, eave + 10);
  g.closePath();
  g.fillStyle = roofCol;
  g.fill();
  g.clip();
  g.strokeStyle = css(shade(hex(roofCol), 0.7));
  g.lineWidth = 4;
  for (let y = ridge; y < eave + 20; y += 26) {
    g.beginPath();
    g.moveTo(bx0 - 60, y);
    g.lineTo(bx1 + 60, y);
    g.stroke();
    for (let x = bx0 - 60 + ((y / 26) % 2) * 20; x < bx1 + 60; x += 40) {
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x, y + 26);
      g.stroke();
    }
  }
  g.fillStyle = vgrad(g, 0, ridge, eave, [[0, "rgba(255,240,220,0.18)"], [1, "rgba(0,0,0,0.2)"]]);
  g.fillRect(bx0 - 60, ridge, W + 120, eave - ridge + 20);
  g.restore();
  g.beginPath();
  g.moveTo(bx0 - 50, eave + 10);
  g.lineTo((bx0 + bx1) / 2, ridge);
  g.lineTo(bx1 + 50, eave + 10);
  g.lineWidth = 7;
  g.strokeStyle = INK;
  g.stroke();
  inkRect(g, bx0 - 50, eave + 4, W + 100, 22, sh(sp.trim, 1.0), 5);
  // gable vent
  g.beginPath();
  g.arc((bx0 + bx1) / 2, (ridge + eave) / 2 + 30, 34, 0, 7);
  g.fillStyle = "#2a2a32";
  g.fill();
  g.lineWidth = 5;
  g.strokeStyle = INK;
  g.stroke();
  // windows + door
  const doorW = Math.min(180, W * 0.18);
  const dx = duplex ? (bx0 + bx1) / 2 - doorW / 2 : bx0 + W * 0.62;
  const wy = duplex ? eave + 90 : eave + 70;
  const rowH = duplex ? (base - eave - 120) / 2 : base - eave - 120;
  const rows = duplex ? 2 : 1;
  for (let row = 0; row < rows; row++) {
    const y = wy + row * rowH;
    const wh = Math.min(rowH * 0.6, 220);
    homeWindow(g, bx0 + 60, y + 20, W * 0.22, wh, r, sp.trim);
    if (duplex || row === 0) homeWindow(g, bx1 - 60 - W * 0.22, y + 20, W * 0.22, wh, r, sp.trim);
  }
  fillMaterial(g, "wood", sp.door, dx, base - 300, doorW, 300, 1, 5);
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.strokeRect(dx, base - 300, doorW, 300);
  g.beginPath();
  g.arc(dx + doorW - 30, base - 150, 9, 0, 7);
  g.fillStyle = "#e0b850";
  g.fill();
  wallLamp(g, dx - 40, base - 260);
  // porch roof + steps
  if (sp.flags.porch) {
    inkRect(g, dx - 80, base - 340, doorW + 160, 30, sh(sp.trim, 0.9), 5);
    inkRect(g, dx - 70, base - 310, 18, 310, sh(sp.trim, 1.05), 4);
    inkRect(g, dx + doorW + 52, base - 310, 18, 310, sh(sp.trim, 1.05), 4);
  }
  inkRect(g, dx - 30, base - 24, doorW + 60, 24, "#9a958e", 4);
  // shrubs + fence
  for (const sx of [bx0 + 40, bx1 - 40]) {
    g.beginPath();
    g.ellipse(sx, base - 50, 90, 60, 0, 0, 7);
    g.fillStyle = "#3f8f47";
    g.fill();
    g.lineWidth = 5;
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = "#62b35f";
    g.beginPath();
    g.ellipse(sx - 20, base - 70, 40, 24, 0, 0, 7);
    g.fill();
  }
  if (sp.flags.fence) {
    g.fillStyle = "#f4efe4";
    for (let x = bx0 - 40; x < bx1 + 40; x += 34) {
      if (x > dx - 40 && x < dx + doorW + 30) continue;
      g.beginPath();
      g.moveTo(x, base);
      g.lineTo(x, base - 110);
      g.lineTo(x + 10, base - 126);
      g.lineTo(x + 20, base - 110);
      g.lineTo(x + 20, base);
      g.closePath();
      g.fill();
      g.lineWidth = 3;
      g.strokeStyle = INK;
      g.stroke();
    }
  }
  void fontOf;
}
