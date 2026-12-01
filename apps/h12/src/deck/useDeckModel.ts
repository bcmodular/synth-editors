// The 15 keys (core/deckLayout.ts) and the strip beside them (core/deckStrip.ts) over the app's target switching and sync modes: what each key shows now, and a
// press that does what the key says. The on-screen grid and the AJAZZ deck (deck/useDeck.ts) both use this, so a
// press on either does the same thing and both always show the H12 as read back.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  activeDevice, deckKeys, offDeck, parseDeck, pressKey, type DeckAction, type DeckDevice, type DeckState, type Row3,
} from "../core/deckLayout";
import { h12Tile, stripTiles } from "../core/deckStrip";
import deckJson from "../deck.json";
import type { Sync } from "../sync/useSync";
import type { Targets } from "../targets/useTargets";

function run(a: DeckAction, t: Targets, s: Sync, setRow3: (r: Row3) => void): void {
  if (a.kind === "switch") void t.switchTo(a.target, a.channel);
  else if (a.kind === "off") void t.switchOff();
  else if (a.kind === "sync") s.setDeviceMode(a.device, a.mode);
  else if (a.kind === "row3") setRow3(a.row3);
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

const stateOf = (t: Targets, s: Sync, row3: Row3): DeckState =>
  ({ ready: t.ready, busy: !!t.busy || !!s.busy, active: t.active, off: t.off, sync: s.state, row3 });

export function useDeckModel(t: Targets, s: Sync) {
  const parsed = useMemo(() => parseDeck(deckJson, t.targets), [t.targets]);
  const slots: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
  const [row3, setRow3] = useState<Row3>("variants");
  const state = stateOf(t, s, row3);

  // A new device starts on its variants.
  const device = activeDevice(slots, state)?.label;
  useEffect(() => setRow3("variants"), [device]);

  const [pending, setPending] = usePending(state.busy);
  const press = useCallback((index: number) => {
    const a = pressKey(slots, state, index);
    if (WRITES.has(a.kind)) setPending(index);
    run(a, t, s, setRow3);
  }, [slots, state, t, s, setPending]);
  const keys = deckKeys(slots, state).map((k, i) => (i === pending ? { ...k, pending: true } : k));
  const strip = stripTiles(slots, state, h12Tile({ problem: t.readProblem, ready: t.ready, busy: state.busy }));
  return { keys, strip, ready: state.ready, press, offDeck: offDeck(slots, t.targets),
    problems: "problems" in parsed ? parsed.problems : [] };
}

export type DeckModel = ReturnType<typeof useDeckModel>;
