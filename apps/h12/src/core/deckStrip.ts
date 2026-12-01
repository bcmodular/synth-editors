// The strip of three small screens beside the deck's keys (ids 16–18 on the AKP153E; display only): what the keys
// play, its sync mode, and the H12. Pure, like core/deckLayout.ts; deck/useDeckModel.ts gives it the H12's status.

import { activeDevice, modeOfDevice, SHORT, variantIndex, type DeckDevice, type DeckState } from "./deckLayout";

export type Tone = "accent" | "sync" | "plain" | "warn" | "dim";

export interface StripTile {
  top?: string; // a small line above
  big: string;
  bottom?: string; // a small line below
  tone: Tone;
  brand?: string; // for "accent": whose colour (deck/brands.ts)
}

export const STRIP = 3;

const NONE: StripTile = { big: "—", tone: "dim" };

// What the keys play: the device's channel or mode, large.
function channelTile(d: DeckDevice | undefined, s: DeckState): StripTile {
  if (s.off) return { top: "keys", big: "Off", bottom: "DAW", tone: "plain" };
  if (!s.active) return NONE;
  const { target, channel } = s.active;
  if (!d) return { top: target.name, big: `ch ${channel}`, tone: "plain" };
  const v = d.variants[variantIndex(d, s)];
  const big = d.variants.length > 1 && v ? v.label : `ch ${channel}`;
  return { top: d.label, big, bottom: big.startsWith("ch ") ? undefined : `ch ${channel}`, tone: "accent", brand: d.brand };
}

// Its sync mode.
function syncTile(d: DeckDevice | undefined, s: DeckState): StripTile {
  const mode = d && modeOfDevice(d, s);
  if (!mode) return { big: "", tone: "dim" };
  return { top: "sync", big: SHORT[mode], tone: mode === "custom" ? "warn" : "sync" };
}

// The three tiles, top to bottom: channel, sync, and `h12` (from the app's H12 status).
export function stripTiles(slots: readonly DeckDevice[], s: DeckState, h12: StripTile): StripTile[] {
  const d = activeDevice(slots, s);
  return [channelTile(d, s), syncTile(d, s), h12];
}

// The H12 tile: a problem, not ready, writing, or ready.
export function h12Tile(h: { problem?: string; ready: boolean; busy: boolean }): StripTile {
  if (h.problem) return { top: "H12", big: "Problem", bottom: "see the app", tone: "warn" };
  if (!h.ready) return { top: "H12", big: "Waiting", tone: "dim" };
  if (h.busy) return { top: "H12", big: "Writing", bottom: "…", tone: "sync" };
  return { top: "H12", big: "Ready", tone: "plain" };
}
