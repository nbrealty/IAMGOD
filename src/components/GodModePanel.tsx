import { useEffect, useReducer, useState } from "react";
import {
  INTERVENTIONS,
  firstName,
  needWord,
  type GodLoop,
  type InterventionId,
  type InterventionResult,
  type Prayer,
} from "../soul/prayer";
import { NEED_COLOR, NEED_GLYPH } from "../game/godOverlay";

interface Props {
  god: GodLoop;
  selectedId: string | null;
  onSelect: (prayer: Prayer | null) => void;
  onOpenSoul: (soulId: string) => void;
}

const INTRO_KEY = "iamgod.godIntroSeen";

// God Mode's control surface, built for a phone held upright: a bottom sheet with the Prayer Queue
// (tap a prayer → the camera glides to that soul → pick an answer), a toast that says what your
// answer did, and a Chronicle of what happened while you weren't looking.
export function GodModePanel({ god, selectedId, onSelect, onOpenSoul }: Props) {
  const [, force] = useReducer((x) => x + 1, 0);
  useEffect(() => {
    const id = setInterval(force, 300);
    return () => clearInterval(id);
  }, []);

  const [open, setOpen] = useState(true);
  const [tab, setTab] = useState<"queue" | "chronicle">("queue");
  const [toast, setToast] = useState<InterventionResult | null>(null);
  const [intro, setIntro] = useState(() => {
    try {
      return localStorage.getItem(INTRO_KEY) !== "1";
    } catch {
      return true;
    }
  });

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 4200);
    return () => clearTimeout(id);
  }, [toast]);

  const queue = god.queue();
  const selected = queue.find((p) => p.id === selectedId) ?? null;
  // If the selected prayer lapsed or was answered, drop the selection.
  useEffect(() => {
    if (selectedId && !selected) onSelect(null);
  }, [selectedId, selected, onSelect]);

  const answer = (p: Prayer, kind: InterventionId) => {
    const r = god.intervene(p.id, kind);
    if (!r.ok) {
      setToast({ ok: false, headline: r.reason ?? "Not now.", details: [], tone: "neutral" });
      return;
    }
    setToast(r);
    onSelect(null);
  };

  const closeIntro = () => {
    setIntro(false);
    try {
      localStorage.setItem(INTRO_KEY, "1");
    } catch {
      /* private mode */
    }
  };

  return (
    <>
      {toast && (
        <div className={`god-toast tone-${toast.tone}`} onPointerUp={() => setToast(null)}>
          <div className="god-toast-head">{toast.headline}</div>
          {toast.details.map((d, i) => (
            <div key={i} className="god-toast-line">{d}</div>
          ))}
        </div>
      )}

      <div className={`god-sheet ${open ? "open" : "closed"}`}>
        <div className="god-sheet-bar" onPointerUp={() => setOpen((o) => !o)}>
          <span className="god-faith">
            <span className="god-faith-orb" /> {Math.floor(god.faith)} Faith
            <span className="god-dim"> · +{Math.round(god.faithPerHour())}/hr</span>
          </span>
          <span className="god-count">
            {queue.length ? `🙏 ${queue.length} praying` : "Quiet"}
            <span className="god-caret">{open ? "▾" : "▴"}</span>
          </span>
        </div>

        {open && (
          <>
            <div className="god-tabs">
              <button className={tab === "queue" ? "active" : ""} onPointerUp={() => setTab("queue")}>
                Prayers
              </button>
              <button className={tab === "chronicle" ? "active" : ""} onPointerUp={() => setTab("chronicle")}>
                Chronicle
              </button>
            </div>

            {tab === "queue" && (
              <div className="god-list">
                {queue.length === 0 && (
                  <div className="god-empty">No one is praying right now. Speed up time, or watch the street.</div>
                )}
                {queue.map((p) => (
                  <PrayerCard
                    key={p.id}
                    god={god}
                    p={p}
                    selected={p.id === selectedId}
                    onTap={() => onSelect(p.id === selectedId ? null : p)}
                    onAnswer={(k) => answer(p, k)}
                    onLetGo={() => {
                      god.dismiss(p.id);
                      onSelect(null);
                    }}
                    onOpenSoul={() => onOpenSoul(p.soulId)}
                  />
                ))}
              </div>
            )}

            {tab === "chronicle" && (
              <div className="god-list">
                {god.feed.length === 0 && <div className="god-empty">Nothing has happened yet.</div>}
                {god.feed.map((f) => (
                  <div key={f.id} className={`god-feed tone-${f.tone}`}>
                    {f.text}
                  </div>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {intro && (
        <div className="panel-overlay" onClick={(e) => e.target === e.currentTarget && closeIntro()}>
          <div className="panel-card god-intro">
            <h2>You are being prayed to.</h2>
            <p>
              Everyone on this boulevard is living their own life. When a need goes unmet, some of them pray. A glowing
              badge floats over their head, and the ring around it drains as their patience runs out.
            </p>
            <ul>
              <li><b>✦ Bless</b> fixes it now, but souls you bless too often stop helping themselves.</li>
              <li><b>◎ Omen</b> is cheap, but only souls with an open Third Eye notice it.</li>
              <li><b>➚ Nudge</b> steers them to fix it on their own. Slower, but they grow.</li>
              <li><b>⚖ Test</b> makes it harder. The resilient rise; the fragile fall into a Dark Night.</li>
            </ul>
            <p>
              Every answer costs <b>Faith</b>, and Faith comes from how much the city believes in you. Ignored prayers
              cost belief. ⚔ marks two people praying for the same thing. ☀ is a peak moment: answer it fast for a
              spiritual leap.
            </p>
            <button className="panel-close" onPointerUp={closeIntro}>Begin</button>
          </div>
        </div>
      )}
    </>
  );
}

function PrayerCard({
  god,
  p,
  selected,
  onTap,
  onAnswer,
  onLetGo,
  onOpenSoul,
}: {
  god: GodLoop;
  p: Prayer;
  selected: boolean;
  onTap: () => void;
  onAnswer: (k: InterventionId) => void;
  onLetGo: () => void;
  onOpenSoul: () => void;
}) {
  const soul = god.soul(p.soulId);
  if (!soul) return null;
  const praise = p.kind === "praise";
  const color = praise ? "#ffd76a" : NEED_COLOR[p.need];
  const left = god.minutesLeft(p);
  const frac = left / Math.max(1, p.expiresAt - p.createdAt);
  const rival = p.rivalId ? god.prayers.find((q) => q.id === p.rivalId) : undefined;
  const rivalSoul = rival ? god.soul(rival.soulId) : undefined;

  return (
    <div className={`god-card ${selected ? "selected" : ""} ${praise ? "praise" : ""}`} style={{ borderColor: color }}>
      <div className="god-card-top" onPointerUp={onTap}>
        <span className="god-card-glyph" style={{ background: color }}>
          {praise ? "☀" : p.rivalId ? "⚔" : NEED_GLYPH[p.need]}
        </span>
        <span className="god-card-who">
          <b>{firstName(soul)}</b>
          <span className="god-dim"> · {praise ? "Peak experience" : needWord(p.need)}</span>
          {rivalSoul && <span className="god-rival"> · vs {firstName(rivalSoul)}</span>}
        </span>
        <span className="god-card-time">{Math.ceil(left)}m</span>
      </div>
      <div className="god-card-text" onPointerUp={onTap}>“{p.text}”</div>
      <div className="god-card-timer">
        <div style={{ width: `${frac * 100}%`, background: color }} />
      </div>

      {selected && (
        <div className="god-actions">
          <div className="god-belief">
            Belief {Math.round(god.beliefOf(soul.id))} · Resilience {Math.round(soul.resilience)} · Third Eye{" "}
            {Math.round(soul.chakras["Third Eye"])}%
            <button className="god-link" onPointerUp={onOpenSoul}>Soul profile</button>
          </div>
          <div className="god-buttons">
            {INTERVENTIONS.map((d) => (
              <button
                key={d.id}
                className={`god-btn kind-${d.id}`}
                disabled={god.faith < d.cost}
                onPointerUp={(e) => {
                  e.preventDefault();
                  if (god.faith >= d.cost) onAnswer(d.id);
                }}
              >
                <span className="god-btn-head">
                  {d.icon} {d.label} <span className="god-cost">{d.cost}</span>
                </span>
                <span className="god-btn-blurb">{d.blurb}</span>
              </button>
            ))}
          </div>
          {p.rivalId && rivalSoul && (
            <div className="god-warn">Blessing {firstName(soul)} means {firstName(rivalSoul)} loses {p.prize}.</div>
          )}
          <button className="god-letgo" onPointerUp={onLetGo}>Let it pass (costs a little belief)</button>
        </div>
      )}
    </div>
  );
}
