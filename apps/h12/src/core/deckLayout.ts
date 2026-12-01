// The 15-key deck (AJAZZ AKP153E, 3 rows of 5) as the H12 app lays it out (docs/h12-deck.md). Pure: what each key
// shows, and what a press does, from the H12's state as read back. The deck and the app's on-screen grid both draw
// from this, so they always agree.
//
// Rows 1–2 (keys 0–9): one key per device, and Off, in the order of src/deck.json. The device the keys play is lit.
// Row 3 (keys 10–14): the lit device's choices. A device with variants (the JV-2080's channels, the SP-404's modes)
// shows them; pressing the lit device's key again flips row 3 to its sync mode, and back. A device without variants
// shows its sync mode straight away.

import { portName } from "./ports";
import { MODES, SYNC_DEVICES, type SyncDevice, type SyncMode, type SyncState } from "./sync";
import type { Target } from "./targets";

export const KEYS = 15;
export const COLUMNS = 5;
const TOP = 10; // rows 1–2
const ROW3 = KEYS - TOP;

export interface Variant {
  label: string;
  target: Target;
  channel: number;
}

export interface DeckDevice {
  label: string;
  brand?: string; // its maker's look on the keys (deck/brands.ts)
  variants: Variant[]; // one for a plain device; the first is what its key picks
  sync?: SyncDevice; // the sync row for its output (shared by every device behind the Thru5)
}

export type DeckSlot = { device: DeckDevice } | { off: true };

// One entry of src/deck.json.
export interface DeckEntry {
  label?: string;
  brand?: string;
  target?: string;
  variants?: { label: string; target: string }[];
  off?: boolean;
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
  if (variants.length > ROW3) return `${label}: more than ${ROW3} variants`;
  return { label, brand: e.brand, variants, sync: SYNC_DEVICES.find((d) => d.output === variants[0]!.target.output) };
}

// The layout from src/deck.json, against the target list: ten slots for rows 1–2, or what's wrong with it.
export function parseDeck(entries: readonly DeckEntry[], targets: readonly Target[]): { slots: DeckSlot[] } | { problems: string[] } {
  const byName = new Map(targets.map((t) => [t.name, t]));
  const parsed = entries.map((e): DeckSlot | string => {
    if (e.off) return { off: true };
    const device = deviceOf(e, byName);
    return typeof device === "string" ? device : { device };
  });
  const problems = parsed.filter((p): p is string => typeof p === "string");
  if (entries.length !== TOP) problems.push(`deck.json has ${entries.length} keys, not ${TOP}`);
  if (problems.length) return { problems };
  return { slots: parsed as DeckSlot[] };
}

// What the deck draws from: the H12 as read back, and which way row 3 is flipped.
export interface DeckState {
  ready: boolean; // the H12 is connected and readable
  busy: boolean; // a write is under way
  active?: { target: Target; channel: number };
  off: boolean;
  sync?: SyncState;
  row3: Row3;
}

export type Row3 = "variants" | "sync";

export type KeyKind = "device" | "off" | "variant" | "sync" | "blank";

export interface KeyView {
  kind: KeyKind;
  label: string;
  sub?: string; // a short second line, for the deck: the channel, "sync"
  hint?: string; // a longer line, for the screen: where it plays, what a mode does
  name: string; // the accessible name of the on-screen key
  brand?: string; // a device's key, and its variants: its maker's look (deck/brands.ts)
  lit: boolean;
  enabled: boolean;
  pending?: boolean; // pressed, and its write is under way
}

const BLANK: KeyView = { kind: "blank", label: "", name: "", lit: false, enabled: false };

const isVariant = (v: Variant, a: DeckState["active"]) => !!a && a.target.name === v.target.name && a.channel === v.channel;
const ownsActive = (d: DeckDevice, a: DeckState["active"]) => !!a && d.variants.some((v) => v.target.name === a.target.name);

// The device the keys play now, if it has a key.
export const activeDevice = (slots: readonly DeckSlot[], s: DeckState): DeckDevice | undefined =>
  slots.flatMap((x) => ("device" in x ? [x.device] : [])).find((d) => ownsActive(d, s.active));

// Whether row 3 shows the sync modes: always for a device without variants, else when flipped.
const showsSync = (d: DeckDevice, s: DeckState) => d.variants.length === 1 || s.row3 === "sync";

const modeOfDevice = (d: DeckDevice, s: DeckState): SyncMode | "custom" | undefined =>
  s.sync?.devices.find((x) => x.device.output === d.sync?.output)?.mode;

const SHORT: Record<SyncMode, string> = { own: "Own seq", external: "External", free: "Free" };

function syncKeys(d: DeckDevice, s: DeckState): KeyView[] {
  if (!d.sync) return [];
  const now = modeOfDevice(d, s);
  const enabled = s.ready && !s.busy && !!s.sync;
  const keys = MODES.filter((m) => d.sync!.modes.includes(m.mode)).map((m): KeyView => ({ kind: "sync",
    label: SHORT[m.mode], sub: "sync", hint: m.hint, name: `${m.label} sync for ${d.sync!.name}`, lit: now === m.mode,
    enabled }));
  const custom: KeyView = { kind: "blank", label: "Custom", sub: "sync", hint: "custom sync bits: set in HxMIDI Tools",
    name: `Custom sync for ${d.sync.name}`, lit: false, enabled: false };
  return now === "custom" ? [...keys, custom] : keys;
}

function row3Keys(d: DeckDevice | undefined, s: DeckState): KeyView[] {
  if (!d) return [];
  if (showsSync(d, s)) return syncKeys(d, s);
  const enabled = s.ready && !s.busy;
  return d.variants.map((v): KeyView => ({ kind: "variant", label: v.label, brand: d.brand,
    hint: v.target.channels ? undefined : `ch ${v.channel}`, name: `${v.label} for ${d.label}`,
    lit: isVariant(v, s.active), enabled }));
}

function topKey(slot: DeckSlot, s: DeckState): KeyView {
  const enabled = s.ready && !s.busy;
  if ("off" in slot) {
    const hint = "no synth: the DAW over USB";
    return { kind: "off", label: "Off", sub: "DAW", hint, name: `Off ${hint}`, lit: s.off, enabled };
  }
  const d = slot.device;
  const lit = ownsActive(d, s.active);
  const now = lit ? s.active! : d.variants[0]!;
  const sub = lit && now.target.channels ? `ch ${now.channel}` : undefined;
  const hint = `${portName(now.target.output)} · ch ${now.channel}`;
  return { kind: "device", label: d.label, brand: d.brand, sub, hint, name: `${d.label} ${hint}`, lit, enabled };
}

// All fifteen keys, in deck order (row by row, left to right).
export function deckKeys(slots: readonly DeckSlot[], s: DeckState): KeyView[] {
  const row3 = row3Keys(activeDevice(slots, s), s);
  return [...slots.map((x) => topKey(x, s)), ...Array.from({ length: ROW3 }, (_, i) => row3[i] ?? BLANK)];
}

export type DeckAction =
  | { kind: "switch"; target: Target; channel: number }
  | { kind: "off" }
  | { kind: "sync"; device: SyncDevice; mode: SyncMode }
  | { kind: "row3"; row3: Row3 }
  | { kind: "none" };

const NONE: DeckAction = { kind: "none" };

function pressTop(slot: DeckSlot, s: DeckState): DeckAction {
  if ("off" in slot) return { kind: "off" };
  const d = slot.device;
  // The lit device again: flips row 3 if it has variants; else switches anyway, which writes nothing ("Already on").
  if (ownsActive(d, s.active) && d.variants.length > 1) return { kind: "row3", row3: s.row3 === "sync" ? "variants" : "sync" };
  return { kind: "switch", target: d.variants[0]!.target, channel: d.variants[0]!.channel };
}

function pressSync(i: number, sync: SyncDevice | undefined): DeckAction {
  const mode = MODES.filter((m) => sync?.modes.includes(m.mode))[i]?.mode;
  return mode && sync ? { kind: "sync", device: sync, mode } : NONE;
}

function pressVariant(v: Variant | undefined): DeckAction {
  return v ? { kind: "switch", target: v.target, channel: v.channel } : NONE;
}

function pressRow3(i: number, d: DeckDevice | undefined, s: DeckState): DeckAction {
  if (!d) return NONE;
  return showsSync(d, s) ? pressSync(i, d.sync) : pressVariant(d.variants[i]);
}

const pressable = (s: DeckState, index: number) => s.ready && !s.busy && index >= 0 && index < KEYS;

// The targets that have no key (the OXI): the app shows them as plain buttons.
export const offDeck = (slots: readonly DeckSlot[], targets: readonly Target[]): Target[] =>
  targets.filter((t) => !slots.some((x) => "device" in x && x.device.variants.some((v) => v.target.name === t.name)));

// What pressing key `index` does. Nothing while the H12 isn't ready or a write is under way; a press on a blank key
// does nothing either.
export function pressKey(slots: readonly DeckSlot[], s: DeckState, index: number): DeckAction {
  if (!pressable(s, index)) return NONE;
  if (index < TOP) return pressTop(slots[index]!, s);
  return pressRow3(index - TOP, activeDevice(slots, s), s);
}
