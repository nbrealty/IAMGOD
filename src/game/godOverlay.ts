// The god's-eye layer drawn over the boulevard: prayer markers floating above the souls who are
// praying, and a short flourish wherever an intervention lands (or a prayer lapses). Drawn in WORLD
// space after the post-grade so it stays bright and readable at night, sized in SCREEN pixels so a
// marker stays tappable-looking at any zoom. Pure drawing: it reads GodLoop, never mutates it.

import type { GodLoop, Burst, Prayer } from "../soul/prayer";
import type { NeedKey } from "../soul/types";
import { haloTexture, shaftTexture, ringTexture, smokeTexture } from "./procFx";

export interface OverlaySoul {
  id: string;
  x: number;
  y: number; // foot-Y
}

// One colour per need so the queue and the street read the same at a glance.
export const NEED_COLOR: Record<NeedKey, string> = {
  survival: "#ff8a5c",
  safety: "#ffd166",
  belonging: "#ff6fa8",
  esteem: "#7cc8ff",
  actualization: "#b994ff",
};
export const NEED_GLYPH: Record<NeedKey, string> = {
  survival: "🍞",
  safety: "🛡",
  belonging: "💗",
  esteem: "⭐",
  actualization: "✧",
};

const BURST_COLOR: Record<Burst["kind"], string> = {
  bless: "#ffe08a",
  omen: "#c9a6ff",
  nudge: "#6ff0d2",
  test: "#d8dde6",
  lapse: "#8a8f99",
  peak: "#ffd76a",
  darknight: "#6a4c9c",
};

const BURST_LIFE = 1.8; // seconds
const HEAD_H = 92; // world px from feet to just above the head (CHAR_BODY_H 78 + margin)

interface LiveBurst extends Burst {
  t0: number; // seconds (renderer clock)
}

export class GodOverlay {
  private live: LiveBurst[] = [];
  selectedPrayerId: string | null = null;
  private god: GodLoop;

  constructor(god: GodLoop) {
    this.god = god;
    // Bake the code-generated textures in small slices after load, so the first prayer or
    // blessing never hitches while noise is computed (~40–80ms per texture on a phone).
    const keys = [...Object.values(NEED_COLOR), BURST_COLOR.bless, BURST_COLOR.peak];
    keys.forEach((c, i) => setTimeout(() => haloTexture(c), 600 + i * 140));
    [BURST_COLOR.bless, BURST_COLOR.peak].forEach((c, i) => setTimeout(() => shaftTexture(c), 2200 + i * 140));
  }

  draw(ctx: CanvasRenderingContext2D, souls: OverlaySoul[], zoom: number, tSec: number) {
    for (const b of this.god.takeBursts()) this.live.push({ ...b, t0: tSec });
    this.live = this.live.filter((b) => tSec - b.t0 < BURST_LIFE);

    const pos = new Map(souls.map((s) => [s.id, s]));
    const px = 1 / zoom; // one screen pixel in world units

    // Dark Night souls get a slow, dim crescent over the head (they've gone quiet).
    for (const s of souls) {
      if (!this.god.isInDarkNight(s.id)) continue;
      const sm = smokeTexture(BURST_COLOR.darknight);
      const sw = 90, sh = 120;
      ctx.save();
      ctx.globalAlpha = 0.55 + 0.1 * Math.sin(tSec * 0.9 + s.x);
      ctx.drawImage(sm, s.x - sw / 2, s.y - sh + 10, sw, sh);
      ctx.restore();
      this.glyph(ctx, s.x, s.y - HEAD_H * 0.92, "☾", 16 * px, "rgba(170,150,220,0.85)");
    }

    for (const p of this.god.prayers) {
      const s = pos.get(p.soulId);
      if (s) this.drawPrayer(ctx, p, s, px, tSec);
    }

    for (const b of this.live) {
      const s = pos.get(b.soulId);
      if (s) this.drawBurst(ctx, b, s, px, tSec);
    }
  }

  private drawPrayer(ctx: CanvasRenderingContext2D, p: Prayer, s: OverlaySoul, px: number, tSec: number) {
    const praise = p.kind === "praise";
    const color = praise ? "#ffd76a" : NEED_COLOR[p.need];
    const selected = p.id === this.selectedPrayerId;
    const left = this.god.minutesLeft(p);
    const life = Math.max(1, p.expiresAt - p.createdAt);
    const frac = left / life;
    // Pulse faster as the prayer runs out — urgency you can see without reading a number.
    const speed = frac < 0.25 ? 7 : frac < 0.5 ? 4.5 : 2.6;
    const pulse = 0.5 + 0.5 * Math.sin(tSec * speed + s.x * 0.01);
    const bob = Math.sin(tSec * 2 + s.x * 0.02) * 3 * px;
    const cx = s.x;
    const cy = s.y - HEAD_H + bob;
    const r = (selected ? 15 : 12) * px;

    ctx.save();
    // code-generated halo (procFx): warped-noise plasma + god-rays, slowly turning, additive
    const halo = haloTexture(color);
    const hr = r * (praise ? 3.6 : 2.9) * (0.92 + 0.12 * pulse);
    ctx.save();
    ctx.globalCompositeOperation = "lighter";
    ctx.globalAlpha = 0.65 + 0.3 * pulse;
    ctx.translate(cx, cy);
    ctx.rotate(tSec * (praise ? 0.5 : 0.25));
    ctx.drawImage(halo, -hr, -hr, hr * 2, hr * 2);
    ctx.restore();

    if (praise) {
      // rays for a Peak Experience window
      ctx.strokeStyle = hexA(color, 0.7);
      ctx.lineWidth = 1.5 * px;
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2 + tSec * 0.8;
        ctx.beginPath();
        ctx.moveTo(cx + Math.cos(a) * r * 1.25, cy + Math.sin(a) * r * 1.25);
        ctx.lineTo(cx + Math.cos(a) * r * (1.8 + 0.3 * pulse), cy + Math.sin(a) * r * (1.8 + 0.3 * pulse));
        ctx.stroke();
      }
    }

    // badge
    ctx.fillStyle = "rgba(14,12,24,0.82)";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    // time-left ring (drains clockwise)
    ctx.strokeStyle = color;
    ctx.lineWidth = (selected ? 3 : 2.2) * px;
    ctx.beginPath();
    ctx.arc(cx, cy, r, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * frac);
    ctx.stroke();
    // pointer tail toward the head
    ctx.fillStyle = "rgba(14,12,24,0.82)";
    ctx.beginPath();
    ctx.moveTo(cx - 4 * px, cy + r * 0.85);
    ctx.lineTo(cx + 4 * px, cy + r * 0.85);
    ctx.lineTo(cx, cy + r + 6 * px);
    ctx.closePath();
    ctx.fill();

    this.glyph(ctx, cx, cy + 0.5 * px, praise ? "☀" : p.rivalId ? "⚔" : NEED_GLYPH[p.need], (selected ? 15 : 12) * px, "#fff");
    ctx.restore();
  }

  private drawBurst(ctx: CanvasRenderingContext2D, b: LiveBurst, s: OverlaySoul, px: number, tSec: number) {
    const k = (tSec - b.t0) / BURST_LIFE; // 0..1
    const color = BURST_COLOR[b.kind];
    const ease = 1 - Math.pow(1 - k, 3);
    const cx = s.x;
    const cy = s.y - 40;
    ctx.save();
    ctx.globalAlpha = 1 - k;

    if (b.kind === "bless" || b.kind === "peak") {
      // a code-generated column of light (procFx) falling on them, plus a halo bloom at the feet
      const shaft = shaftTexture(color);
      const w = 54 * (1 - k * 0.4);
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(shaft, cx - w / 2, s.y - 300, w, 300);
      const bloom = haloTexture(color);
      const br = 40 + 50 * ease;
      ctx.drawImage(bloom, cx - br, s.y - br * 0.45, br * 2, br * 0.9);
      ctx.restore();
    }
    if (b.kind === "darknight") {
      const sm = smokeTexture(color);
      const sw = 80 + 70 * ease, sh = 110 + 60 * ease;
      ctx.drawImage(sm, cx - sw / 2, s.y - sh + 12, sw, sh);
    }
    // expanding ring at the feet
    ctx.strokeStyle = color;
    ctx.lineWidth = 3 * px;
    ctx.beginPath();
    ctx.ellipse(cx, s.y, (10 + 60 * ease) * px * 2, (4 + 22 * ease) * px * 2, 0, 0, Math.PI * 2);
    ctx.stroke();

    if (b.kind === "nudge") {
      ctx.fillStyle = color;
      this.glyph(ctx, cx, cy - 30 * ease, "➚", 20 * px, color);
    }
    if (b.kind === "omen") {
      const ring = ringTexture(color);
      const rr = 18 + 70 * ease;
      ctx.save();
      ctx.globalCompositeOperation = "lighter";
      ctx.drawImage(ring, cx - rr, cy - 40 - rr, rr * 2, rr * 2);
      ctx.drawImage(ring, cx - rr * 0.6, cy - 40 - rr * 0.6, rr * 1.2, rr * 1.2);
      ctx.restore();
    }

    // rising label
    const ly = s.y - HEAD_H - 24 * px - 40 * ease;
    ctx.font = `700 ${13 * px}px system-ui, -apple-system, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 3 * px;
    ctx.strokeStyle = "rgba(0,0,0,0.75)";
    ctx.strokeText(b.label, cx, ly);
    ctx.fillStyle = color;
    ctx.fillText(b.label, cx, ly);
    ctx.restore();
  }

  private glyph(ctx: CanvasRenderingContext2D, x: number, y: number, ch: string, size: number, color: string) {
    ctx.font = `${size}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = color;
    ctx.fillText(ch, x, y);
  }
}

function hexA(hex: string, a: number): string {
  const h = hex.replace("#", "");
  const r = parseInt(h.slice(0, 2), 16);
  const g = parseInt(h.slice(2, 4), 16);
  const b = parseInt(h.slice(4, 6), 16);
  return `rgba(${r},${g},${b},${Math.max(0, Math.min(1, a))})`;
}
