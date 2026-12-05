// The keys (core/deckLayout.ts, or core/deckPair.ts with two decks) and the strips beside them (core/deckStrip.ts)
// over the app's target switching, sync modes and pedal CC: what each deck shows now, and a press that does what the
// key says. The pedal key turns a deck into a number pad for the CC (core/deckPad.ts) until Set or Cancel: the one
// deck, or the right one of two. A synth with an editor gets it opened on the editor screen when it's chosen
// (mainProcess.ts). The window's Deck tab and the AJAZZ decks (deck/useDeck.ts) both use this, so a press on either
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
import type { Sync } from "../sync/useSync";
import type { Targets } from "../targets/useTargets";

// What the deck's presses change besides the H12: which way row 3 is flipped, and the number pad.
interface Local {
  setRow3: (r: Row3) => void;
  setDraft: (d: string | undefined) => void;
}

// The device a switch goes to.
const deviceOf = (slots: readonly DeckDevice[], a: DeckAction) =>
  (a.kind === "switch" ? slots.find((d) => d.variants.some((v) => v.target.name === a.target.name)) : undefined);

// The editor to open for a press: the one asked for, or that of a synth chosen in place of another.
function editorFor(a: DeckAction, slots: readonly DeckDevice[], now: DeckDevice | undefined): string | undefined {
  if (a.kind === "editor") return a.editor;
  const to = deviceOf(slots, a);
  return to && to !== now ? to.editor : undefined;
}

function openEditor(editor: string | undefined): void {
  if (editor) void mainProcess()?.openEditor(editor).catch(() => undefined); // it says what went wrong in its terminal
}

// A press that writes to the H12.
function write(a: DeckAction, t: Targets, s: Sync): void {
  if (a.kind === "switch") void t.switchTo(a.target, a.channel);
  else if (a.kind === "off") void t.switchOff();
  else if (a.kind === "sync") s.setDeviceMode(a.device, a.mode);
}

function run(a: DeckAction, t: Targets, s: Sync, local: Local): void {
  if (a.kind === "row3") local.setRow3(a.row3);
  else if (a.kind === "pad") local.setDraft("");
  else write(a, t, s);
}

const WRITES: ReadonlySet<DeckAction["kind"]> = new Set(["switch", "off", "sync"]);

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
export function useDeckModel(t: Targets, s: Sync, pair = false) {
  const parsed = useMemo(() => parseDeck(deckJson, t.targets), [t.targets]);
  const slots: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
  const [row3, setRow3] = useState<Row3>("variants");
  const read = stateOf(t, s, row3);
  const state: DeckState = { ...read, last: useLastVariants(slots, read) };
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
    openEditor(editorFor(a, slots, device));
    run(a, t, s, { setRow3, setDraft: pad.setDraft });
  }, [slots, state, device, t, s, setPending, pad]);

  const h12 = h12Tile({ problem: t.readProblem, ready: t.ready, busy: state.busy });
  const facts: Faces = { slots, state, pad: pad.pad, pending, h12 };
  const faces = pair ? pairFaces(facts) : singleFace(facts);
  return { faces, padOpen: !!pad.pad, ready: state.ready, press, offDeck: offDeck(slots, t.targets),
    problems: "problems" in parsed ? parsed.problems : [] };
}

export type DeckModel = ReturnType<typeof useDeckModel>;
