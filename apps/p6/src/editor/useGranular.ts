// The granular side (docs/p6-design.md › Granular): keeps granularState, sends the whole patch when the P-6 appears
// and every value that changes after that as a CC, and remembers the session (patch, slots, set file) between launches.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ccMessage, changedIds, cleanPatch, initPatch, patchMessages, type Patch } from "../core/patch";
import { emptySlots, setFromJson, setToJson, type Slots } from "../core/patchSet";
import { paramById, PARAMS } from "../core/params";
import { files } from "../files";
import type { P6Link } from "../link/useP6Link";
import * as G from "./granularState";
import { createSendQueue } from "./sendQueue";

const SESSION_KEY = "p6.granular";

interface Saved {
  patch: Patch;
  slots: Slots;
  setFile: string | null;
  setName: string;
}

function loadSession(): G.GranularState {
  const s = G.initialState(initPatch());
  try {
    const raw = JSON.parse(localStorage.getItem(SESSION_KEY) ?? "null") as Saved | null;
    if (!raw) return s;
    const slots = setFromJson(setToJson(raw.slots ?? emptySlots())); // cleaned
    return { ...s, patch: cleanPatch(raw.patch), slots, setFile: raw.setFile ?? null, setName: raw.setName || s.setName };
  } catch {
    return s;
  }
}

const baseName = (p: string) => p.split(/[\\/]/).pop()!.replace(/\.p6set$/i, "");

// The app is the P-6's only source of granular settings (nothing comes back), so the whole patch goes out whenever
// the P-6 appears: at launch, when it's plugged in again, and when the port or channel changes.
function useSendOnConnect(link: P6Link, sendAll: () => void) {
  const latest = useRef(sendAll);
  latest.current = sendAll;
  const key = link.connected ? `${link.outName}/${link.channel}` : null;
  useEffect(() => {
    if (key) latest.current();
  }, [key]);
}

export function useGranular(link: P6Link) {
  const [state, setState] = useState(loadSession);
  const [status, setStatus] = useState("");
  const sent = useRef<Patch>(state.patch); // what the P-6 is believed to hold
  const send = useRef(link.send);
  send.current = link.send;
  const queue = useMemo(() => createSendQueue((m, l) => send.current(m, l)), []);
  const channel = link.channel;

  // Send what changed since the last send.
  useEffect(() => {
    for (const id of changedIds(sent.current, state.patch)) {
      const p = paramById(id);
      queue.edit(String(p.cc), ccMessage(channel, p.cc, state.patch[id]!), p.label);
    }
    sent.current = state.patch;
  }, [state.patch, channel, queue]);

  useEffect(() => {
    const saved: Saved = { patch: state.patch, slots: state.slots, setFile: state.setFile, setName: state.setName };
    localStorage.setItem(SESSION_KEY, JSON.stringify(saved));
  }, [state.patch, state.slots, state.setFile, state.setName]);

  const sendAll = useCallback(() => {
    queue.bulk(patchMessages(state.patch, channel).map((msg, i) => ({ msg, label: PARAMS[i]!.label })));
    sent.current = state.patch;
  }, [state.patch, channel, queue]);

  useSendOnConnect(link, sendAll);

  // Holding a slot in AUDITION plays it; letting go puts the live patch back.
  // (The held patch is kept outside the state updaters, which React may run twice.)
  const held = useRef<Patch | null>(null);
  const current = useRef(state);
  current.current = state;
  const audition = useCallback((i: number, down: boolean) => {
    if (down) {
      const slot = current.current.slots[i];
      if (!slot || held.current) return;
      held.current = current.current.patch;
      setState((s) => ({ ...s, patch: { ...slot.patch } }));
      return;
    }
    const back = held.current;
    held.current = null;
    if (back) setState((s) => ({ ...s, patch: back }));
  }, []);

  const io = useSetFiles(state, setState, setStatus);

  return {
    state, status, sendAll, audition, ...io,
    setParam: (id: string, v: number) => setState((s) => G.setParam(s, id, v)),
    init: () => setState((s) => ({ ...s, patch: initPatch(), morph: null })),
    clickSlot: (i: number) => setState((s) => G.clickSlot(s, i)),
    renameSlot: (i: number, name: string) => setState((s) => G.renameSlot(s, i, name)),
    setMode: (m: G.Mode) => setState((s) => G.setMode(s, m)),
    toggleMorph: () => setState(G.toggleMorph),
    setMorphAmount: (a: number) => setState((s) => G.morphTo(s, s.morph?.target ?? null, a)),
    activeSlot: G.activeSlot(state),
  };
}

type SetState = (f: (s: G.GranularState) => G.GranularState) => void;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

async function saveSlots(state: G.GranularState, asNew: boolean): Promise<string | null> {
  const f = files();
  if (!f) throw new Error("Saving needs the desktop app");
  return f.saveJson(asNew ? null : state.setFile, state.setName, setToJson(state.slots));
}

async function openSlots(): Promise<{ path: string; slots: Slots } | null> {
  const r = await files()?.openJson();
  return r ? { path: r.path, slots: setFromJson(r.text) } : null;
}

// New, open, save and save-as for the set file.
function useSetFiles(state: G.GranularState, setState: SetState, setStatus: (s: string) => void) {
  const save = (asNew: boolean) =>
    saveSlots(state, asNew).then((path) => {
      if (!path) return;
      setState((s) => ({ ...s, setFile: path, setName: baseName(path) }));
      setStatus(`Saved ${baseName(path)}`);
    }, (e: unknown) => setStatus(message(e)));
  const open = () =>
    openSlots().then((r) => {
      if (!r) return;
      setState((s) => ({ ...s, slots: r.slots, setFile: r.path, setName: baseName(r.path) }));
      setStatus(`Opened ${baseName(r.path)}`);
    }, (e: unknown) => setStatus(message(e)));
  return {
    newSet: () => setState((s) => ({ ...s, slots: emptySlots(), setFile: null, setName: "Untitled set" })),
    openSet: open,
    saveSet: () => save(false),
    saveSetAs: () => save(true),
  };
}

export type Granular = ReturnType<typeof useGranular>;
