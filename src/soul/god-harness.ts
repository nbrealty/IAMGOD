// Headless check of the god loop (prayer.ts) on top of the Soul Engine.
//   node --experimental-strip-types src/soul/god-harness.ts
// Plays a simple policy for a sim-day: answer the oldest prayer with the cheapest affordable
// intervention that suits it, and prints the economy so balance changes are measurable.

import { SoulEngine } from "./engine.ts";
import { ROSTER } from "./roster.ts";
import { GodLoop, INTERVENTIONS, type InterventionId } from "./prayer.ts";

const engine = new SoulEngine(ROSTER);
const god = new GodLoop(engine);
engine.speed = 1;

const policy = process.argv[2] ?? "mixed"; // mixed | ignore | bless
const counts: Record<string, number> = {};
let maxQueue = 0; let praise = 0; let rivals = 0;
let prayersSeen = new Set<string>();

for (let m = 0; m < 24 * 60; m++) {
  engine.advance(1);
  for (const p of god.prayers) { if (!prayersSeen.has(p.id) && p.kind === "praise") praise++; if (!prayersSeen.has(p.id) && p.rivalId) rivals++; prayersSeen.add(p.id); }
  maxQueue = Math.max(maxQueue, god.prayers.length);
  if (policy === "ignore") continue;
  const q = god.queue();
  if (!q.length || m % 20 !== 0) continue; // the player checks in every 20 sim-minutes
  const p = q[0];
  let kind: InterventionId;
  if (policy === "bless") kind = "bless";
  else if (p.kind === "praise") kind = "omen";
  else if (god.urgency(p) > 70) kind = "bless";
  else if (god.urgency(p) > 55) kind = "nudge";
  else kind = Math.random() < 0.5 ? "omen" : "test";
  if (!god.canAfford(kind)) kind = "omen";
  if (!god.canAfford(kind)) continue;
  const r = god.intervene(p.id, kind);
  if (r.ok) counts[kind] = (counts[kind] ?? 0) + 1;
}

console.log(`policy=${policy}  ${engine.clockString()}`);
console.log(`prayers seen ${prayersSeen.size}, max queue ${maxQueue}, answered ${god.stats.answered}, lapsed ${god.stats.lapsed}`);
console.log(`faith ${god.faith.toFixed(1)}  earned ${god.stats.faithEarned.toFixed(1)}  income/h ${god.faithPerHour().toFixed(1)}  avg belief ${god.avgBelief().toFixed(1)}`);
console.log("interventions", counts, "costs", Object.fromEntries(INTERVENTIONS.map((d) => [d.id, d.cost])));
console.log("praise", praise, "rival prayers", rivals);
console.log("silent", [...god.silent]);
console.log("--- feed (latest 14) ---");
for (const f of god.feed.slice(0, 14)) console.log(`[${f.tone}] ${f.text}`);
