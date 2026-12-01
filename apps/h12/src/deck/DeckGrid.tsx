// The deck's 15 keys on screen, 3 rows of 5, as the AJAZZ deck shows them: devices in rows 1–2, the lit device's
// choices in row 3 and Off bottom right, then the strip's three tiles beside them; each key in its maker's look
// (deck/brands.ts) or your logos (deck/logos.ts). A click does what a press on the deck does.

import { useEffect, useState, type CSSProperties } from "react";
import type { KeyView } from "../core/deckLayout";
import type { StripTile } from "../core/deckStrip";
import { accentOf, brandOf, cased, DEFAULT_LOGO_SIZE, letteringOf } from "./brands";
import { logoSrc, logoUrl, makerLogoUrl } from "./logos";
import { toneColour } from "./stripImage";
import type { DeckModel } from "./useDeckModel";

const styleOf = (k: KeyView): CSSProperties => {
  const b = letteringOf(k);
  return { "--accent": accentOf(k), "--weight": b.weight, "--stretch": b.stretch,
    "--logo-size": brandOf(k.brand).logoSize ?? DEFAULT_LOGO_SIZE } as CSSProperties;
};

// The maker's logo in the key's colour (a mask: only its shape counts), or its name.
function Maker({ k }: { k: KeyView }) {
  const url = makerLogoUrl(k);
  if (url) return <span className="maker-logo" style={{ maskImage: `url("${url}")` }} />;
  const maker = k.kind === "device" ? brandOf(k.brand).maker : "";
  return maker ? <span className="maker">{maker}</span> : null;
}

// A key's own logo as the deck draws it (its background taken away), once loaded.
function useLogoSrc(url: string | undefined): string | undefined {
  const [src, setSrc] = useState<string>();
  useEffect(() => {
    let live = true;
    setSrc(undefined);
    if (url) void logoSrc(url).then((s) => { if (live) setSrc(s); });
    return () => { live = false; };
  }, [url]);
  return src;
}

function Face({ k }: { k: KeyView }) {
  const logo = useLogoSrc(logoUrl(k));
  return (
    <>
      <Maker k={k} />
      {logo ? <img className="logo" src={logo} alt="" /> : <span className="label">{cased(letteringOf(k), k.label)}</span>}
    </>
  );
}

function Key({ k, onPress }: { k: KeyView; onPress: () => void }) {
  if (k.kind === "blank" && !k.label) return <div className="key blank" aria-hidden />;
  return (
    <button className={`key ${k.kind}${k.lit ? " on" : ""}${k.pending ? " pending" : ""}`} style={styleOf(k)}
      aria-pressed={k.kind === "blank" ? undefined : k.lit} aria-label={k.name} title={k.hint} disabled={!k.enabled}
      onClick={onPress}>
      <Face k={k} />
      {(k.hint ?? k.sub) && <span className="hint">{k.hint ?? k.sub}</span>}
    </button>
  );
}

function Tile({ t }: { t: StripTile }) {
  return (
    <div className="tile" style={{ "--tone": toneColour(t) } as CSSProperties}>
      {t.top && <span className="small">{t.top}</span>}
      <span className="big">{t.big}</span>
      {t.bottom && <span className="small">{t.bottom}</span>}
    </div>
  );
}

export function DeckGrid({ m }: { m: DeckModel }) {
  return (
    <div className="deck">
      <div className="deck-grid" role="group" aria-label="Deck keys">
        {m.keys.map((k, i) => <Key key={i} k={k} onPress={() => m.press(i)} />)}
      </div>
      <div className="deck-strip" role="group" aria-label="Deck strip">
        {m.strip.map((t, i) => <Tile key={i} t={t} />)}
      </div>
    </div>
  );
}
