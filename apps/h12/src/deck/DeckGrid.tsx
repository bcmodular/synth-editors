// The deck in the window: its 15 keys, 3 rows of 5, and the strip of three tiles beside them, drawn with the same
// pictures the AJAZZ deck shows (deck/pictures.ts). A click does what a press on the deck does.

import type { KeyView } from "../core/deckLayout";
import type { StripTile } from "../core/deckStrip";
import { asShown, usePictures } from "./pictures";
import type { DeckModel } from "./useDeckModel";

function Key({ k, picture, onPress }: { k: KeyView; picture?: string; onPress: () => void }) {
  if (k.kind === "blank" && !k.label) return <div className="key blank" aria-hidden />;
  return (
    <button className={`key ${k.kind}${k.lit ? " on" : ""}${k.pending ? " pending" : ""}`}
      aria-pressed={k.kind === "blank" ? undefined : k.lit} aria-label={k.name} title={k.hint} disabled={!k.enabled}
      onClick={onPress}>
      {picture && <img src={picture} alt="" draggable={false} />}
    </button>
  );
}

const tileText = (t: StripTile) => [t.top, t.big, t.bottom].filter(Boolean).join(" ");

function Tile({ t, picture }: { t: StripTile; picture?: string }) {
  return (
    <div className="tile" role="img" aria-label={tileText(t)}>
      {picture && <img src={picture} alt="" draggable={false} />}
    </div>
  );
}

export function DeckGrid({ m }: { m: DeckModel }) {
  const pictures = usePictures(asShown(m.keys, m.ready), m.strip);
  return (
    <div className="deck">
      <div className="deck-grid" role="group" aria-label="Deck keys">
        {m.keys.map((k, i) => <Key key={i} k={k} picture={pictures.keys[i]} onPress={() => m.press(i)} />)}
      </div>
      <div className="deck-strip" role="group" aria-label="Deck strip">
        {m.strip.map((t, i) => <Tile key={i} t={t} picture={pictures.strip[i]} />)}
      </div>
    </div>
  );
}
