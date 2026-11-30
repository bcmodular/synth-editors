// The deck's line under the key grid: whether the AJAZZ deck is connected, a way to connect it, and its brightness.

import type { Deck } from "./useDeck";

function Status({ d }: { d: Deck }) {
  const s = d.status;
  if (s.kind === "unavailable") return <span className="dim">No WebHID here: the deck can't connect.</span>;
  if (s.kind === "connected") return <span>Deck: <strong>{s.name}</strong>, showing these keys.</span>;
  if (s.kind === "problem") return <span className="bad" role="alert">{s.text}</span>;
  return (
    <>
      <span className="dim">No deck. Plug in the AJAZZ deck (and quit AJAZZ's Stream Dock app), or</span>{" "}
      <button onClick={() => void d.connect()}>Connect deck</button>
    </>
  );
}

export function DeckStatus({ d }: { d: Deck }) {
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
