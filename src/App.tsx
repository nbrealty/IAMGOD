import { useRef, useState } from "react";
import { Hud } from "./components/Hud";
import { HollywoodScene, PLAYABLE_CHARACTERS } from "./game/HollywoodScene";
import { SoulEngine } from "./soul/engine";
import { GodLoop } from "./soul/prayer";
import { ROSTER } from "./soul/roster";
import { FrontEnd } from "./frontend/FrontEnd";
import type { CharacterDraft, Mode } from "./frontend/draft";
import "./App.css";

export default function App() {
  // One engine for the whole app, created once. It owns the souls + sim clock.
  const engineRef = useRef<SoulEngine | null>(null);
  if (!engineRef.current) engineRef.current = new SoulEngine(ROSTER);
  const engine = engineRef.current;
  // The god loop (prayers → answers → belief → Faith) hangs off the engine's tick.
  const godRef = useRef<GodLoop | null>(null);
  if (!godRef.current) godRef.current = new GodLoop(engine);
  const god = godRef.current;
  // Debug handle: lets dev tooling drive the sim clock (e.g. set the time to preview
  // lighting). Harmless read/write access to the running engine.
  (globalThis as unknown as { __engine?: SoulEngine }).__engine = engine;

  const [speed, setSpeed] = useState(engine.speed);
  function changeSpeed(s: number) {
    engine.speed = s;
    setSpeed(s);
  }

  // Lori is the default playable character; null = Observer Mode (free pan/zoom).
  const [controlledId, setControlledId] = useState<string | null>("lori");
  const controlledName = controlledId
    ? PLAYABLE_CHARACTERS.find((c) => c.id === controlledId)?.label ?? null
    : null;

  // Front-end shell (title → mode → creator) runs until the player enters the world. Sandbox = God
  // Mode (observe, controlledId=null); Story enters driving Lori as a stand-in until created bodies
  // become playable sprites (a later phase). The draft is saved regardless.
  const [inGame, setInGame] = useState(false);
  const enterGame = (mode: Mode | null, _draft: CharacterDraft | null) => {
    setControlledId(mode === "sandbox" ? null : "lori");
    setInGame(true);
  };
  god.active = inGame && controlledId === null;
  if (!inGame) return <FrontEnd onEnterGame={enterGame} />;

  return (
    <div className="app">
      <Hud engine={engine} god={controlledId === null ? god : null} speed={speed} onSpeed={changeSpeed} />
      <main className="stage">
        <HollywoodScene engine={engine} god={god} controlledId={controlledId} onControlledChange={setControlledId} />
      </main>
      <footer className="footnote">
        {controlledName
          ? `Move ${controlledName} with the D-pad / arrows or TAP the ground to walk there · pinch or ＋/－ to zoom · tap a person for their Soul Profile`
          : "God Mode · answer prayers from the queue · drag to pan · pinch to zoom · tap a person for their Soul Profile"}
        <span className="build-stamp"> · build {__BUILD_ID__}</span>
      </footer>
    </div>
  );
}
