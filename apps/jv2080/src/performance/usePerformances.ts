// The performances the editor keeps (core/performance.ts) and the one being worked on, kept across sessions, and
// the JV kept in step with it while the Performance tab is showing: the JV is put in Performance mode and sent the
// whole performance; after that each change goes as the bytes that differ. Leaving the tab puts the JV back in
// Patch mode. A solo is sent to the JV as the other parts switched off, without changing the performance.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  newPerformance, performanceDiff, performanceDt1s, setPart, type Performance,
} from "../core/performance";
import { performanceFrom, performanceToJson } from "../core/performanceFile";
import { PRESET_NAMES } from "../core/presetNames";
import { demoPatch } from "../editor/demoPatch";
import { mergeFor } from "../editor/undoGesture";
import { createEditQueue, undoHistory as history, useLatest } from "@synth-editors/ui";
import { sendPaced, sleep } from "../link/readPatch";
import { PATCH_MODE, PERFORMANCE_MODE, setSoundMode } from "../link/soundMode";
import { useJvMode, wrongModeName } from "./useJvMode";
import type { JvLink } from "../link/useJvLink";

const KEY = "jv2080.performance";
const MANY_EDITS = 16; // more changes than this (another performance chosen) and the whole performance is sent, paced
const AFTER_EDITS_MS = 60; // a part's new patch number lands before the patch sent whole after it

// The performance being worked on, the file it came from or was saved to (none yet for a new one), and what that file
// holds, as text: the performance has unsaved changes when it differs.
interface Kept {
  perf: Performance;
  path: string | null;
  saved: string;
}

export const DEFAULT_NAME = "PERFORM 1";
const fresh = (): Performance => newPerformance(DEFAULT_NAME, demoPatch()[0]!, PRESET_NAMES["PR-A"]!.slice(0, 4));
const keptNew = (): Kept => ({ perf: fresh(), path: null, saved: performanceToJson(fresh()) });

function restore(): Kept {
  try {
    const json = JSON.parse(localStorage.getItem(KEY) ?? "null") as Partial<Kept> | null;
    const perf = performanceFrom(json?.perf);
    if (perf) return { perf, path: typeof json?.path === "string" ? json.path : null, saved: String(json?.saved ?? "") };
  } catch {
    // Start afresh.
  }
  return keptNew();
}

function keep(kept: Kept) {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Kept for this session only.
  }
}

type History = history.History<Performance>;
const DEFAULT_LABEL = "performance edit";

// The performance and its file, with the edits that change them, and undo: each edit is a step that keeps the
// performance as it was (the file it came from isn't part of a step, so undoing after a save shows it unsaved). Edits
// in one pointer gesture, or with one label in quick succession, are one step (editor/undoGesture.ts).
function useKept() {
  const { state: kept, ref, commit } = useLatest<Kept>(restore);
  const hist = useLatest<History>(history.emptyHistory);
  const { ref: histRef, commit: commitHist } = hist;
  useEffect(() => {
    const t = setTimeout(() => keep(kept), 300);
    return () => clearTimeout(t);
  }, [kept]);
  useEffect(() => {
    const flush = () => keep(ref.current);
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, [ref]);
  const update = useCallback((fn: (p: Performance) => Performance, label = DEFAULT_LABEL) => {
    const before = ref.current.perf;
    const perf = fn(before);
    if (perf === before) return;
    commitHist(history.record(histRef.current, history.sessionStep(label, before, mergeFor(label))));
    commit({ ...ref.current, perf });
  }, [commit, commitHist, histRef, ref]);
  // Another performance: the steps were for the one before.
  const replace = useCallback((next: Kept) => {
    commitHist(history.emptyHistory);
    commit(next);
  }, [commit, commitHist]);
  // A performance opened from a file, or a new one.
  const open = useCallback((perf: Performance, path: string) =>
    replace({ perf, path, saved: performanceToJson(perf) }), [replace]);
  const startNew = useCallback(() => replace(keptNew()), [replace]);
  const markSaved = useCallback((path: string, saved: Performance) =>
    commit({ ...ref.current, path, saved: performanceToJson(saved) }), [commit, ref]);
  const dirty = useMemo(() => performanceToJson(kept.perf) !== kept.saved, [kept.perf, kept.saved]);

  // The JV follows: the performance it holds is compared with the one put back, and what differs is sent.
  const travel = useCallback((go: typeof history.undo) => {
    const r = go(histRef.current, ref.current.perf);
    if (r?.change.kind !== "session") return;
    commitHist(r.history);
    commit({ ...ref.current, perf: r.change.before });
  }, [commit, commitHist, histRef, ref]);
  const undo = useCallback(() => travel(history.undo), [travel]);
  const redo = useCallback(() => travel(history.redo), [travel]);
  const steps = { undo, redo, undoLabel: history.undoLabel(hist.state), redoLabel: history.redoLabel(hist.state) };
  return { kept, dirty, update, open, startNew, markSaved, ...steps };
}

export interface PerformanceOptions {
  link: JvLink;
  offline: boolean;
  connected: boolean; // the JV's ports are known
  showing: boolean; // the Performance tab is up
  guard: <T>(fn: () => Promise<T>) => Promise<T>;
  onError: (msg: string) => void;
  onLeave: () => void; // back in Patch mode: the patch editor's patch goes to the JV again
}

// What the JV should play: the performance, or with a solo on, only the soloed parts.
const audible = (perf: Performance, solo: ReadonlySet<number>): Performance =>
  (solo.size === 0 ? perf : perf.parts.reduce((p, part, i) => setPart(p, i, { on: part.on && solo.has(i) }), perf));

type Send = JvLink["send"];

// Bulk sends to the JV one after another, and the performance its temporary performance is known to hold.
function useJvSends(send: Send, device: number) {
  const held = useRef<Performance | null>(null);
  const chain = useRef<Promise<unknown>>(Promise.resolve());
  const queue = useMemo(() => createEditQueue((msg) => send(msg, "DT1 performance")), [send]);
  const after = useCallback((fn: () => Promise<unknown>) => (chain.current = chain.current.then(fn)), []);
  const sendWhole = useCallback((perf: Performance) => {
    held.current = perf;
    return after(() => sendPaced({ send }, performanceDt1s(perf, device), "DT1 performance"));
  }, [after, send, device]);
  // The bytes that differ from what the JV holds; a change of nearly everything goes whole.
  const sendChange = useCallback((before: Performance, want: Performance) => {
    const { edits, bulk } = performanceDiff(before, want, device);
    if (edits.length > MANY_EDITS) return void sendWhole(want);
    held.current = want;
    edits.forEach((e) => queue.push(e.key, e.msg));
    if (!bulk.length) return;
    void after(async () => {
      queue.flush();
      await sleep(AFTER_EDITS_MS);
      await sendPaced({ send }, bulk, "DT1 part patch");
    });
  }, [after, device, queue, send, sendWhole]);
  const idle = useCallback(() => chain.current, []);
  return { held, sendWhole, sendChange, idle };
}

// Into Performance mode, then `send` (the whole performance) unless the tab has gone meanwhile.
async function enterMode(link: JvLink, send: () => Promise<unknown>, onError: (msg: string) => void) {
  const changed = await setSoundMode(link, PERFORMANCE_MODE);
  if (!changed) return onError("The JV didn't change to Performance mode.");
  await send();
}

// Back to Patch mode once what's being sent has gone.
async function leaveMode(link: JvLink, idle: () => Promise<unknown>, done: { onLeave: () => void; onError: (msg: string) => void }) {
  await idle();
  const changed = await setSoundMode(link, PATCH_MODE);
  if (changed) done.onLeave();
  else done.onError("The JV didn't change back to Patch mode.");
}

interface ModeDeps {
  link: JvLink;
  active: boolean; // the Performance tab is up, with a JV to follow it
  guard: PerformanceOptions["guard"];
  sendWhole: (perf: Performance) => Promise<unknown>;
  idle: () => Promise<unknown>;
  latest: { current: { want: Performance; onError: (msg: string) => void; onLeave: () => void } };
  onLeft: () => void; // the tab has gone: what the JV held is no longer known
}

// The JV's mode following the tab: into Performance mode with the whole performance when the tab comes up, back to
// Patch mode when it goes. `match` does the same again (the mode was changed on the JV's panel).
function useTabMode({ link, active, guard, sendWhole, idle, latest, onLeft }: ModeDeps) {
  const [inMode, setInMode] = useState(false);
  const [switching, setSwitching] = useState(0); // mode changes of the editor's own under way
  const during = useCallback(<T,>(fn: () => Promise<T>) => {
    setSwitching((n) => n + 1);
    return guard(fn).finally(() => setSwitching((n) => n - 1));
  }, [guard]);
  const enter = useCallback((stillHere: () => boolean) => during(() => enterMode(link, async () => {
    if (!stillHere()) return;
    await sendWhole(latest.current.want);
    setInMode(true);
  }, latest.current.onError)), [during, link.send, link.subscribe, link.device, sendWhole, latest]); // eslint-disable-line react-hooks/exhaustive-deps
  const leave = useCallback(() => during(() => leaveMode(link, idle, latest.current)),
    [during, link.send, link.subscribe, link.device, idle, latest]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!active) return;
    let left = false;
    void enter(() => !left);
    return () => {
      left = true;
      onLeft();
      setInMode(false);
      void leave();
    };
    // The link's functions are stable while the ports are; a change of port starts over.
  }, [active, enter, leave, onLeft]);

  const match = useCallback(() => void (active ? enter(() => true) : leave()), [active, enter, leave]);
  return { inMode, settled: switching === 0, match };
}

type Sends = ReturnType<typeof useJvSends>;

// Each change once the JV has the performance; none while it is in another mode (the whole performance goes when it
// is put back).
function useChanges(want: Performance, inMode: boolean, held: Sends["held"], sendChange: Sends["sendChange"]) {
  useEffect(() => {
    const before = inMode ? held.current : null;
    if (before && before !== want) sendChange(before, want);
  }, [want, inMode, held, sendChange]);
}

// Keeps the JV's temporary performance as `want` while `showing`.
function useJvPerformance(want: Performance, options: PerformanceOptions) {
  const { link, offline, connected, showing, guard, onError, onLeave } = options;
  const { held, sendWhole, sendChange, idle } = useJvSends(link.send, link.device);
  const latest = useRef({ want, onError, onLeave });
  latest.current = { want, onError, onLeave };
  const active = showing && !offline;
  const onLeft = useCallback(() => void (held.current = null), [held]);
  const tab = useTabMode({ link, active, guard, sendWhole, idle, latest, onLeft });
  // The mode the JV is in when it isn't the tab's (changed on its panel, or found so at the start), by name.
  const jvMode = useJvMode(link, connected && !offline);
  const wrongMode = tab.settled ? wrongModeName(jvMode, active, tab.inMode) : null;
  const inMode = tab.inMode && !wrongMode;
  useChanges(want, inMode, held, sendChange);
  const resend = useCallback(() => (inMode ? void sendWhole(latest.current.want) : undefined), [inMode, sendWhole]);
  return { inMode, resend, wrongMode, matchMode: tab.match };
}

export function usePerformances(options: PerformanceOptions) {
  const { kept, ...edits } = useKept();
  const perf = kept.perf;
  const [solo, setSolo] = useState<ReadonlySet<number>>(new Set());
  const want = useMemo(() => audible(perf, solo), [perf, solo]);
  const jv = useJvPerformance(want, options);
  const toggleSolo = useCallback((part: number) => setSolo((s) => {
    const next = new Set(s);
    if (!next.delete(part)) next.add(part);
    return next;
  }), []);
  return { perf, path: kept.path, solo, toggleSolo, ...edits, ...jv };
}

export type Performances = ReturnType<typeof usePerformances>;
