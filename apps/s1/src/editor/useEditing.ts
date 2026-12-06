// Editing from the app (build step 2): a knob or switch sends its CC to the S-1 and makes the value live; undo and
// redo put a pattern's values back and send them (core/history.ts); SEND ALL sends every known value with a CC, so
// the S-1 matches what the app shows. All of it goes to the pattern that's playing: a CC can't reach another.
import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { canRedo, canUndo, emptyHistory, record, redo, undo, type History } from "../core/history";
import { paramByKey, toCc } from "../core/params";
import { editValue, markLive, putValue, sendable } from "../core/edits";
import { currentTone, UNKNOWN_PATTERN, type Session, type Value } from "../core/session";
import type { S1Link } from "../link/useS1Link";

const patternOf = (s: Session) => s.current ?? UNKNOWN_PATTERN;

// The latest value, for callbacks that run between renders (a fast drag).
function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

export function useEditing(link: S1Link, session: Session, setSession: Dispatch<SetStateAction<Session>>) {
  const [history, setHistory] = useState<History>(emptyHistory);
  const latest = useLatest({ session, history });
  const { sendCc } = link;

  useEffect(() => setHistory(emptyHistory), [link.restarts]); // the S-1's edits are gone

  const send = useCallback((key: string, value: number) => sendCc(paramByKey(key).cc!, toCc(paramByKey(key), value)), [sendCc]);

  const edit = useCallback((key: string, value: number) => {
    const s = latest.current.session;
    const pattern = patternOf(s);
    const next = editValue(s, { key, value });
    latest.current.session = next;
    setSession((now) => editValue(now, { key, value }));
    const step = { pattern, key, before: s.tones[pattern]![key]!, after: next.tones[pattern]![key]!, at: performance.now() };
    setHistory((h) => record(h, step));
    send(key, value);
  }, [latest, setSession, send]);

  // Puts a value back and sends it; an unknown one is put back as unknown and not sent.
  const restore = useCallback((pattern: number, key: string, v: Value) => {
    const known = v.source !== "unknown";
    setSession((s) => putValue(s, { pattern, key, value: known ? { value: v.value, source: "live" } : v }));
    if (known) send(key, v.value);
  }, [setSession, send]);

  const travel = useCallback((back: boolean) => {
    const { session: s, history: h } = latest.current;
    const t = (back ? undo : redo)(h, patternOf(s));
    if (!t) return;
    setHistory(t.history);
    restore(t.edit.pattern, t.edit.key, back ? t.edit.before : t.edit.after);
  }, [latest, restore]);

  const sendAll = useCallback(() => {
    const out = sendable(currentTone(latest.current.session));
    for (const o of out) sendCc(o.cc, o.value);
    setSession((s) => markLive(s, out));
  }, [latest, sendCc, setSession]);

  const pattern = patternOf(session);
  return {
    edit, sendAll,
    undo: useCallback(() => travel(true), [travel]),
    redo: useCallback(() => travel(false), [travel]),
    canUndo: canUndo(history, pattern),
    canRedo: canRedo(history, pattern),
  };
}

export type Editing = ReturnType<typeof useEditing>;
