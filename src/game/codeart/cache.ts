// Resolution-tiered cache for code-made sprites (facades, cars).
//
// The game asks for a sprite at the pixel height it will actually occupy on screen
// (world height × camera zoom × devicePixelRatio). We bake at the next power-of-two tier, so a
// building is always drawn at (or just above) the screen's real density: crisp when you zoom in,
// cheap when you zoom out. Nothing is baked bigger than MAX_TIER, and total baked pixels are
// capped (least-recently-used tiers are dropped first), so memory stays phone-safe.
//
// Bakes run from a queue with a per-frame time budget, so a camera pan never hitches; until the
// right tier is ready, the nearest tier we already have is drawn instead.

import type { AnyCanvas } from "./core";

export const MIN_TIER = 128;
export const MAX_TIER = 2048;
const MAX_PIXELS = 18_000_000; // ~72 MB of RGBA across all baked tiers
const FRAME_BUDGET_MS = 7;

interface Entry {
  canvas: AnyCanvas;
  tier: number;
  px: number;
  used: number;
}

export function tierFor(px: number): number {
  let t = MIN_TIER;
  while (t < px && t < MAX_TIER) t *= 2;
  return t;
}

export class TieredCache {
  private entries = new Map<string, Map<number, Entry>>();
  private pending = new Map<string, { key: string; tier: number; bake: (px: number) => AnyCanvas; prio: number }>();
  private totalPx = 0;
  private frame = 0;
  stats = { baked: 0, evicted: 0 };

  // The best canvas available for `key` at `wantPx` tall. Queues a bake of the exact tier if missing.
  get(key: string, wantPx: number, bake: (px: number) => AnyCanvas, prio = 0): AnyCanvas | null {
    const tier = tierFor(wantPx);
    const tiers = this.entries.get(key);
    const exact = tiers?.get(tier);
    if (exact) {
      exact.used = this.frame;
      return exact.canvas;
    }
    const pk = `${key}@${tier}`;
    const p = this.pending.get(pk);
    if (p) p.prio = Math.max(p.prio, prio);
    else this.pending.set(pk, { key, tier, bake, prio });
    // nothing held yet: also queue a tiny tier at top priority, so the lot appears within a frame
    // or two and then sharpens when the full tier lands
    if ((!tiers || tiers.size === 0) && tier > MIN_TIER) {
      const qk = `${key}@${MIN_TIER}`;
      if (!this.pending.has(qk)) this.pending.set(qk, { key, tier: MIN_TIER, bake, prio: prio + 10 });
    }
    // fall back to the nearest tier we hold: the smallest one at least as big, else the biggest
    if (!tiers || tiers.size === 0) return null;
    let above: Entry | null = null, below: Entry | null = null;
    for (const e of tiers.values()) {
      if (e.tier >= tier) { if (!above || e.tier < above.tier) above = e; }
      else if (!below || e.tier > below.tier) below = e;
    }
    const best = above ?? below;
    if (best) best.used = this.frame;
    return best ? best.canvas : null;
  }

  // Run queued bakes for up to the frame budget. Call once per frame. Lowest tiers first, so
  // something appears quickly, then sharpens.
  pump(now: () => number = () => performance.now()) {
    this.frame++;
    if (this.pending.size === 0) return;
    const t0 = now();
    const jobs = [...this.pending.values()].sort((a, b) => b.prio - a.prio || a.tier - b.tier);
    for (const j of jobs) {
      const pk = `${j.key}@${j.tier}`;
      this.pending.delete(pk);
      const canvas = j.bake(j.tier);
      let tiers = this.entries.get(j.key);
      if (!tiers) this.entries.set(j.key, (tiers = new Map()));
      const px = canvas.width * canvas.height;
      tiers.set(j.tier, { canvas, tier: j.tier, px, used: this.frame });
      this.totalPx += px;
      this.stats.baked++;
      this.evict();
      if (now() - t0 > FRAME_BUDGET_MS) break;
    }
    // requests not re-made this frame are stale (off screen); drop them so the queue stays small
    if (this.pending.size > 64) this.pending.clear();
  }

  private evict() {
    if (this.totalPx <= MAX_PIXELS) return;
    const all: { key: string; e: Entry }[] = [];
    for (const [key, tiers] of this.entries) for (const e of tiers.values()) all.push({ key, e });
    all.sort((a, b) => a.e.used - b.e.used || b.e.px - a.e.px);
    for (const { key, e } of all) {
      if (this.totalPx <= MAX_PIXELS * 0.85) break;
      if (e.used >= this.frame - 1) continue; // never drop what's on screen right now
      this.entries.get(key)!.delete(e.tier);
      this.totalPx -= e.px;
      this.stats.evicted++;
      // release the backing store promptly on mobile browsers
      e.canvas.width = 0;
      e.canvas.height = 0;
    }
  }

  get bakedPixels() {
    return this.totalPx;
  }
}
