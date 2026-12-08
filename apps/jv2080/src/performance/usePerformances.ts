// The performances the editor keeps (core/performance.ts) and the one being worked on, kept across sessions, and
// the JV kept in step with it while the Performance tab is showing: the JV is put in Performance mode and sent the
// whole performance; after that each change goes as the bytes that differ. Leaving the tab puts the JV back in
// Patch mode. A solo is sent to the JV as the other parts switched off, without changing the performance.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  newPerformance, performanceDiff, performanceDt1s, setPart, type Performance,
} from "../core/performance";
import { performanceFrom } from "../core/performanceFile";
import { PRESET_NAMES } from "../core/presetNames";
import { demoPatch } from "../editor/demoPatch";
import { createEditQueue } from "../editor/editQueue";
import { sendPaced, sleep } from "../link/readPatch";
import { PATCH_MODE, PERFORMANCE_MODE, setSoundMode } from "../link/soundMode";
import type { JvLink } from "../link/useJvLink";

const KEY = "jv2080.performances";
const MANY_EDITS = 16; // more changes than this (another performance chosen) and the whole performance is sent, paced
const AFTER_EDITS_MS = 60; // a part's new patch number lands before the patch sent whole after it

interface Kept {
  list: readonly Performance[];
  at: number;
}

const fresh = (name: string) => newPerformance(name, demoPatch()[0]!, PRESET_NAMES["PR-A"]!.slice(0, 4));

function restore(): Kept {
  try {
    const json = JSON.parse(localStorage.getItem(KEY) ?? "null") as { list?: unknown[]; at?: number } | null;
    const list = (json?.list ?? []).map(performanceFrom).filter((p): p is Performance => Boolean(p));
    if (list.length) return { list, at: Math.min(Math.max(0, json?.at ?? 0), list.length - 1) };
  } catch {
    // Start afresh.
  }
  return { list: [fresh("PERFORM 1")], at: 0 };
}

function keep(kept: Kept) {
  try {
    localStorage.setItem(KEY, JSON.stringify(kept));
  } catch {
    // Kept for this session only.
  }
}

const unusedName = (list: readonly Performance[], base: string) => {
  const names = new Set(list.map((p) => p.name));
  for (let n = 1; ; n++) {
    const name = `${base} ${n}`.slice(0, 12);
    if (!names.has(name)) return name;
  }
};

// The list and the current performance, with the edits that change them.
function useKept() {
  const [kept, setKept] = useState(restore);
  useEffect(() => {
    const t = setTimeout(() => keep(kept), 300);
    return () => clearTimeout(t);
  }, [kept]);
  useEffect(() => {
    const flush = () => setKept((k) => (keep(k), k));
    window.addEventListener("beforeunload", flush);
    return () => window.removeEventListener("beforeunload", flush);
  }, []);
  const update = useCallback((fn: (p: Performance) => Performance) =>
    setKept((k) => ({ ...k, list: k.list.map((p, i) => (i === k.at ? fn(p) : p)) })), []);
  const choose = useCallback((at: number) => setKept((k) => ({ ...k, at })), []);
  const add = useCallback((from?: Performance) => setKept((k) => {
    const base = from ? from.name.replace(/\s*\d+$/, "").trim() || "PERFORM" : "PERFORM";
    const made = { ...(from ?? fresh("")), name: unusedName(k.list, base) };
    return { list: [...k.list, made], at: k.list.length };
  }), []);
  const remove = useCallback(() => setKept((k) => {
    if (k.list.length < 2) return k;
    return { list: k.list.filter((_, i) => i !== k.at), at: Math.max(0, k.at - 1) };
  }), []);
  return { kept, update, choose, add, remove };
}

export interface PerformanceOptions {
  link: JvLink;
  offline: boolean;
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

// Keeps the JV's temporary performance as `want` while `showing`.
function useJvPerformance(want: Performance, { link, offline, showing, guard, onError, onLeave }: PerformanceOptions) {
  const { held, sendWhole, sendChange, idle } = useJvSends(link.send, link.device);
  const [inMode, setInMode] = useState(false);
  const latest = useRef({ want, onError, onLeave });
  latest.current = { want, onError, onLeave };
  const active = showing && !offline;

  // Into Performance mode with the whole performance when the tab comes up; back to Patch mode when it goes.
  useEffect(() => {
    if (!active) return;
    let left = false;
    const sendIfHere = async () => {
      if (left) return;
      await sendWhole(latest.current.want);
      setInMode(true);
    };
    void guard(() => enterMode(link, sendIfHere, latest.current.onError));
    return () => {
      left = true;
      held.current = null;
      setInMode(false);
      void guard(() => leaveMode(link, idle, latest.current));
    };
    // The link's functions are stable while the ports are; a change of port starts over.
  }, [active, guard, link.send, link.subscribe, link.device, sendWhole, idle, held]); // eslint-disable-line react-hooks/exhaustive-deps

  // Each change after that.
  useEffect(() => {
    const before = inMode ? held.current : null;
    if (before && before !== want) sendChange(before, want);
  }, [want, inMode, held, sendChange]);

  const resend = useCallback(() => (inMode ? void sendWhole(latest.current.want) : undefined), [inMode, sendWhole]);
  return { inMode, resend };
}

export function usePerformances(options: PerformanceOptions) {
  const { kept, ...edits } = useKept();
  const perf = kept.list[kept.at]!;
  const [solo, setSolo] = useState<ReadonlySet<number>>(new Set());
  const want = useMemo(() => audible(perf, solo), [perf, solo]);
  const jv = useJvPerformance(want, options);
  const toggleSolo = useCallback((part: number) => setSolo((s) => {
    const next = new Set(s);
    if (!next.delete(part)) next.add(part);
    return next;
  }), []);
  return { perf, list: kept.list, at: kept.at, solo, toggleSolo, ...edits, ...jv };
}

export type Performances = ReturnType<typeof usePerformances>;
