// The decks' line on the Device status tab: whether the AJAZZ decks are connected (both, with a way to swap them, or
// which one), a way to connect one, and their brightness.

import type { FaceRole } from "../mainProcess";
import type { Decks } from "./useDeck";

const ONE: Record<FaceRole, string> = { left: "left (the synths)", right: "right (the chosen synth)" };

function Status({ d }: { d: Decks }) {
  const s = d.status;
  if (s.kind === "unavailable") return <span className="dim">No WebHID here: the deck can't connect.</span>;
  if (s.kind === "problem") return <span className="bad" role="alert">{s.text}</span>;
  if (s.kind === "connected" && s.roles.length > 1) {
    return (
      <>
        <span>Decks: two <strong>{s.name}</strong>, left (the synths) and right (the chosen synth).</span>{" "}
        <button onClick={() => void d.swap()}>Swap decks</button>
      </>
    );
  }
  if (s.kind === "connected") {
    return <span>Deck: one <strong>{s.name}</strong>, the {ONE[s.roles[0]!]}. The other isn't plugged in.</span>;
  }
  return (
    <>
      <span className="dim">No deck. Plug in the AJAZZ deck (and quit AJAZZ's Stream Dock app), or</span>{" "}
      <button onClick={() => void d.connect()}>Connect deck</button>
    </>
  );
}

export function DeckStatus({ d }: { d: Decks }) {
  return (
    <div className="deck-status">
      <Status d={d} />
      {d.status.kind === "connected" && (
        <label className="brightness">
          Brightness{" "}
          <input type="range" min={10} max={100} step={10} value={d.brightness}
            onChange={(e) => d.setBrightness(Number(e.target.value))} aria-label="Deck brightness" />
        </label>
      )}
    </div>
  );
}
