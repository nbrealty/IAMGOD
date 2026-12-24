// Procedural side-view cars in the house style (ink outline, glossy cel paint, lit lamps).
// Art faces LEFT like the painted vehicles; the renderer mirrors cars travelling right.

import { type AnyCanvas, Rng, hex, css, shade, makeCanvas, ctxOf, finishSprite, glowSpot, INK, paintText, SIGN_FONTS } from "./core.ts";

export type CarKind = "sedan" | "hatch" | "suv" | "pickup" | "taxi" | "sports" | "wagon";
export const CAR_KINDS: CarKind[] = ["sedan", "hatch", "suv", "pickup", "taxi", "sports", "wagon"];
const PAINTS = ["#d62828", "#1d3557", "#f1faee", "#2a9d8f", "#e9c46a", "#6d6875", "#111111", "#8ecae6", "#bc4749", "#606c38", "#ffb703", "#c0c0c8", "#7b2cbf", "#f28482"];

export interface CarSpec {
  seed: number;
  kind: CarKind;
  paint: string;
  h: number; // draw height in world units (wheels to roof)
  aspect: number; // width / height of the baked sprite
}

export function makeCarSpec(seed: number): CarSpec {
  const r = new Rng(seed * 131 + 7);
  const kind = r.pick(CAR_KINDS);
  const paint = kind === "taxi" ? "#f6c700" : r.pick(PAINTS);
  const dims: Record<CarKind, [number, number]> = {
    sedan: [46, 3.1], hatch: [46, 2.55], suv: [58, 2.55], pickup: [54, 3.0], taxi: [48, 3.1], sports: [38, 3.4], wagon: [48, 3.2],
  };
  const [h, aspect] = dims[kind];
  return { seed, kind, paint, h, aspect };
}

// Body profile as [x, y] points in a 1000 x (1000/aspect) box: front (left) to rear, roofline.
function profile(kind: CarKind): { body: number[][]; cabin: number[][]; wheelX: [number, number]; wheelR: number } {
  switch (kind) {
    case "hatch":
      return { body: [[30, 250], [60, 175], [240, 150], [950, 150], [975, 230], [975, 300], [30, 300]], cabin: [[250, 150], [380, 50], [820, 45], [930, 150]], wheelX: [210, 790], wheelR: 72 };
    case "suv":
      return { body: [[25, 250], [40, 170], [220, 140], [960, 140], [975, 300], [25, 300]], cabin: [[230, 140], [330, 30], [930, 30], [955, 140]], wheelX: [200, 800], wheelR: 82 };
    case "pickup":
      return { body: [[25, 250], [40, 170], [230, 150], [975, 150], [975, 300], [25, 300]], cabin: [[240, 150], [330, 40], [560, 40], [590, 150]], wheelX: [190, 800], wheelR: 78 };
    case "sports":
      return { body: [[20, 240], [50, 195], [300, 160], [900, 160], [980, 210], [980, 280], [20, 280]], cabin: [[330, 160], [480, 85], [720, 85], [860, 160]], wheelX: [190, 810], wheelR: 64 };
    case "wagon":
      return { body: [[25, 250], [50, 185], [230, 160], [965, 160], [975, 300], [25, 300]], cabin: [[240, 160], [350, 60], [935, 60], [960, 160]], wheelX: [200, 800], wheelR: 70 };
    default: // sedan, taxi
      return { body: [[25, 250], [50, 185], [250, 160], [780, 160], [960, 185], [975, 300], [25, 300]], cabin: [[260, 160], [390, 55], [690, 55], [800, 160]], wheelX: [210, 800], wheelR: 72 };
  }
}

export function bakeCar(spec: CarSpec, pxH: number): AnyCanvas {
  const BW = 1000, BH = BW / spec.aspect;
  const s = pxH / BH;
  const c = makeCanvas(BW * s, pxH);
  const g = ctxOf(c);
  g.save();
  g.scale(s, s);
  g.translate(0, BH - 340); // wheels sit at the bottom of the canvas
  const r = new Rng(spec.seed);
  const P = profile(spec.kind);
  const paint = hex(spec.paint);
  const path = (pts: number[][]) => {
    g.beginPath();
    g.moveTo(pts[0][0], pts[0][1]);
    for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1]);
    g.closePath();
  };
  // cabin glass
  path(P.cabin);
  const glass = g.createLinearGradient(0, 30, 0, 160);
  glass.addColorStop(0, "#9fc3e6");
  glass.addColorStop(1, "#27384f");
  g.fillStyle = glass;
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = INK;
  g.stroke();
  // pillar between windows
  const mid = (P.cabin[1][0] + P.cabin[2][0]) / 2;
  g.fillStyle = css(shade(paint, 0.75));
  g.fillRect(mid - 12, P.cabin[1][1], 24, 165 - P.cabin[1][1]);
  // window glare
  g.fillStyle = "rgba(255,255,255,0.35)";
  g.beginPath();
  g.moveTo(P.cabin[1][0] + 40, P.cabin[1][1] + 10);
  g.lineTo(P.cabin[1][0] + 90, P.cabin[1][1] + 10);
  g.lineTo(P.cabin[1][0] + 20, 150);
  g.lineTo(P.cabin[1][0] - 30, 150);
  g.closePath();
  g.fill();
  // body with glossy vertical gradient
  path(P.body);
  const body = g.createLinearGradient(0, 140, 0, 300);
  body.addColorStop(0, css(shade(paint, 1.25)));
  body.addColorStop(0.35, css(paint));
  body.addColorStop(1, css(shade(paint, 0.6)));
  g.fillStyle = body;
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = INK;
  g.stroke();
  // specular streak along the shoulder
  g.strokeStyle = "rgba(255,255,255,0.55)";
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(80, 190);
  g.lineTo(900, 182);
  g.stroke();
  // door seams + handles
  g.strokeStyle = css(shade(paint, 0.45));
  g.lineWidth = 5;
  for (const x of [mid - 8, P.cabin[0][0] + 20]) {
    g.beginPath();
    g.moveTo(x, 165);
    g.lineTo(x - 6, 290);
    g.stroke();
  }
  g.fillStyle = css(shade(paint, 0.4));
  g.fillRect(mid - 70, 200, 40, 10);
  g.fillRect(mid + 50, 200, 40, 10);
  // pickup bed
  if (spec.kind === "pickup") {
    g.fillStyle = css(shade(paint, 0.7));
    g.fillRect(600, 150, 360, 22);
  }
  // taxi roof sign + checker stripe
  if (spec.kind === "taxi") {
    g.fillStyle = "#111";
    for (let x = 60; x < 950; x += 40) g.fillRect(x, 235 + ((x / 40) % 2) * 12, 20, 12);
    g.fillStyle = "#fff4c0";
    g.beginPath();
    g.rect(460, 10, 140, 45);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = INK;
    g.stroke();
    paintText(g, "TAXI", 530, 33, SIGN_FONTS[0], 34, "#e63946", 130);
  }
  // lamps: headlight at the front (left), tail light at the rear
  glowSpot(g, 30, 220, 120, "#fff2c0", 0.55);
  g.fillStyle = "#fff6d0";
  g.beginPath();
  g.ellipse(48, 222, 24, 18, 0, 0, 7);
  g.fill();
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.stroke();
  glowSpot(g, 972, 225, 70, "#ff3030", 0.5);
  g.fillStyle = "#e01e37";
  g.fillRect(950, 205, 26, 34);
  // bumpers
  g.fillStyle = "#2a2a2e";
  g.fillRect(10, 280, 90, 22);
  g.fillRect(900, 280, 85, 22);
  // wheels
  for (const wx of P.wheelX) {
    g.beginPath();
    g.arc(wx, 300, P.wheelR + 14, Math.PI, 0);
    g.fillStyle = "#151518";
    g.fill(); // wheel arch
    g.beginPath();
    g.arc(wx, 300, P.wheelR, 0, Math.PI * 2);
    g.fillStyle = "#1c1c20";
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = INK;
    g.stroke();
    g.beginPath();
    g.arc(wx, 300, P.wheelR * 0.55, 0, Math.PI * 2);
    g.fillStyle = r.chance(0.5) ? "#c9ccd4" : "#8c8f99";
    g.fill();
    g.strokeStyle = "#555a66";
    g.lineWidth = 6;
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      g.beginPath();
      g.moveTo(wx, 300);
      g.lineTo(wx + Math.cos(a) * P.wheelR * 0.5, 300 + Math.sin(a) * P.wheelR * 0.5);
      g.stroke();
    }
    g.fillStyle = "#e8eaf0";
    g.beginPath();
    g.arc(wx - P.wheelR * 0.18, 300 - P.wheelR * 0.18, P.wheelR * 0.12, 0, 7);
    g.fill();
  }
  g.restore();
  return finishSprite(c, Math.max(1.2, 9 * s));
}
