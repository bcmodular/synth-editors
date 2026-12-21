// The editor's session: the patch being edited (a slot of the open set, or the unslotted buffer), kept in step with
// the JV's temporary patch, with undo. Edits update the patch and go to the JV as DT1s (coalesced per address, so a
// drag sends at most one per frame); DT1s from the JV (eg. an edit on its panel) update the patch. The whole patch
// can be read from the JV or sent to it. The state rules are plain functions in sessionState.ts; what goes to the
// JV is in useJvSender.ts; slot and set actions are in useSetEdits.ts.

import { useCallback, useEffect, useRef, useState } from "react";
import { patchLabel, type Bank } from "../core/banks";
import {
  applyDt1, bufferToPatch, emptyPatch, nameBytes, PATCH_BLOCKS, patchName, paramDt1, setParam, setPatchName, type Patch,
} from "../core/patch";
import type { ParamDef } from "../core/params";
import { dt1, parseDt1 } from "../core/sysex";
import { choosesPatch } from "../core/system";
import { readPatch } from "../link/readPatch";
import { choosePatch } from "../link/choosePatch";
import type { JvLink } from "../link/useJvLink";
import { demoPatch } from "./demoPatch";
import * as rules from "./sessionState";
import type { SessionState } from "./sessionState";
import { useJvSender, type JvSender } from "./useJvSender";
import { persistSession, restoreSession } from "./sessionPersist";
import { useLatest, type Latest } from "@synth-editors/ui";
import { useSetEdits, type SessionCore } from "./useSetEdits";
import { useUndo } from "./useUndo";

type Store = Latest<SessionState>;

// DT1s that arrive outside a read update the patch (not an undo step: the JV's panel isn't ours to take back). Not
// during an audition: the JV holds the auditioned patch then, and what it sends belongs to that, not to the patch
// being edited (which goes back to the JV on release).
function useIncomingEdits(link: JvLink, busy: boolean, { store, sender: { holds }, previewing }: SessionCore) {
  useEffect(() => link.subscribe((msg) => {
    const dt = busy || previewing.current ? undefined : parseDt1(msg);
    const cur = rules.currentPatch(store.ref.current);
    if (!dt?.checksumOk || !cur) return;
    const next = applyDt1(cur, dt.addr, dt.data);
    if (next === cur) return; // not the temporary patch (eg. the System block)
    holds(next);
    store.commit(rules.replaceCurrent(store.ref.current, next));
  }), [link.subscribe, busy, store, holds, previewing]);
}

// Reading from the JV, remembering whether the last patch read failed. `guard` marks a run of reads and sends (a bank
// load) as busy, so DT1s the JV sends meanwhile aren't taken as edits or patch choices; reads within it nest. `read`
// resolves to the patch, or undefined when the read didn't complete (or offline).
function useReadFromJv(link: JvLink, offline: boolean, setBusy: (b: boolean) => void) {
  const [readFailed, setReadFailed] = useState(false);
  const reading = useRef(0); // runs in progress: as busy, but current inside MIDI handlers
  const guard = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    reading.current++;
    setBusy(true);
    try {
      return await fn();
    } finally {
      reading.current--;
      if (reading.current === 0) setBusy(false);
    }
  }, [setBusy]);
  const read = useCallback(() => guard(async (): Promise<Patch | undefined> => {
    if (offline) return undefined;
    const buffer = emptyPatch();
    const ok = await readPatch(link, buffer, () => {});
    const patch = ok ? bufferToPatch(buffer) : undefined;
    setReadFailed(!patch);
    link.note(patch ? `read "${patchName(patch)}"` : "read incomplete");
    return patch;
  }), [guard, link, offline]);
  return { read, readFailed, reading, guard };
}

// Edits to the active patch: each is an undo step (merged while a drag or a run of CCs goes on) and a DT1.
function usePatchEdits({ store, sender, undo, previewing }: SessionCore, device: number) {
  const { remember } = undo;
  const { sendEdit } = sender;
  const edit = useCallback((fn: (p: Patch) => Patch, key: string, msg: number[], label: string) => {
    const result = previewing.current ? null : rules.editCurrent(store.ref.current, fn); // auditioning: read only
    if (!result) return;
    remember(label, key);
    store.commit(result.session);
    sendEdit(result.patch, key, msg);
  }, [previewing, remember, sendEdit, store]);

  const setValue = useCallback((p: ParamDef, value: number, tone = 0) => {
    const label = p.block === "tone" ? `${p.name} (tone ${tone + 1})` : p.name;
    edit((cur) => setParam(cur, p, value, tone), `${p.id}/${tone}`, paramDt1(p, value, tone, device), label);
  }, [edit, device]);

  // The name's 12 bytes go as one DT1 at the start of Patch Common.
  const setName = useCallback((name: string) =>
    edit((cur) => setPatchName(cur, name), "name", dt1(PATCH_BLOCKS[0]!.addr, nameBytes(name), device), "Rename patch"),
  [edit, device]);

  return { setValue, setName };
}

// Reads and writes of the whole patch: SYNC FROM / TO JV, the patch library, and the quiet re-read after a change the
// JV may answer with values of its own.
interface Reader {
  offline: boolean; // demo mode: nothing goes to the JV
  read: () => Promise<Patch | undefined>;
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
}

function useSync(link: JvLink, core: SessionCore, { offline, read, guard }: Reader, onError: (msg: string) => void) {
  const { store, sender, undo } = core;
  const { holds, sendWhole } = sender;
  const { remember } = undo;
  // Resolves to the patch read, or undefined if the read didn't complete.
  const loadRead = useCallback(async (label: string) => {
    const patch = await read();
    if (!patch) return undefined;
    holds(patch);
    remember(label);
    store.commit(rules.loadBuffer(store.ref.current, patch, null));
    return patch;
  }, [holds, read, remember, store]);

  const syncFromJv = useCallback(() => loadRead("Sync from JV"), [loadRead]);

  const resync = useCallback(async () => {
    const patch = await read();
    if (!patch) return;
    holds(patch);
    store.commit(rules.replaceCurrent(store.ref.current, patch));
  }, [holds, read, store]);

  const syncToJv = useCallback(async () => {
    const cur = rules.currentPatch(store.ref.current);
    if (cur) await sendWhole(cur);
  }, [sendWhole, store]);

  // The patch is chosen on the JV (link/choosePatch.ts) and read in only once the JV says it holds it, so what's read is
  // only ever the patch asked for. Resolves to the patch, or undefined (with an error shown).
  const loadFromBank = useCallback((bank: Bank, number: number) => guard(async () => {
    const problem = offline ? null : await choosePatch(link, bank, number);
    if (problem) return void onError(problem);
    return loadRead(`Load ${patchLabel(bank, number)}`);
  }), [guard, link, loadRead, offline, onError]);

  return { syncFromJv, resync, syncToJv, loadFromBank, loadRead };
}

const isPatchChoice = (msg: number[]) => {
  const dt = parseDt1(msg);
  return Boolean(dt?.checksumOk && choosesPatch(dt));
};

const PANEL_SETTLE_MS = 250; // stepping through patches on the JV sends one message per step: read once it settles

// A patch chosen on the JV's own panel (core/system.ts) is read in as the buffer, an undo step like a bank load. Not
// during an audition, nor during a read: the JV says the same when the patch library's program change reaches it.
function usePanelPatchChoice(link: JvLink, previewing: { current: boolean }, reading: { current: number },
  loadRead: (label: string) => Promise<unknown>) {
  const latest = useRef(loadRead); // the effect stays put across renders, so a re-render can't cancel the wait
  latest.current = loadRead;
  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const off = link.subscribe((msg) => {
      const ignore = previewing.current || reading.current > 0;
      if (ignore || !isPatchChoice(msg)) return;
      clearTimeout(timer);
      timer = setTimeout(() => void latest.current("Patch chosen on the JV"), PANEL_SETTLE_MS);
    });
    return () => {
      clearTimeout(timer);
      off();
    };
  }, [link.subscribe, previewing, reading]);
}

// The session survives quitting (sessionPersist.ts): saved shortly after each change, and on unload. Demo mode starts
// from its own patch and keeps nothing.
function usePersistedSession(offline: boolean): Store {
  const store = useLatest<SessionState>(() =>
    (offline ? rules.loadBuffer(rules.freshSession(), demoPatch(), null) : restoreSession()));
  const { state, ref } = store;
  useEffect(() => {
    if (offline) return;
    const t = setTimeout(() => persistSession(state), 400);
    return () => clearTimeout(t);
  }, [state, offline]);
  useEffect(() => {
    if (offline) return;
    const flush = () => persistSession(ref.current); // quitting inside the debounce must not lose the last edits
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, [ref, offline]);
  return store;
}

// In demo mode nothing is sent: the editor works on its own patch without touching a JV.
export function useJvSession(link: JvLink, { demo, onError }: { demo: boolean; onError: (msg: string) => void }) {
  const offline = demo;
  const store = usePersistedSession(offline);
  const [busy, setBusy] = useState(false);
  const previewing = useRef(false);
  const sender = useJvSender(link, offline);
  const undo = useUndo({ session: store, sendPatch: sender.sendPatch, previewing, onError });
  const { read, readFailed, reading, guard } = useReadFromJv(link, offline, setBusy);
  const core: SessionCore = { store, sender, undo, previewing };
  useIncomingEdits(link, busy, core);
  const edits = usePatchEdits(core, link.device);
  const { loadRead, ...sync } = useSync(link, core, { offline, read, guard }, onError);
  usePanelPatchChoice(link, previewing, reading, loadRead);
  const setEdits = useSetEdits(core);
  const { state } = store;
  const patchNow = useCallback(() => rules.currentPatch(store.ref.current), [store.ref]);

  return {
    state,
    patch: setEdits.shown?.patch ?? rules.currentPatch(state), // what the editor shows
    activePatch: rules.currentPatch(state), // the slot's or buffer's patch, whatever is being auditioned
    patchNow, // the active patch as it is this moment, ahead of the next render
    currentName: rules.currentName(state),
    busy,
    offline, // demo mode: nothing goes to the JV
    guard, // runs reads and writes with the editor marked busy
    readFailed, // the last read from the JV didn't complete
    sendParam: sender.sendParam, // to the JV only, the patch unchanged (eg. solo)
    undo: undo.undo,
    redo: undo.redo,
    undoLabel: undo.undoLabel, // the step undo would take back; null = nothing to undo
    redoLabel: undo.redoLabel,
    rememberFile: undo.rememberFile, // a library file step, once done
    ...edits,
    ...sync,
    ...setEdits,
  };
}

export type JvSession = ReturnType<typeof useJvSession>;
