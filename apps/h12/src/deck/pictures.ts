// The keys and strip tiles as the deck shows them, for the deck (deck/useDeck.ts) and the window's Deck tab
// (deck/DeckGrid.tsx) alike: the same pictures, so the window looks like the deck.

import { useEffect, useState } from "react";
import type { KeyView } from "../core/deckLayout";
import type { StripTile } from "../core/deckStrip";
import { drawKey } from "./keyImage";
import { logosFor } from "./logos";
import { drawTile } from "./stripImage";

// What the deck shows: keys grey only while the H12 isn't ready (or can never be pressed), not during each write
// (presses are ignored then anyway; greying would redraw all 15 twice per switch). A lit key looks the same pending
// or not, so it isn't redrawn when its write ends.
export const asShown = (keys: readonly KeyView[], ready: boolean): KeyView[] =>
  keys.map((k) => ({ ...k, enabled: k.kind !== "blank" && ready && !k.dead, pending: k.pending && !k.lit }));

// What a picture shows, as a string: a picture is drawn again only when this changes.
export const keyId = (k: KeyView): string => JSON.stringify([k.kind, k.label, k.brand, k.sub, k.lit, k.enabled, k.dead,
  k.pending, k.dot]);
export const tileId = (t: StripTile): string => JSON.stringify(t);

// The window's pictures are drawn at twice their size on screen, for sharp edges on a Retina display.
const WINDOW_PX = 200;

const drawn = new Map<string, Promise<string>>();

async function pngUrl(canvas: OffscreenCanvas): Promise<string> {
  return URL.createObjectURL(await canvas.convertToBlob({ type: "image/png" }));
}

function picture(id: string, draw: () => Promise<OffscreenCanvas>): Promise<string> {
  if (!drawn.has(id)) drawn.set(id, draw().then(pngUrl));
  return drawn.get(id)!;
}

const keyPicture = (k: KeyView) =>
  picture(`k${keyId(k)}`, async () => drawKey(k, WINDOW_PX, await logosFor(k), 0));
const tilePicture = (t: StripTile) => picture(`t${tileId(t)}`, async () => drawTile(t, WINDOW_PX, false));

// The window's pictures of these keys and tiles, as image URLs (undefined until drawn).
export function usePictures(keys: readonly KeyView[], strip: readonly StripTile[]) {
  const ids = [...keys.map(keyId), ...strip.map(tileId)].join("|");
  const [urls, setUrls] = useState<{ ids: string; keys: string[]; strip: string[] }>();
  useEffect(() => {
    let live = true;
    void Promise.all([Promise.all(keys.map(keyPicture)), Promise.all(strip.map(tilePicture))])
      .then(([k, t]) => { if (live) setUrls({ ids, keys: k, strip: t }); });
    return () => { live = false; };
    // `ids` stands for `keys` and `strip`, so the pictures are drawn when what they show changes.
  }, [ids]); // eslint-disable-line react-hooks/exhaustive-deps
  return { keys: urls?.keys ?? [], strip: urls?.strip ?? [] };
}
