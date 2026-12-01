// The 15 keys (core/deckLayout.ts) and the strip beside them (core/deckStrip.ts) over the app's target switching,
// sync modes and pedal CC: what each key shows now, and a press that does what the key says. The pedal key turns the
// keys into a number pad for the CC (core/deckPad.ts) until Set or Cancel. The window's Deck tab and the AJAZZ deck
// (deck/useDeck.ts) both use this, so a press on either does the same thing and both show the H12 as read back.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  activeDevice, deckKeys, offDeck, parseDeck, pressKey, type DeckAction, type DeckDevice, type DeckState, type KeyView,
  type Row3,
} from "../core/deckLayout";
import { padKeys, padTiles, pressPad, type PadAction, type PadState } from "../core/deckPad";
import { h12Tile, stripTiles, type StripTile } from "../core/deckStrip";
import deckJson from "../deck.json";
import { useLastVariants } from "./useLastVariants";
import type { Sync } from "../sync/useSync";
import type { Targets } from "../targets/useTargets";

// What the deck's presses change besides the H12: which way row 3 is flipped, and the number pad.
interface Local {
  setRow3: (r: Row3) => void;
  setDraft: (d: string | undefined) => void;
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

// The key pressed for a write, until the write is done: it shows as pending, as the H12 takes a moment. Cleared when
// the write ends, or soon if none starts (already on: nothing to write).
function usePending(busy: boolean) {
  const [pending, setPending] = useState<number>();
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

export interface DeckView {
  keys: KeyView[];
  strip: StripTile[];
}

export function useDeckModel(t: Targets, s: Sync) {
  const parsed = useMemo(() => parseDeck(deckJson, t.targets), [t.targets]);
  const slots: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
  const [row3, setRow3] = useState<Row3>("variants");
  const read = stateOf(t, s, row3);
  const state: DeckState = { ...read, last: useLastVariants(slots, read) };
  const pad = usePad(t, state);

  // A new device starts on its variants.
  const device = activeDevice(slots, state)?.label;
  useEffect(() => setRow3("variants"), [device]);

  const [pending, setPending] = usePending(state.busy);
  const press = useCallback((index: number) => {
    if (pad.pad) return pad.press(index);
    const a = pressKey(slots, state, index);
    if (WRITES.has(a.kind)) setPending(index);
    run(a, t, s, { setRow3, setDraft: pad.setDraft });
  }, [slots, state, t, s, setPending, pad]);

  const h12 = h12Tile({ problem: t.readProblem, ready: t.ready, busy: state.busy });
  const view: DeckView = pad.pad ? { keys: padKeys(pad.pad), strip: padTiles(pad.pad, h12) }
    : { keys: deckKeys(slots, state).map((k, i) => (i === pending ? { ...k, pending: true } : k)),
      strip: stripTiles(slots, state, h12) };
  return { ...view, padOpen: !!pad.pad, ready: state.ready, press, offDeck: offDeck(slots, t.targets),
    problems: "problems" in parsed ? parsed.problems : [] };
}

export type DeckModel = ReturnType<typeof useDeckModel>;
