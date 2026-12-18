// The decks in the window: for each, its 15 keys, 3 rows of 5, and the strip of three tiles beside them, drawn with
// the same pictures the AJAZZ decks show (deck/pictures.ts). Two side by side (left: the synths, right:
// the chosen synth), whether or not a deck is plugged in. A click does what a press on the deck does.

import type { KeyView } from "../core/deckLayout";
import type { StripTile } from "../core/deckStrip";
import type { FaceRole } from "../mainProcess";
import { asShown, usePictures } from "./pictures";
import type { DeckFace, DeckModel } from "./useDeckModel";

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

const NAMES: Record<FaceRole, string> = { left: "Left deck", right: "Right deck" };

function Face({ f, ready, press }: { f: DeckFace; ready: boolean; press: DeckModel["press"] }) {
  const pictures = usePictures(asShown(f.keys, ready), f.strip);
  const name = NAMES[f.role];
  return (
    <div className={`deck ${f.role}`} role="group" aria-label={name}>
      <div className="deck-grid" role="group" aria-label={`${name} keys`}>
        {f.keys.map((k, i) => <Key key={i} k={k} picture={pictures.keys[i]} onPress={() => press(f.role, i)} />)}
      </div>
      <div className="deck-strip" role="group" aria-label={`${name} strip`}>
        {f.strip.map((t, i) => <Tile key={i} t={t} picture={pictures.strip[i]} />)}
      </div>
    </div>
  );
}

export function DeckGrid({ m }: { m: DeckModel }) {
  return (
    <div className="decks">
      {m.faces.map((f) => <Face key={f.role} f={f} ready={m.ready} press={m.press} />)}
    </div>
  );
}
