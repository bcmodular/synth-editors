// The keys (core/deckLayout.ts, or core/deckPair.ts with two decks) and the strips beside them (core/deckStrip.ts)
// over the app's target switching, sync modes and pedal CC: what each deck shows now, and a press that does what the
// key says. The pedal key turns a deck into a number pad for the CC (core/deckPad.ts) until Set or Cancel: the one
// deck, or the right one of two. With two decks, choosing a synth on the left only changes what the right one shows;
// its Keys → here routes the keys, its Editor key opens the synth's editor on the editor screen
// (mainProcess.ts), and its Playback keys switch channels on the Wing to their recordings (playback/usePlayback.ts). The window's Deck tab and the AJAZZ decks (deck/useDeck.ts) both use this, so a press on either
// does the same thing and both show the H12 as read back.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  activeDevice, deckKeys, offDeck, parseDeck, pressKey, type DeckAction, type DeckDevice, type DeckState, type KeyView,
  type Row3,
} from "../core/deckLayout";
import { pairKeys, pairTiles, pressPair } from "../core/deckPair";
import { padKeys, padTiles, pressPad, type PadAction, type PadState } from "../core/deckPad";
import { h12Tile, stripTiles, type StripTile } from "../core/deckStrip";
import deckJson from "../deck.json";
import { mainProcess, type FaceRole } from "../mainProcess";
import { useLastVariants } from "./useLastVariants";
import type { Playback } from "../playback/usePlayback";
import type { Sync } from "../sync/useSync";
import type { Targets } from "../targets/useTargets";

// What the deck's presses change besides the H12: which way row 3 is flipped, the number pad, the synth chosen on
// the left deck, and the variant Keys → here goes to.
interface Local {
  setRow3: (r: Row3) => void;
  setDraft: (d: string | undefined) => void;
  choose: (device: string) => void;
  pick: (device: string, variant: string) => void;
  playback: (channel: number | null, on: boolean) => void;
}

function openEditor(editor: string): void {
  void mainProcess()?.openEditor(editor).catch(() => undefined); // it says what went wrong in its terminal
}

// A press that changes only the app.
function runLocal(a: DeckAction, local: Local): void {
  if (a.kind === "row3") local.setRow3(a.row3);
  else if (a.kind === "pad") local.setDraft("");
  else if (a.kind === "choose") local.choose(a.device);
  else if (a.kind === "pick") local.pick(a.device, a.variant);
  else if (a.kind === "editor") openEditor(a.editor);
  else if (a.kind === "playback") local.playback(a.channel, a.on);
}

// A press that writes to the H12.
function write(a: DeckAction, t: Targets, s: Sync): void {
  if (a.kind === "switch") void t.switchTo(a.target, a.channel);
  else if (a.kind === "off") void t.switchOff();
  else if (a.kind === "sync") s.setDeviceMode(a.device, a.mode);
}

const WRITES: ReadonlySet<DeckAction["kind"]> = new Set(["switch", "off", "sync"]);

function run(a: DeckAction, t: Targets, s: Sync, local: Local): void {
  if (WRITES.has(a.kind)) write(a, t, s);
  else runLocal(a, local);
}

// The key pressed for a write ("left:3"), until the write is done: it shows as pending, as the H12 takes a moment.
// Cleared when the write ends, or soon if none starts (already on: nothing to write).
function usePending(busy: boolean) {
  const [pending, setPending] = useState<string>();
  const started = useRef(false);
  useEffect(() => {
    if (busy) started.current = true;
    else if (started.current) {
      started.current = false;
      setPending(undefined);
    }
  }, [busy]);
  useEffect(() => {
    if (pending === undefined) return;
    const t = setTimeout(() => { if (!started.current) setPending(undefined); }, 400);
    return () => clearTimeout(t);
  }, [pending]);
  return [pending, setPending] as const;
}

const stateOf = (t: Targets, s: Sync, row3: Row3): DeckState => ({ ready: t.ready, busy: !!t.busy || !!s.busy,
  active: t.active, off: t.off, sync: s.state, row3, pedalCc: t.pedalCc });

// What a press on the number pad leads to: a new number, the pad closed, or the CC set (and the pad closed).
function after(a: PadAction, setDraft: (d: string | undefined) => void, setCc: (cc: number) => void) {
  if (a.kind === "none") return;
  setDraft(a.kind === "draft" ? a.draft : undefined);
  if (a.kind === "set") setCc(a.cc);
}

// The number pad, open while `draft` is a string: its keys, its strip, and a press on it.
function usePad(t: Targets, state: DeckState) {
  const [draft, setDraft] = useState<string>();
  const pad: PadState | undefined = draft === undefined ? undefined
    : { draft, current: t.pedalCc, ready: state.ready && !state.busy };
  const press = useCallback((index: number) => {
    if (pad) after(pressPad(pad, index), setDraft, t.setPedalCc);
  }, [pad, t]);
  return { pad, setDraft, press };
}

// What one deck shows.
export interface DeckFace {
  role: FaceRole;
  keys: KeyView[];
  strip: StripTile[];
}

const marked = (keys: KeyView[], role: FaceRole, pending: string | undefined) =>
  keys.map((k, i) => (`${role}:${i}` === pending ? { ...k, pending: true } : k));

interface Faces {
  slots: readonly DeckDevice[];
  state: DeckState;
  pad: PadState | undefined;
  pending: string | undefined;
  h12: StripTile;
}

function singleFace(f: Faces): DeckFace[] {
  if (f.pad) return [{ role: "single", keys: padKeys(f.pad), strip: padTiles(f.pad, f.h12) }];
  return [{ role: "single", keys: marked(deckKeys(f.slots, f.state), "single", f.pending),
    strip: stripTiles(f.slots, f.state, f.h12) }];
}

// Two decks: the pad, when open, takes the right one.
function pairFaces(f: Faces): DeckFace[] {
  const keys = pairKeys(f.slots, f.state);
  const tiles = pairTiles(f.slots, f.state, f.h12);
  const right: DeckFace = f.pad ? { role: "right", keys: padKeys(f.pad), strip: padTiles(f.pad, f.h12) }
    : { role: "right", keys: marked(keys.right, "right", f.pending), strip: tiles.right };
  return [{ role: "left", keys: marked(keys.left, "left", f.pending), strip: tiles.left }, right];
}

// The action for a press on a deck (or its picture in the window).
const actionOf = (role: FaceRole, slots: readonly DeckDevice[], s: DeckState, index: number): DeckAction =>
  (role === "single" ? pressKey(slots, s, index) : pressPair(role, slots, s, index));

// `pair`: two decks are connected, left and right; else one deck's layout.
const NO_WING: Playback = { recordings: undefined, set: () => undefined };

export function useDeckModel(t: Targets, s: Sync, pair = false, wing: Playback = NO_WING) {
  const parsed = useMemo(() => parseDeck(deckJson, t.targets), [t.targets]);
  const slots: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
  const [row3, setRow3] = useState<Row3>("variants");
  const [chosen, choose] = useState<string>();
  const read = stateOf(t, s, row3);
  const { last, pick } = useLastVariants(slots, read);
  const state: DeckState = { ...read, last, chosen, playback: wing.recordings };
  const pad = usePad(t, state);

  // A new device starts on its variants.
  const device = activeDevice(slots, state);
  useEffect(() => setRow3("variants"), [device?.label]);

  const [pending, setPending] = usePending(state.busy);
  const press = useCallback((role: FaceRole, index: number) => {
    // The pad takes the deck it's on; a press on the left deck closes it and goes ahead.
    if (pad.pad && role !== "left") return pad.press(index);
    pad.setDraft(undefined);
    const a = actionOf(role, slots, state, index);
    if (WRITES.has(a.kind)) setPending(`${role}:${index}`);
    run(a, t, s, { setRow3, setDraft: pad.setDraft, choose, pick, playback: wing.set });
  }, [slots, state, t, s, setPending, pad, pick, wing]);

  const h12 = h12Tile({ problem: t.readProblem, ready: t.ready, busy: state.busy });
  const facts: Faces = { slots, state, pad: pad.pad, pending, h12 };
  const faces = pair ? pairFaces(facts) : singleFace(facts);
  return { faces, padOpen: !!pad.pad, ready: state.ready, press, offDeck: offDeck(slots, t.targets),
    problems: "problems" in parsed ? parsed.problems : [] };
}

export type DeckModel = ReturnType<typeof useDeckModel>;
