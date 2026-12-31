// The two decks side by side (docs/h12-deck.md › Layout): the left one chooses the synth, the right one has the keys
// for the chosen synth. Pure, built from the keys in core/deckLayout.ts.
//
// Left: rows 1–2 the ten devices, in the order of src/deck.json, the chosen one lit and the one the keys play with a
// dot; row 3 four keys kept for Reaper's plugins, then DAW bottom right. Choosing a device writes nothing; its strip
// shows what the keys play (channel, sync mode) and the H12.
// Right, for DAW: Keys → here, and Launch App, for Reaper. For the chosen device: row 1 Keys → here second from the left, always (with ▼ ▲ either side of it, and the
// channel or mode it goes to on it, for a device with variants), Pedal, Launch App (a device with an editor, ours or its maker's); row 2 its
// sync modes, Audition drums after the TR-8S's, and its maker's app at the end for a device with both; row 3 its recording on the Wing (core/wingPlayback.ts): Playback bottom left switches its channel between
// the synth and its track from the DAW, All bottom right does every recorded channel. Keys → here moves the Launchkey and the pedal to the device. ▼ ▲ on a
// device the keys don't play pick where Keys → here goes, and write nothing.

import {
  activeDevice, BLANK, KEYS, NONE, ownsActive, pedalKey, pressable, pressStep, pressSync, startOf, stepKeys,
  syncKeys, TOP, topKey, type DeckAction, type DeckDevice, type DeckState, type KeyView,
} from "./deckLayout";
import { stripTiles, type StripTile } from "./deckStrip";
import { TR8S_OUT } from "./oxi";
import type { LanesOutcome } from "./reaperLanes";
import { recordingFor, type Recording } from "./wingPlayback";

export type DeckRole = "left" | "right";

const DAW_KEY = KEYS - 1;
const STEPS = 3; // ▼, now, ▲: keys 0–2 on the right
const PEDAL = 3;
const EDITOR = 4;
const SYNC_FROM = 5; // row 2 on the right
const DRUMS = 8; // after the sync modes, for the TR-8S
const MAKERS_APP = 9; // the end of row 2, past the sync modes: under Editor
const PLAYBACK = 10; // row 3 on the right
const ALL = KEYS - 1;
const KEYS_HERE = 1; // second from the left at the top, for every device (between ▼ and ▲ when it has them)

const blanks = (): KeyView[] => Array.from({ length: KEYS }, () => BLANK);

// What `chosen` is once DAW has been pressed: no device, and the right deck has DAW's keys.
export const DAW = "DAW";
const DAW_APP = "reaper"; // in electron/makersApps.json

// Whether the right deck is DAW's: chosen, or the keys are on it and nothing has been chosen yet.
const showsDaw = (s: DeckState): boolean => s.chosen === DAW || (s.off && !s.chosen);

// The device the right deck shows: the one chosen, else the one the keys play. None for DAW.
export const chosenDevice = (slots: readonly DeckDevice[], s: DeckState): DeckDevice | undefined =>
  (s.chosen === DAW ? undefined : slots.find((d) => d.label === s.chosen) ?? activeDevice(slots, s));

// A device on the left: lit when chosen (choosing writes nothing, so it works whatever the H12 is doing), a dot
// on the one the keys play.
function deviceKey(d: DeckDevice, s: DeckState, chosen: DeckDevice | undefined): KeyView {
  const k = topKey(d, s);
  const plays = ownsActive(d, s.active);
  return { ...k, lit: d === chosen, enabled: true, dot: plays,
    name: plays ? `${k.name}, the keys play it` : k.name };
}

// DAW, like a device: lit when the right deck is DAW's, with a dot while the keys go to the DAW (no synth: the keys and
// the pedal reach nothing on the H12, and the DAW plays from the Launchkey's own USB port).
function dawKey(s: DeckState): KeyView {
  const hint = "no synth: the keys go to the DAW over the Launchkey's USB";
  const name = `DAW (${hint})`;
  return { kind: "off", label: DAW, brand: "reaper", hint, name: s.off ? `${name}, the keys play it` : name,
    lit: showsDaw(s), dot: s.off, enabled: true };
}

export function leftKeys(slots: readonly DeckDevice[], s: DeckState): KeyView[] {
  const keys = blanks();
  const chosen = chosenDevice(slots, s);
  slots.forEach((d, i) => (keys[i] = deviceKey(d, s, chosen)));
  keys[DAW_KEY] = dawKey(s);
  return keys;
}

// Every key that opens an app says the same. It doesn't touch the H12, so it works whatever the H12 is doing.
const LAUNCH = "Launch App";

// The device's editor, or its maker's app. Which one is under it only where the device has a key for each.
const editorKey = (d: DeckDevice): KeyView => ({ kind: "editor", label: LAUNCH, sub: d.makersApp && "ours", brand: d.brand,
  hint: `open the ${d.label} editor on the editor screen`, name: `Open the ${d.label} editor`, lit: false,
  enabled: true });

const reaperKey: KeyView = { kind: "editor", label: LAUNCH, hint: "open Reaper, or bring it to the front",
  name: "Open Reaper", lit: false, enabled: true };

// The maker's app of a device whose first Launch App key opens ours.
const makersAppKey = (d: DeckDevice): KeyView => ({ ...editorKey(d), sub: "maker's",
  hint: `open the maker's ${d.label} app on the editor screen`, name: `Open the maker's ${d.label} app` });

// What each key that opens an app opens, for a device or DAW.
function appOn(d: DeckDevice | undefined, s: DeckState, index: number): string | undefined {
  if (index === MAKERS_APP) return d?.makersApp;
  if (index !== EDITOR) return undefined;
  return showsDaw(s) ? DAW_APP : d?.editor;
}

// Where Keys → here goes, and how it looks: a device, on the channel or mode (`variant`, under
// "Keys") between ▼ and ▲, or DAW.
interface KeysTo {
  what: string;
  variant?: string;
  brand?: string;
  plays: boolean; // the keys play it already
}

// Keys → here: lit while the keys play it; else a press routes the Launchkey and the pedal to it.
function keysKey({ what, variant, brand, plays }: KeysTo, s: DeckState): KeyView {
  const hint = plays ? "the keys play it" : `the Launchkey and the pedal to ${what}`;
  return { kind: "keys", label: "Keys", sub: variant, dot: plays, brand, hint,
    name: `${plays ? "Keys play" : "Keys to"} ${what}`, lit: plays, enabled: s.ready && !s.busy };
}

const deviceKeysKey = (d: DeckDevice, s: DeckState, variant?: string): KeyView =>
  keysKey({ what: variant ? `${d.label}, ${variant}` : d.label, variant, brand: d.brand, plays: ownsActive(d, s.active) }, s);

// ▼, Keys → here with the channel or mode, ▲.
function variantKeys(d: DeckDevice, s: DeckState): KeyView[] {
  const [down, now, up] = stepKeys(d, s);
  return [down!, deviceKeysKey(d, s, now!.label), up!];
}

// The chosen synth's recording, if the Wing has one for it.
const recordingOf = (d: DeckDevice | undefined, s: DeckState): Recording | undefined =>
  (d && s.playback ? recordingFor(s.playback, d.label) : undefined);
const anyPlaying = (s: DeckState) => !!s.playback?.some((r) => r.playing);

// Playback: lit while the synth's channel plays its recording. It doesn't touch the H12, so it works whatever the
// H12 is doing.
function playbackKey(d: DeckDevice, r: Recording): KeyView {
  const hint = r.playing ? `the Wing plays its recording (${r.from}); press for the synth` : `press to hear its recording (${r.from}) on the Wing`;
  return { kind: "playback", label: "Playback", sub: r.playing ? "recording" : "live", hint,
    name: `${d.label} plays its recording`, lit: r.playing, enabled: true };
}

// All: every recorded channel to its recording, or, while any plays, all of them back to live.
function allKey(s: DeckState): KeyView {
  const any = anyPlaying(s);
  const hint = any ? "every channel on the Wing back to its live input" : "every recorded channel on the Wing to its recording";
  return { kind: "playback", label: "All", sub: any ? "→ live" : "→ playback", hint,
    name: any ? "All channels back to live" : "All recordings play", lit: any, enabled: true };
}

const isTr8s = (d: DeckDevice) => d.variants[0]!.target.output === TR8S_OUT;

// Audition drums: lit while the OXI's drums go to the Mac (for the TR-8S Kit Loader) instead of to the TR-8S.
function drumsKey(s: DeckState): KeyView {
  const hint = s.drums ? "the OXI's drums go to the Mac; press for the TR-8S" : "the OXI's drums to the Mac instead of the TR-8S";
  return { kind: "drums", label: "Audition drums", hint, name: "Audition drums", lit: !!s.drums,
    enabled: s.ready && !s.busy && s.drums !== undefined };
}

// The keys for the chosen device, put on `keys`.
function putDeviceKeys(keys: KeyView[], d: DeckDevice, s: DeckState): void {
  if (d.variants.length > 1) variantKeys(d, s).forEach((k, i) => (keys[i] = k));
  else keys[KEYS_HERE] = deviceKeysKey(d, s);
  keys[PEDAL] = pedalKey(s);
  if (d.editor) keys[EDITOR] = editorKey(d);
  if (d.makersApp) keys[MAKERS_APP] = makersAppKey(d);
  syncKeys(d, s).forEach((k, i) => (keys[SYNC_FROM + i] = k));
  if (isTr8s(d)) keys[DRUMS] = drumsKey(s);
  const r = recordingOf(d, s);
  if (r) keys[PLAYBACK] = playbackKey(d, r);
}

// The keys for DAW: where a device's are.
function putDawKeys(keys: KeyView[], s: DeckState): void {
  keys[KEYS_HERE] = keysKey({ what: DAW, brand: "reaper", plays: s.off }, s);
  keys[EDITOR] = reaperKey;
}

export function rightKeys(slots: readonly DeckDevice[], s: DeckState): KeyView[] {
  const keys = blanks();
  const d = chosenDevice(slots, s);
  if (s.playback?.length) keys[ALL] = allKey(s); // there with no synth chosen too
  if (showsDaw(s)) putDawKeys(keys, s);
  if (d) putDeviceKeys(keys, d, s);
  return keys;
}

export function pressLeft(slots: readonly DeckDevice[], s: DeckState, index: number): DeckAction {
  if (index === DAW_KEY) return { kind: "choose", device: DAW };
  const d = index < TOP ? slots[index] : undefined;
  return d ? { kind: "choose", device: d.label } : NONE;
}

// ▼ ▲: on the device the keys play, a switch to the next channel or mode; on another, only where Keys → here goes.
function pressStepOf(i: number, d: DeckDevice, s: DeckState): DeckAction {
  const a = pressStep(i, d, s);
  if (a.kind !== "switch" || ownsActive(d, s.active)) return a;
  const to = d.variants.find((v) => v.target.name === a.target.name && v.channel === a.channel);
  return to ? { kind: "pick", device: d.label, variant: to.label } : NONE;
}

function pressKeysHere(d: DeckDevice, s: DeckState): DeckAction {
  if (ownsActive(d, s.active)) return NONE;
  const to = startOf(d, s);
  return { kind: "switch", target: to.target, channel: to.channel };
}

const pressDrums = (s: DeckState): DeckAction => (s.drums === undefined ? NONE : { kind: "drums", on: !s.drums });

// The sync modes, and Audition drums after the TR-8S's.
const pressRow2 = (d: DeckDevice, s: DeckState, index: number): DeckAction =>
  (index === DRUMS && isTr8s(d) ? pressDrums(s) : pressSync(index - SYNC_FROM, d.sync));

function pressFor(d: DeckDevice, s: DeckState, index: number): DeckAction {
  if (index === KEYS_HERE) return pressKeysHere(d, s);
  if (index < STEPS) return d.variants.length > 1 ? pressStepOf(index, d, s) : NONE;
  if (index === PEDAL) return { kind: "pad" };
  return index >= SYNC_FROM && index < TOP ? pressRow2(d, s, index) : NONE;
}

// Keys → here on DAW's page: the keys off every synth.
const pressDaw = (s: DeckState, index: number): DeckAction => (index === KEYS_HERE && !s.off ? { kind: "off" } : NONE);

// The Wing's keys, which don't wait for the H12.
function pressPlayback(d: DeckDevice | undefined, s: DeckState, index: number): DeckAction | undefined {
  const r = index === PLAYBACK ? recordingOf(d, s) : undefined;
  if (r) return { kind: "playback", channel: r.channel, on: !r.playing };
  return index === ALL && s.playback?.length ? { kind: "playback", channel: null, on: !anyPlaying(s) } : undefined;
}

export function pressRight(slots: readonly DeckDevice[], s: DeckState, index: number): DeckAction {
  const d = chosenDevice(slots, s);
  const playback = pressPlayback(d, s, index);
  if (playback) return playback;
  const opens = appOn(d, s, index);
  if (opens) return { kind: "editor", editor: opens };
  if (!pressable(s, index)) return NONE;
  if (showsDaw(s)) return pressDaw(s, index);
  return d ? pressFor(d, s, index) : NONE;
}

const EMPTY: StripTile = { big: "", tone: "dim" };

// What the chosen synth's channel on the Wing hears: the synth, or its recording.
function wingTile(slots: readonly DeckDevice[], s: DeckState): StripTile {
  const r = recordingOf(chosenDevice(slots, s), s);
  if (!r) return EMPTY;
  return r.playing ? { top: "Wing", big: "Playback", bottom: r.from, tone: "warn" } : { top: "Wing", big: "Live", tone: "plain" };
}

// Reaper, only when the last switch didn't take there: the Wing has switched, but the tracks haven't.
const REAPER_PROBLEMS: Partial<Record<LanesOutcome, StripTile>> = {
  "no-answer": { top: "Reaper", big: "No answer", bottom: "web remote", tone: "warn" },
  "not-run": { top: "Reaper", big: "No script", bottom: "action ID", tone: "warn" },
  "no-tracks": { top: "Reaper", big: "No tracks", bottom: "with lanes", tone: "warn" },
  problem: { top: "Reaper", big: "Problem", tone: "warn" },
};
const reaperTile = (s: DeckState): StripTile => (s.reaper && REAPER_PROBLEMS[s.reaper]) || EMPTY;

// Audition drums, whichever synth is chosen: the TR-8S gets nothing from the OXI until it's off.
const drumsTile = (s: DeckState): StripTile =>
  (s.drums ? { top: "OXI drums", big: "To Mac", bottom: "not TR-8S", tone: "warn" } : EMPTY);

// The strips: on the left, with the synths, what the keys play, its sync mode and the H12; on the right, what the
// chosen synth's channel on the Wing hears, Reaper if the last switch went wrong there, and Audition drums while it's on.
export const pairTiles = (slots: readonly DeckDevice[], s: DeckState, h12: StripTile): Record<DeckRole, StripTile[]> =>
  ({ left: stripTiles(slots, s, h12), right: [wingTile(slots, s), reaperTile(s), drumsTile(s)] });

export const pairKeys = (slots: readonly DeckDevice[], s: DeckState): Record<DeckRole, KeyView[]> =>
  ({ left: leftKeys(slots, s), right: rightKeys(slots, s) });

export const pressPair = (role: DeckRole, slots: readonly DeckDevice[], s: DeckState, index: number): DeckAction =>
  (role === "left" ? pressLeft(slots, s, index) : pressRight(slots, s, index));
