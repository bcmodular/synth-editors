// Two decks side by side (docs/h12-deck.md › Two decks): the left one picks the synth, the right one has the keys for
// the synth the keys play. Pure, built from the one-deck layout's keys (core/deckLayout.ts), so both look alike.
//
// Left: rows 1–2 the ten devices, as on one deck; row 3 four keys kept for Reaper's plugins, then DAW bottom right.
// Pressing the lit device again opens its editor (if it has one) instead of flipping row 3.
// Right, for the device the keys play: row 1 ▼, its channel or mode, ▲ (a device with variants), Pedal, Editor
// (a device with an editor); row 2 its sync modes; row 3 kept for its Reaper track.

import {
  activeDevice, BLANK, KEYS, NONE, offKey, ownsActive, pedalKey, pressable, pressStep, pressSync, startOf, stepKeys,
  syncKeys, TOP, topKey, type DeckAction, type DeckDevice, type DeckState, type KeyView,
} from "./deckLayout";
import { stripTiles, type StripTile } from "./deckStrip";

export type DeckRole = "left" | "right";

const DAW_KEY = KEYS - 1;
const STEPS = 3; // ▼, now, ▲: keys 0–2 on the right
const PEDAL = 3;
const EDITOR = 4;
const SYNC_FROM = 5; // row 2 on the right

const blanks = (): KeyView[] => Array.from({ length: KEYS }, () => BLANK);

export function leftKeys(slots: readonly DeckDevice[], s: DeckState): KeyView[] {
  const keys = blanks();
  slots.forEach((d, i) => (keys[i] = topKey(d, s)));
  keys[DAW_KEY] = offKey(s);
  return keys;
}

// The editor doesn't touch the H12, so it can be opened whatever the H12 is doing.
const editorKey = (d: DeckDevice): KeyView => ({ kind: "editor", label: "Editor", sub: d.label, brand: d.brand,
  hint: `open the ${d.label} editor on the editor screen`, name: `Open the ${d.label} editor`, lit: false,
  enabled: true });

export function rightKeys(slots: readonly DeckDevice[], s: DeckState): KeyView[] {
  const keys = blanks();
  const d = activeDevice(slots, s);
  if (!d) return keys;
  if (d.variants.length > 1) stepKeys(d, s).forEach((k, i) => (keys[i] = k));
  keys[PEDAL] = pedalKey(s);
  if (d.editor) keys[EDITOR] = editorKey(d);
  syncKeys(d, s).forEach((k, i) => (keys[SYNC_FROM + i] = k));
  return keys;
}

// A device's key on the left: another device switches to it (on the variant it was last on); the lit one again
// opens its editor, or with none, switches again (which writes nothing: "Already on").
function pressDevice(d: DeckDevice, s: DeckState): DeckAction {
  if (ownsActive(d, s.active) && d.editor) return { kind: "editor", editor: d.editor };
  const to = startOf(d, s);
  return { kind: "switch", target: to.target, channel: to.channel };
}

export function pressLeft(slots: readonly DeckDevice[], s: DeckState, index: number): DeckAction {
  if (!pressable(s, index)) return NONE;
  if (index === DAW_KEY) return { kind: "off" };
  return index < TOP && slots[index] ? pressDevice(slots[index], s) : NONE;
}

function pressFor(d: DeckDevice, s: DeckState, index: number): DeckAction {
  if (index < STEPS) return d.variants.length > 1 ? pressStep(index, d, s) : NONE;
  if (index === PEDAL) return { kind: "pad" };
  return index >= SYNC_FROM && index < TOP ? pressSync(index - SYNC_FROM, d.sync) : NONE;
}

export function pressRight(slots: readonly DeckDevice[], s: DeckState, index: number): DeckAction {
  const d = activeDevice(slots, s);
  if (index === EDITOR && d?.editor) return { kind: "editor", editor: d.editor };
  return d && pressable(s, index) ? pressFor(d, s, index) : NONE;
}

const EMPTY: StripTile = { big: "", tone: "dim" };

// The strips: on the right what the keys play, its sync mode and the H12, as on one deck; the left's is kept for the
// song (Song Manager).
export const pairTiles = (slots: readonly DeckDevice[], s: DeckState, h12: StripTile): Record<DeckRole, StripTile[]> =>
  ({ left: [EMPTY, EMPTY, EMPTY], right: stripTiles(slots, s, h12) });

export const pairKeys = (slots: readonly DeckDevice[], s: DeckState): Record<DeckRole, KeyView[]> =>
  ({ left: leftKeys(slots, s), right: rightKeys(slots, s) });

export const pressPair = (role: DeckRole, slots: readonly DeckDevice[], s: DeckState, index: number): DeckAction =>
  (role === "left" ? pressLeft(slots, s, index) : pressRight(slots, s, index));
