// The 15-key deck (AJAZZ AKP153E, 3 rows of 5) as the H12 app lays it out (docs/h12-deck.md). Pure: what each key
// shows, and what a press does, from the H12's state as read back. The deck and the app's on-screen grid both draw
// from this, so they always agree. The strip beside the keys is in core/deckStrip.ts.
//
// Rows 1–2 (keys 0–9): one key per device, in the order of src/deck.json. The device the keys play is lit. A device
// with variants goes back to the one it was last on.
// Row 3 (keys 10–12): the lit device's choices. A device with variants (the JV-2080's channels, the SP-404's modes)
// shows ▼, the one it's on, and ▲ to step through them; pressing the lit device's key again flips row 3 to its sync mode, and back. A
// device without variants shows its sync mode straight away. Key 13: the pedal's CC, which opens a number pad
// (core/deckPad.ts). Key 14, bottom right: DAW (no synth, called off in the code).

import { portName } from "./ports";
import { MODES, SYNC_DEVICES, type SyncDevice, type SyncMode, type SyncState } from "./sync";
import type { Target } from "./targets";
import type { Recording } from "./wingPlayback";

export const KEYS = 15;
export const COLUMNS = 5;
export const TOP = 10; // rows 1–2
const OFF_KEY = KEYS - 1;
const PEDAL_KEY = OFF_KEY - 1;
const CHOICES = PEDAL_KEY - TOP; // row 3 before the pedal and Off

export interface Variant {
  label: string;
  target: Target;
  channel: number;
}

export interface DeckDevice {
  label: string;
  brand?: string; // its maker's look on the keys (deck/brands.ts)
  variants: Variant[]; // one for a plain device; the first is what its key picks
  sync?: SyncDevice; // the sync row for its output (shared by the synths behind the Thru5)
  editor?: string; // its editor app in this repo (apps/<editor>), opened on the editor screen when it's chosen
}

// One entry of src/deck.json.
export interface DeckEntry {
  label?: string;
  brand?: string;
  target?: string;
  editor?: string;
  variants?: { label: string; target: string }[];
}

const channelVariants = (t: Target): Variant[] =>
  (t.channels ?? [t.channel]).map((channel) => ({ label: t.channels ? `ch ${channel}` : t.name, target: t, channel }));

// A key's variants: those it lists, each on its target's own channel, or else its one target's channels.
function variantsOf(e: DeckEntry, byName: Map<string, Target>): Variant[] | string {
  const pairs = e.variants ?? (e.target ? [{ label: e.label ?? e.target, target: e.target }] : []);
  const missing = pairs.find((p) => !byName.has(p.target));
  if (missing) return `no target named ${missing.target}`;
  if (pairs.length === 0) return "neither a target nor variants";
  if (!e.variants) return channelVariants(byName.get(pairs[0]!.target)!);
  return pairs.map((p) => ({ label: p.label, target: byName.get(p.target)!, channel: byName.get(p.target)!.channel }));
}

function deviceOf(e: DeckEntry, byName: Map<string, Target>): DeckDevice | string {
  const label = e.label ?? "A key";
  const variants = variantsOf(e, byName);
  if (typeof variants === "string") return `${label}: ${variants}`;
  const sync = SYNC_DEVICES.find((d) => d.output === variants[0]!.target.output);
  return { label, brand: e.brand, variants, sync, ...(e.editor ? { editor: e.editor } : {}) };
}

// The layout from src/deck.json, against the target list: the ten devices of rows 1–2, or what's wrong with it.
export function parseDeck(entries: readonly DeckEntry[], targets: readonly Target[]): { slots: DeckDevice[] } | { problems: string[] } {
  const byName = new Map(targets.map((t) => [t.name, t]));
  const parsed = entries.map((e) => deviceOf(e, byName));
  const problems = parsed.filter((p): p is string => typeof p === "string");
  if (entries.length !== TOP) problems.push(`deck.json has ${entries.length} keys, not ${TOP}`);
  if (problems.length) return { problems };
  return { slots: parsed as DeckDevice[] };
}

// What the deck draws from: the H12 as read back, and which way row 3 is flipped.
export interface DeckState {
  ready: boolean; // the H12 is connected and readable
  busy: boolean; // a write is under way
  active?: { target: Target; channel: number };
  off: boolean;
  sync?: SyncState;
  row3: Row3;
  pedalCc: number;
  last?: Readonly<Record<string, string>>; // per device with variants: the label of the variant it was last on
  playback?: readonly Recording[]; // the Wing's channels with a recording to play; none while the Wing isn't found
  chosen?: string; // with two decks: the device the right deck shows (its label), if chosen; else the one played
}

export type Row3 = "variants" | "sync";

export type KeyKind = "device" | "off" | "step" | "now" | "sync" | "pedal" | "pad" | "editor" | "keys" | "playback" | "blank";

export interface KeyView {
  kind: KeyKind;
  label: string;
  sub?: string; // a short second line, for the deck: the channel, "sync", where ▼ or ▲ goes
  hint?: string; // a longer line, for the screen: where it plays, what a mode does
  name: string; // the accessible name of the on-screen key
  brand?: string; // a device's key, and its ▼ ▲: its maker's look (deck/brands.ts)
  lit: boolean;
  enabled: boolean;
  dead?: boolean; // can't be pressed whatever the H12 is doing (▼ on the first channel): greyed on the deck too
  pending?: boolean; // pressed, and its write is under way
}

export const BLANK: KeyView = { kind: "blank", label: "", name: "", lit: false, enabled: false };

const isVariant = (v: Variant, a: DeckState["active"]) => !!a && a.target.name === v.target.name && a.channel === v.channel;
export const ownsActive = (d: DeckDevice, a: DeckState["active"]) => !!a && d.variants.some((v) => v.target.name === a.target.name);

// The device the keys play now.
export const activeDevice = (slots: readonly DeckDevice[], s: DeckState): DeckDevice | undefined =>
  slots.find((d) => ownsActive(d, s.active));

// The variant a device's key switches to: the one it was last on, else its first.
export const startOf = (d: DeckDevice, s: DeckState): Variant =>
  d.variants.find((v) => v.label === s.last?.[d.label]) ?? d.variants[0]!;

// Which of its variants the device plays now.
export const variantIndex = (d: DeckDevice, s: DeckState): number => d.variants.findIndex((v) => isVariant(v, s.active));

// The variant ▼ ▲ step from: the one playing, or for a device the keys don't play (two decks), the one it's set to.
const shownIndex = (d: DeckDevice, s: DeckState): number =>
  (ownsActive(d, s.active) ? variantIndex(d, s) : d.variants.indexOf(startOf(d, s)));

// Whether row 3 shows the sync modes: always for a device without variants, else when flipped.
const showsSync = (d: DeckDevice, s: DeckState) => d.variants.length === 1 || s.row3 === "sync";

export const modeOfDevice = (d: DeckDevice, s: DeckState): SyncMode | "custom" | undefined =>
  s.sync?.devices.find((x) => x.device.output === d.sync?.output)?.mode;

export const SHORT: Record<SyncMode | "custom", string> = { own: "Own seq", external: "External", free: "Free", custom: "Custom" };

const syncModes = (sync: SyncDevice | undefined) => MODES.filter((m) => sync?.modes.includes(m.mode));

export function syncKeys(d: DeckDevice, s: DeckState): KeyView[] {
  if (!d.sync) return [];
  const now = modeOfDevice(d, s);
  const enabled = s.ready && !s.busy && !!s.sync;
  // Custom sync bits (set in HxMIDI Tools) light none of them; the strip says Custom.
  return syncModes(d.sync).map((m): KeyView => ({ kind: "sync", label: SHORT[m.mode], hint: m.hint,
    name: `${m.label} sync for ${d.sync!.name}`, lit: now === m.mode, enabled }));
}

// ▼ and ▲ (keys 10 and 12) and how far each steps; between them (key 11), the variant it plays.
const STEPS: Readonly<Record<number, { by: number; label: string; word: string }>> = {
  0: { by: -1, label: "▼", word: "Down" },
  2: { by: 1, label: "▲", word: "Up" },
};

function stepKey(d: DeckDevice, s: DeckState, step: { by: number; label: string; word: string }): KeyView {
  const to = d.variants[shownIndex(d, s) + step.by];
  const { label, word } = step;
  return { kind: "step", label, sub: to?.label, brand: d.brand, lit: false, enabled: s.ready && !s.busy && !!to,
    dead: !to, hint: to ? `to ${to.label}` : `no further`,
    name: to ? `${word} to ${to.label} for ${d.label}` : `${word} for ${d.label}` };
}

// ▼, the variant it plays (shown, not pressed), ▲: none past either end.
export function stepKeys(d: DeckDevice, s: DeckState): KeyView[] {
  const now = d.variants[shownIndex(d, s)]?.label ?? "";
  const shown: KeyView = { kind: "now", label: now, brand: d.brand, lit: false, enabled: false,
    name: `Now ${now}, ${d.label}` };
  return [stepKey(d, s, STEPS[0]!), shown, stepKey(d, s, STEPS[2]!)];
}

function row3Keys(d: DeckDevice | undefined, s: DeckState): KeyView[] {
  if (!d) return [];
  return showsSync(d, s) ? syncKeys(d, s) : stepKeys(d, s);
}

export function topKey(d: DeckDevice, s: DeckState): KeyView {
  const lit = ownsActive(d, s.active);
  const now = lit ? s.active! : startOf(d, s);
  const hint = `${portName(now.target.output)} · ch ${now.channel}`; // the channel shows on the strip
  return { kind: "device", label: d.label, brand: d.brand, hint, name: `${d.label} ${hint}`, lit,
    enabled: s.ready && !s.busy };
}

// No synth: the keys and the pedal reach nothing on the H12, for the DAW playing from the Launchkey's own USB port.
export function offKey(s: DeckState): KeyView {
  const hint = "no synth: the keys go to the DAW over the Launchkey's USB";
  return { kind: "off", label: "DAW", hint, name: `DAW (${hint})`, lit: s.off, enabled: s.ready && !s.busy };
}

export function pedalKey(s: DeckState): KeyView {
  const hint = "set the CC the pedal sends";
  return { kind: "pedal", label: "Pedal", sub: `CC ${s.pedalCc}`, hint, name: `Pedal CC ${s.pedalCc}: ${hint}`,
    lit: false, enabled: s.ready && !s.busy };
}

// All fifteen keys, in deck order (row by row, left to right).
export function deckKeys(slots: readonly DeckDevice[], s: DeckState): KeyView[] {
  const row3 = row3Keys(activeDevice(slots, s), s);
  return [...slots.map((d) => topKey(d, s)), ...Array.from({ length: CHOICES }, (_, i) => row3[i] ?? BLANK),
    pedalKey(s), offKey(s)];
}

export type DeckAction =
  | { kind: "switch"; target: Target; channel: number }
  | { kind: "off" }
  | { kind: "sync"; device: SyncDevice; mode: SyncMode }
  | { kind: "row3"; row3: Row3 }
  | { kind: "pad" } // open the number pad for the pedal's CC
  | { kind: "editor"; editor: string } // open a device's editor on the editor screen
  | { kind: "choose"; device: string } // two decks: the device the right deck shows (writes nothing)
  | { kind: "pick"; device: string; variant: string } // two decks: the variant Keys → here goes to (writes nothing)
  | { kind: "playback"; channel: number | null; on: boolean } // two decks: a Wing channel (null: all) to its recording
  | { kind: "none" };

export const NONE: DeckAction = { kind: "none" };

function pressTop(d: DeckDevice, s: DeckState): DeckAction {
  // The lit device again: flips row 3 if it has variants; else switches anyway, which writes nothing ("Already on").
  if (ownsActive(d, s.active) && d.variants.length > 1) return { kind: "row3", row3: s.row3 === "sync" ? "variants" : "sync" };
  const to = startOf(d, s);
  return { kind: "switch", target: to.target, channel: to.channel };
}

export function pressSync(i: number, sync: SyncDevice | undefined): DeckAction {
  const mode = syncModes(sync)[i]?.mode;
  return mode && sync ? { kind: "sync", device: sync, mode } : NONE;
}

export function pressStep(i: number, d: DeckDevice, s: DeckState): DeckAction {
  const step = STEPS[i];
  const to = step && d.variants[shownIndex(d, s) + step.by];
  return to ? { kind: "switch", target: to.target, channel: to.channel } : NONE;
}

function pressRow3(i: number, d: DeckDevice | undefined, s: DeckState): DeckAction {
  if (!d) return NONE;
  return showsSync(d, s) ? pressSync(i, d.sync) : pressStep(i, d, s);
}

export const pressable = (s: DeckState, index: number) => s.ready && !s.busy && index >= 0 && index < KEYS;

// The targets that have no key: the app shows them as plain buttons.
export const offDeck = (slots: readonly DeckDevice[], targets: readonly Target[]): Target[] =>
  targets.filter((t) => !slots.some((d) => d.variants.some((v) => v.target.name === t.name)));

// What pressing key `index` does. Nothing while the H12 isn't ready or a write is under way; a press on a blank key
// does nothing either.
export function pressKey(slots: readonly DeckDevice[], s: DeckState, index: number): DeckAction {
  if (!pressable(s, index)) return NONE;
  if (index === OFF_KEY) return { kind: "off" };
  if (index === PEDAL_KEY) return { kind: "pad" };
  if (index < TOP) return pressTop(slots[index]!, s);
  return pressRow3(index - TOP, activeDevice(slots, s), s);
}
