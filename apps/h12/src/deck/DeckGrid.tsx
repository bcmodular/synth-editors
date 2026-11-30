// The deck's 15 keys on screen, 3 rows of 5, as the AJAZZ deck shows them: devices and Off in rows 1–2, the lit
// device's choices in row 3. A click does what a press on the deck does.

import type { KeyView } from "../core/deckLayout";
import type { DeckModel } from "./useDeckModel";

function Key({ k, onPress }: { k: KeyView; onPress: () => void }) {
  if (k.kind === "blank" && !k.label) return <div className="key blank" aria-hidden />;
  return (
    <button className={`key ${k.kind}${k.lit ? " on" : ""}`} aria-pressed={k.kind === "blank" ? undefined : k.lit}
      aria-label={k.name} title={k.hint} disabled={!k.enabled} onClick={onPress}>
      <span className="label">{k.label}</span>
      {(k.hint ?? k.sub) && <span className="hint">{k.hint ?? k.sub}</span>}
    </button>
  );
}

export function DeckGrid({ m }: { m: DeckModel }) {
  return (
    <div className="deck-grid" role="group" aria-label="Deck keys">
      {m.keys.map((k, i) => <Key key={i} k={k} onPress={() => m.press(i)} />)}
    </div>
  );
}
