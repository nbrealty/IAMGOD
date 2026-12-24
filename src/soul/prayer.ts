// The God Loop — prayers, Faith and interventions, layered on the Soul Engine.
//
//   unmet need → PRAYER (with a timer) → the player ANSWERS (bless / omen / nudge / test)
//   or lets it lapse → BELIEF moves → belief generates FAITH → faith funds the next answer.
//
// Design rules (from the god-game research, see docs/GOD_LOOP.md):
//  • Indirect control. The player never drives a soul here. Every intervention is a push on
//    the soul's own numbers, and the Soul Engine decides what they do with it.
//  • Belief is the economy. Faith income is the sum of every soul's belief, so the city's trust
//    in you IS your power (the Populous / Black & White lineage: power ∝ worshippers).
//  • Every answer has a cost and a trade-off. Blessings are strong but breed dependence; omens are
//    cheap but only perceptive souls notice; nudges are slow but grow the soul; tests can make a
//    soul stronger or break them into a Dark Night.
//  • Some prayers conflict. Two souls praying for the same callback can't both get it.
//  • Neglect has a price. A lapsed prayer costs belief; a soul whose belief bottoms out goes
//    quiet (the opening the False Prophet will exploit in a later phase).
//
// Pure and headless like engine.ts: no DOM. The React panel and the renderer overlay READ this.

import { type Soul, type NeedKey, NEED_KEYS } from "./types.ts";
import { clamp } from "./derive.ts";
import type { SoulEngine } from "./engine.ts";

// ---- tuning ----------------------------------------------------------------

export const FAITH_START = 40;
export const FAITH_MAX = 200;
const MAX_ACTIVE_PRAYERS = 5; // the queue is a choice, not a flood
const PRAYER_LIFETIME = 120; // sim-minutes before an unanswered prayer lapses
const PRAISE_LIFETIME = 45; // peak windows are short — catch them or lose them
const PRAY_CHANCE = 0.0045; // per soul per sim-minute when a need is below threshold
const FAITH_RATE = 0.0003; // faith per belief-point per sim-minute (27 souls × ~35 belief ≈ 17 faith per sim-hour)
const NUDGE_MINUTES = 90;
const TEST_MINUTES = 100;
const DARK_NIGHT_MINUTES = 180;
const PEAK_COOLDOWN = 360; // a soul can't have peak windows back to back

export type InterventionId = "bless" | "omen" | "nudge" | "test";

export interface InterventionDef {
  id: InterventionId;
  label: string;
  icon: string;
  cost: number;
  blurb: string; // the trade-off, in one line, shown on the button
}

export const INTERVENTIONS: InterventionDef[] = [
  { id: "bless", label: "Bless", icon: "✦", cost: 15, blurb: "Fix it now. Strong, but they learn to wait for you." },
  { id: "omen", label: "Omen", icon: "◎", cost: 4, blurb: "A sign. Cheap, but only an open Third Eye sees it." },
  { id: "nudge", label: "Nudge", icon: "➚", cost: 8, blurb: "Steer them to fix it themselves. Slow, but they grow." },
  { id: "test", label: "Test", icon: "⚖", cost: 10, blurb: "Make it harder. Resilient souls rise; fragile ones fall." },
];
const DEF = new Map(INTERVENTIONS.map((d) => [d.id, d]));

export type PrayerKind = "plea" | "praise";

export interface Prayer {
  id: string;
  soulId: string;
  kind: PrayerKind;
  need: NeedKey;
  text: string;
  createdAt: number; // absolute sim-minutes
  expiresAt: number;
  // Contested prayers: two souls asking for the same thing. Blessing one hurts the other.
  rivalId?: string;
  prize?: string;
}

export type FeedTone = "good" | "bad" | "neutral" | "holy";
export interface FeedItem {
  id: number;
  at: number;
  soulId: string;
  tone: FeedTone;
  text: string;
}

// A world-space flourish the renderer draws at a soul when an intervention lands or a prayer lapses.
export interface Burst {
  soulId: string;
  kind: InterventionId | "lapse" | "peak" | "darknight";
  label: string;
  bornReal: number; // performance.now()-style ms, stamped by whoever reads it
}

export interface InterventionResult {
  ok: boolean;
  reason?: string;
  headline: string;
  details: string[];
  tone: FeedTone;
}

interface TimedNudge { activity: string; prevAffinity: number | undefined; until: number }
interface TimedTest { need: NeedKey; until: number }
interface TimedDarkNight { until: number; prevDecay: Soul["decay"] }

// ---- prayer text -----------------------------------------------------------

const PLEA_TEXT: Record<NeedKey, string[]> = {
  survival: [
    "Just let me make rent this month.",
    "I haven't eaten since yesterday. Please.",
    "I need one good night of sleep.",
    "Let the next shift pay enough to get through the week.",
  ],
  safety: [
    "Keep me safe walking home tonight.",
    "Please don't let them cut my hours.",
    "I need something in my life to stop shifting.",
    "Let the landlord give me one more month.",
  ],
  belonging: [
    "Send me one person who actually gets me.",
    "I don't want to eat alone again tonight.",
    "Let my family call me back.",
    "I'm surrounded by people and nobody sees me.",
  ],
  esteem: [
    "Let somebody notice the work for once.",
    "Give me one win. Just one.",
    "I need to stop feeling like a joke.",
    "Let them take me seriously this time.",
  ],
  actualization: [
    "What am I even here for?",
    "Show me the thing I'm supposed to be doing.",
    "I used to have a dream. Help me find it again.",
    "Tell me this all adds up to something.",
  ],
};

const PRAISE_TEXT = [
  "Today was good. Thank you, whoever's listening.",
  "I feel like I'm exactly where I'm meant to be.",
  "Everything lined up today. I see it.",
  "I feel held. I don't know by what.",
];

// Contested prizes: only one soul can have it. Needs without an entry never conflict.
const PRIZES: Partial<Record<NeedKey, string[]>> = {
  esteem: [
    "the callback at the Chinese Theatre casting",
    "the one open slot on tonight's showcase",
    "the brand deal everyone on the block pitched for",
    "the corner spot in front of the Walk of Fame crowd",
  ],
  survival: [
    "the extra shift that just opened up",
    "the one cheap room for rent on Cherokee",
    "the last booth at Saturday's pop-up",
  ],
};

const NEED_WORD: Record<NeedKey, string> = {
  survival: "Survival",
  safety: "Safety",
  belonging: "Belonging",
  esteem: "Esteem",
  actualization: "Purpose",
};
export function needWord(k: NeedKey): string {
  return NEED_WORD[k];
}

// The activity a nudge steers toward, per need (picked by the soul's own affinity where two fit).
const NUDGE_TARGETS: Record<NeedKey, string[]> = {
  survival: ["rest", "work"],
  safety: ["work", "rest"],
  belonging: ["socialize"],
  esteem: ["perform", "hustle", "work"],
  actualization: ["gaze", "socialize"],
};

// ---- deterministic randomness (seeded, so a run is reproducible in the harness) ----

function mulberry32(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- the loop --------------------------------------------------------------

export class GodLoop {
  faith = FAITH_START;
  prayers: Prayer[] = [];
  feed: FeedItem[] = [];
  bursts: Burst[] = [];
  belief = new Map<string, number>();
  silent = new Set<string>(); // souls who have stopped praying (belief bottomed out)
  stats = { answered: 0, lapsed: 0, faithEarned: 0 };
  // The loop only runs while the player is in God Mode (Sandbox / Observe). In Story Mode the
  // player is inside one soul, so prayers don't pile up and lapse behind their back.
  active = true;

  private blessCount = new Map<string, number>();
  private nudges = new Map<string, TimedNudge>();
  private tests = new Map<string, TimedTest>();
  private darkNights = new Map<string, TimedDarkNight>();
  private peakCooldown = new Map<string, number>();
  private nextId = 1;
  private feedId = 1;
  private rand: () => number;
  private now = 0;
  private engine: SoulEngine;

  constructor(engine: SoulEngine, seed = 1994) {
    this.engine = engine;
    this.rand = mulberry32(seed);
    for (const s of engine.souls) this.belief.set(s.id, startingBelief(s));
    this.now = engine.day * 1440 + engine.clockMinutes;
    engine.onTick = (dt, abs) => this.tick(dt, abs);
  }

  // ---- queries the UI reads ----

  soul(id: string): Soul | undefined {
    return this.engine.get(id);
  }
  beliefOf(id: string): number {
    return this.belief.get(id) ?? 0;
  }
  avgBelief(): number {
    let sum = 0;
    for (const v of this.belief.values()) sum += v;
    return this.belief.size ? sum / this.belief.size : 0;
  }
  faithPerHour(): number {
    let sum = 0;
    for (const [id, b] of this.belief) if (!this.darkNights.has(id)) sum += b;
    return sum * FAITH_RATE * 60;
  }
  minutesLeft(p: Prayer): number {
    return Math.max(0, p.expiresAt - this.now);
  }
  urgency(p: Prayer): number {
    const s = this.soul(p.soulId);
    return s ? 100 - s.needs[p.need] : 0;
  }
  // Active prayers, most pressing first (praise windows float to the top — they close fastest).
  queue(): Prayer[] {
    return [...this.prayers].sort((a, b) => {
      if (a.kind !== b.kind) return a.kind === "praise" ? -1 : 1;
      return this.minutesLeft(a) - this.minutesLeft(b);
    });
  }
  statusOf(id: string): string | null {
    if (this.darkNights.has(id)) return "Dark Night of the Soul";
    if (this.tests.has(id)) return "Being tested";
    if (this.nudges.has(id)) return "Nudged";
    if (this.silent.has(id)) return "Stopped praying";
    return null;
  }
  isInDarkNight(id: string): boolean {
    return this.darkNights.has(id);
  }
  takeBursts(): Burst[] {
    const b = this.bursts;
    this.bursts = [];
    return b;
  }

  // ---- the tick ----

  tick(dtMin: number, abs: number) {
    if (!this.active) {
      // Keep every timer frozen relative to the clock while paused, so nothing lapses on return.
      const dt = abs - this.now;
      for (const p of this.prayers) p.expiresAt += dt;
      for (const n of this.nudges.values()) n.until += dt;
      for (const t of this.tests.values()) t.until += dt;
      for (const d of this.darkNights.values()) d.until += dt;
      this.now = abs;
      return;
    }
    this.now = abs;

    // 1. worship → faith
    const income = this.faithPerHour() / 60 * dtMin;
    const before = this.faith;
    this.faith = Math.min(FAITH_MAX, this.faith + income);
    this.stats.faithEarned += this.faith - before;

    // 2. timed effects resolve
    for (const [id, n] of this.nudges) if (abs >= n.until) this.endNudge(id, n);
    for (const [id, t] of this.tests) if (abs >= t.until) this.resolveTest(id, t);
    for (const [id, d] of this.darkNights) if (abs >= d.until) this.endDarkNight(id, d);

    // 3. lapsed prayers cost belief
    for (const p of [...this.prayers]) if (abs >= p.expiresAt) this.lapse(p);

    // 4. peak experiences open praise windows
    for (const s of this.engine.souls) this.maybePeak(s, abs);

    // 5. new pleas from unmet needs
    if (this.prayers.length < MAX_ACTIVE_PRAYERS) {
      for (const s of this.engine.souls) {
        if (this.prayers.length >= MAX_ACTIVE_PRAYERS) break;
        this.maybePray(s, abs, dtMin);
      }
    }
  }

  private maybePray(s: Soul, abs: number, dtMin: number) {
    if (this.silent.has(s.id) || this.darkNights.has(s.id) || this.tests.has(s.id)) return;
    if (this.prayers.some((p) => p.soulId === s.id)) return;
    const want = prayerNeed(s);
    if (!want) return;
    const { need, threshold } = want;
    // Deeper need and stronger belief both make prayer more likely.
    const pressure = Math.max(0, (threshold - s.needs[need]) / threshold); // 0..1
    const faithful = 0.5 + this.beliefOf(s.id) / 100;
    if (this.rand() > PRAY_CHANCE * dtMin * (1 + pressure * 3) * faithful) return;

    const pool = PLEA_TEXT[need];
    const p: Prayer = {
      id: `p${this.nextId++}`,
      soulId: s.id,
      kind: "plea",
      need,
      text: pool[Math.floor(this.rand() * pool.length)],
      createdAt: abs,
      expiresAt: abs + PRAYER_LIFETIME,
    };
    this.prayers.push(p);

    // Conflict: a plea for work or recognition may collide with a rival praying for the same thing.
    const prizes = PRIZES[need];
    if (prizes && this.prayers.length < MAX_ACTIVE_PRAYERS && this.rand() < 0.45) {
      const rivalWant = (o: Soul) => prayerNeed(o)?.need === need;
      const rival = this.engine.souls.find(
        (o) =>
          o.id !== s.id &&
          rivalWant(o) &&
          !this.silent.has(o.id) &&
          !this.darkNights.has(o.id) &&
          !this.tests.has(o.id) &&
          !this.prayers.some((q) => q.soulId === o.id),
      );
      if (rival) {
        const prize = prizes[Math.floor(this.rand() * prizes.length)];
        const text = `Let it be me who gets ${prize}.`;
        const q: Prayer = {
          id: `p${this.nextId++}`,
          soulId: rival.id,
          kind: "plea",
          need,
          text,
          createdAt: abs,
          expiresAt: abs + PRAYER_LIFETIME,
          rivalId: p.id,
          prize,
        };
        p.text = text;
        p.rivalId = q.id;
        p.prize = prize;
        this.prayers.push(q);
      }
    }
  }

  private maybePeak(s: Soul, abs: number) {
    if (this.darkNights.has(s.id) || this.tests.has(s.id)) return;
    if ((this.peakCooldown.get(s.id) ?? -Infinity) > abs) return;
    if (this.prayers.some((p) => p.soulId === s.id)) return;
    const vals = NEED_KEYS.map((k) => s.needs[k]);
    const avg = vals.reduce((a, b) => a + b, 0) / vals.length;
    if (avg < 68 || Math.min(...vals) < 55) return;
    if (this.prayers.length >= MAX_ACTIVE_PRAYERS + 1) return; // praise may exceed the plea cap by one
    this.peakCooldown.set(s.id, abs + PEAK_COOLDOWN);
    this.prayers.push({
      id: `p${this.nextId++}`,
      soulId: s.id,
      kind: "praise",
      need: "actualization",
      text: PRAISE_TEXT[Math.floor(this.rand() * PRAISE_TEXT.length)],
      createdAt: abs,
      expiresAt: abs + PRAISE_LIFETIME,
    });
    this.burst(s.id, "peak", "Peak");
    this.log(s.id, "holy", `${firstName(s)} is having a peak experience. The window is open.`);
  }

  private lapse(p: Prayer) {
    this.removePrayer(p.id);
    const s = this.soul(p.soulId);
    if (!s) return;
    this.stats.lapsed++;
    if (p.kind === "praise") {
      this.log(s.id, "neutral", `${firstName(s)}'s peak passed without a sign from you.`);
      return;
    }
    const urgent = s.needs[p.need] < 25;
    const loss = (urgent ? 8 : 4) * (1.2 - s.resilience / 200);
    const b = this.addBelief(s.id, -loss);
    this.burst(s.id, "lapse", "Unanswered");
    if (b < 12) {
      this.silent.add(s.id);
      this.log(s.id, "bad", `${firstName(s)} has stopped praying. Something else may start talking to them.`);
    } else {
      this.log(s.id, "bad", `${firstName(s)}'s prayer went unanswered. Belief −${Math.round(loss)}.`);
    }
  }

  // ---- interventions ----

  canAfford(kind: InterventionId): boolean {
    return this.faith >= (DEF.get(kind)?.cost ?? Infinity);
  }

  // Answer a prayer. Spends faith, changes the soul through its own numbers, returns what happened.
  intervene(prayerId: string, kind: InterventionId): InterventionResult {
    const p = this.prayers.find((q) => q.id === prayerId);
    const def = DEF.get(kind)!;
    if (!p) return { ok: false, reason: "That prayer has already passed.", headline: "", details: [], tone: "neutral" };
    const s = this.soul(p.soulId);
    if (!s) return { ok: false, reason: "That soul is gone.", headline: "", details: [], tone: "neutral" };
    if (this.faith < def.cost) {
      return { ok: false, reason: `You need ${def.cost} Faith. You have ${Math.floor(this.faith)}.`, headline: "", details: [], tone: "neutral" };
    }
    this.faith -= def.cost;
    this.removePrayer(p.id);
    this.stats.answered++;

    const praise = p.kind === "praise";
    let res: InterventionResult;
    switch (kind) {
      case "bless": res = this.bless(s, p); break;
      case "omen": res = this.omen(s, p); break;
      case "nudge": res = this.nudge(s, p); break;
      case "test": res = this.test(s, p); break;
    }

    // Peak Experience window: any answer during a peak deepens the soul spiritually.
    if (praise && res.ok && res.tone !== "bad") {
      const tier = addAxe(s, 22);
      s.chakras.Crown = clamp(s.chakras.Crown + 6);
      this.addBelief(s.id, 6);
      res.details.push(`Peak window caught: Axé +22, Crown opens${tier ? `, and they cross into initiation ${s.initiationLevel}` : ""}.`);
      res.tone = "holy";
    }

    // Contested prayer: a blessing for one is a loss for the other.
    if (kind === "bless" && p.rivalId) {
      const rivalPrayer = this.prayers.find((q) => q.id === p.rivalId);
      const rival = rivalPrayer ? this.soul(rivalPrayer.soulId) : undefined;
      if (rivalPrayer && rival) {
        this.removePrayer(rivalPrayer.id);
        rival.needs.esteem = clamp(rival.needs.esteem - 14);
        this.addBelief(rival.id, -9);
        this.burst(rival.id, "lapse", "Passed over");
        res.details.push(`${firstName(rival)} lost ${p.prize}. Esteem −14, belief −9.`);
        this.log(rival.id, "bad", `${firstName(rival)} lost ${p.prize} to ${firstName(s)}. They know who chose.`);
      }
    }

    this.burst(s.id, kind, def.label);
    this.log(s.id, res.tone, res.headline);
    return res;
  }

  // Let a prayer go on purpose (same cost as letting it lapse, but it frees the slot now).
  dismiss(prayerId: string) {
    const p = this.prayers.find((q) => q.id === prayerId);
    if (p) this.lapse(p);
  }

  private bless(s: Soul, p: Prayer): InterventionResult {
    const n = (this.blessCount.get(s.id) ?? 0) + 1;
    this.blessCount.set(s.id, n);
    const gain = p.kind === "praise" ? 10 : 32;
    const before = s.needs[p.need];
    // A blessing can push PAST the soul's natural ceiling — that's what makes it divine. It decays
    // back toward the ceiling over time on its own.
    s.needs[p.need] = clamp(before + gain);
    const beliefGain = Math.max(3, 14 - (n - 1) * 3);
    this.addBelief(s.id, beliefGain);
    const details = [`${needWord(p.need)} +${Math.round(s.needs[p.need] - before)} (past their natural ceiling).`, `Belief +${beliefGain}.`];
    // Dependence: every blessing after the second teaches them to wait instead of act.
    if (n >= 3) {
      s.resilience = clamp(s.resilience - 2);
      details.push("They lean on you more. Resilience −2.");
    }
    return { ok: true, headline: `You blessed ${firstName(s)}.`, details, tone: "good" };
  }

  private omen(s: Soul, p: Prayer): InterventionResult {
    const eye = s.chakras["Third Eye"];
    const chance = clamp((eye + this.beliefOf(s.id)) / 200, 0.15, 0.9);
    const noticed = this.rand() < chance;
    if (!noticed) {
      this.addBelief(s.id, -1);
      return {
        ok: true,
        headline: `${firstName(s)} missed your sign.`,
        details: [`Their Third Eye is ${Math.round(eye)}% open. They had a ${Math.round(chance * 100)}% chance to see it.`],
        tone: "neutral",
      };
    }
    s.needs[p.need] = clamp(s.needs[p.need] + 9);
    s.needs.actualization = clamp(s.needs.actualization + 10);
    s.chakras["Third Eye"] = clamp(eye + 5);
    this.addBelief(s.id, 7);
    return {
      ok: true,
      headline: `${firstName(s)} saw your sign.`,
      details: [`${needWord(p.need)} +9, Purpose +10, Third Eye opens.`, "Belief +7."],
      tone: "good",
    };
  }

  private nudge(s: Soul, p: Prayer): InterventionResult {
    const options = NUDGE_TARGETS[p.need];
    const activity = options.reduce((best, a) => ((s.affinities[a] ?? 1) > (s.affinities[best] ?? 1) ? a : best), options[0]);
    const old = this.nudges.get(s.id);
    if (old) this.endNudge(s.id, old, true);
    this.nudges.set(s.id, { activity, prevAffinity: s.affinities[activity], until: this.now + NUDGE_MINUTES });
    s.affinities[activity] = (s.affinities[activity] ?? 1) * 3;
    s.resilience = clamp(s.resilience + 2);
    this.addBelief(s.id, 2);
    return {
      ok: true,
      headline: `You nudged ${firstName(s)} toward ${activityWord(activity)}.`,
      details: [`For the next ${NUDGE_MINUTES} minutes they'll want to fix it themselves.`, "Resilience +2. Belief +2 (they think it was their idea)."],
      tone: "good",
    };
  }

  private test(s: Soul, p: Prayer): InterventionResult {
    s.needs[p.need] = clamp(s.needs[p.need] - 15);
    this.tests.set(s.id, { need: p.need, until: this.now + TEST_MINUTES });
    return {
      ok: true,
      headline: `You put ${firstName(s)} to the test.`,
      details: [`${needWord(p.need)} −15. In ${TEST_MINUTES} minutes their resilience and belief decide how they come out.`],
      tone: "neutral",
    };
  }

  private endNudge(id: string, n: TimedNudge, silent = false) {
    this.nudges.delete(id);
    const s = this.soul(id);
    if (!s) return;
    if (n.prevAffinity === undefined) delete s.affinities[n.activity];
    else s.affinities[n.activity] = n.prevAffinity;
    if (!silent) this.log(id, "neutral", `The nudge on ${firstName(s)} has faded.`);
  }

  private resolveTest(id: string, t: TimedTest) {
    this.tests.delete(id);
    const s = this.soul(id);
    if (!s) return;
    const strength = s.resilience * 0.6 + this.beliefOf(id) * 0.4 + s.needs[t.need] * 0.3 - s.aceScore * 3;
    if (strength >= 45) {
      s.resilience = clamp(s.resilience + 6);
      if (s.ceilings) s.ceilings[t.need] = clamp(s.ceilings[t.need] + 8);
      const tier = addAxe(s, 30);
      this.addBelief(id, 8);
      this.burst(id, "bless", "Passed");
      this.log(id, "holy", `${firstName(s)} came through the test stronger. Resilience +6, ${needWord(t.need)} ceiling +8, Axé +30${tier ? `, initiation ${s.initiationLevel}` : ""}.`);
    } else {
      this.startDarkNight(s);
    }
  }

  private startDarkNight(s: Soul) {
    const prevDecay = s.decay ? { ...s.decay } : undefined;
    const base = { survival: 0.14, safety: 0.08, belonging: 0.1, esteem: 0.09, actualization: 0.05 };
    const harsher: Soul["decay"] = {};
    for (const k of NEED_KEYS) harsher[k] = (s.decay?.[k] ?? base[k]) * 1.7;
    s.decay = harsher;
    this.darkNights.set(s.id, { until: this.now + DARK_NIGHT_MINUTES, prevDecay });
    this.removePrayersOf(s.id);
    this.addBelief(s.id, -10);
    this.burst(s.id, "darknight", "Dark Night");
    this.log(s.id, "bad", `${firstName(s)} broke under the test and entered a Dark Night of the Soul. They won't pray for a while.`);
  }

  private endDarkNight(id: string, d: TimedDarkNight) {
    this.darkNights.delete(id);
    const s = this.soul(id);
    if (!s) return;
    s.decay = d.prevDecay;
    s.resilience = clamp(s.resilience + 8);
    s.chakras.Crown = clamp(s.chakras.Crown + 10);
    const tier = addAxe(s, 35);
    this.silent.delete(id);
    this.burst(id, "peak", "Dawn");
    this.log(id, "holy", `${firstName(s)} came out of the Dark Night changed. Resilience +8, Crown opens, Axé +35${tier ? `, initiation ${s.initiationLevel}` : ""}.`);
  }

  // ---- helpers ----

  private addBelief(id: string, delta: number): number {
    const v = clamp(this.beliefOf(id) + delta);
    this.belief.set(id, v);
    if (v >= 20 && this.silent.has(id)) {
      this.silent.delete(id);
      const s = this.soul(id);
      if (s) this.log(id, "good", `${firstName(s)} has started praying again.`);
    }
    return v;
  }
  private removePrayer(id: string) {
    this.prayers = this.prayers.filter((p) => p.id !== id);
  }
  private removePrayersOf(soulId: string) {
    this.prayers = this.prayers.filter((p) => p.soulId !== soulId);
  }
  private burst(soulId: string, kind: Burst["kind"], label: string) {
    this.bursts.push({ soulId, kind, label, bornReal: 0 });
  }
  private log(soulId: string, tone: FeedTone, text: string) {
    this.feed.unshift({ id: this.feedId++, at: this.now, soulId, tone, text });
    if (this.feed.length > 40) this.feed.length = 40;
  }
}

// ---- pure helpers ------------------------------------------------------------

// What a soul prays about: the LOWEST unmet level of the hierarchy, in Maslow order (the doctrine's
// rule, same thresholds as derive.ts maslowLevel). You don't pray for meaning while you're starving.
// Purpose uses a lower bar so only souls who've truly lost the thread pray about it.
const PRAYER_LADDER: { need: NeedKey; threshold: number }[] = [
  { need: "survival", threshold: 40 },
  { need: "safety", threshold: 40 },
  { need: "belonging", threshold: 45 },
  { need: "esteem", threshold: 52 },
  { need: "actualization", threshold: 30 },
];
export function prayerNeed(s: Soul): { need: NeedKey; threshold: number } | null {
  for (const r of PRAYER_LADDER) if (s.needs[r.need] < r.threshold) return r;
  return null;
}

export function lowestNeed(s: Soul): NeedKey {
  let k: NeedKey = NEED_KEYS[0];
  for (const n of NEED_KEYS) if (s.needs[n] < s.needs[k]) k = n;
  return k;
}

// Starting belief: initiated, morally-developed souls start closer to you; everyone has some.
function startingBelief(s: Soul): number {
  let h = 0;
  for (const c of s.id) h = (h * 31 + c.charCodeAt(0)) >>> 0;
  return clamp(18 + s.initiationLevel * 7 + s.kohlberg * 2 + (h % 15), 10, 75);
}

// Same Axé → initiation rule as the búzios reading (buzios.ts applyReading). Returns true on tier-up.
function addAxe(s: Soul, gain: number): boolean {
  let axe = (s.axe ?? 0) + gain;
  let tiered = false;
  while (axe >= 100 && s.initiationLevel < 7) {
    axe -= 100;
    s.initiationLevel += 1;
    tiered = true;
  }
  if (s.initiationLevel >= 7) axe = Math.min(axe, 100);
  s.axe = axe;
  return tiered;
}

export function firstName(s: Soul): string {
  const m = s.name.match(/["“”]([^"“”]+)["“”]/);
  if (m) return m[1].split("/")[0].trim();
  return s.name.split(/\s+/)[0];
}

function activityWord(id: string): string {
  return (
    {
      rest: "resting",
      work: "working",
      perform: "performing",
      socialize: "reaching out to someone",
      hustle: "working an angle",
      gaze: "slowing down and looking around",
    } as Record<string, string>
  )[id] ?? id;
}
