// Edits made in the app (build step 2), as changes to the session (session.ts): a value set and sent, a value put
// back by undo or redo, and SEND ALL's list of CCs.
import { fromCc, PARAMS, paramByKey, toCc } from "./params";
import { setValue, UNKNOWN_PATTERN, type Session, type Tone, type Value } from "./session";

export interface Change {
  key: string;
  value: number; // in the file's units (params.ts)
}

// The app set a parameter (and sends it as a CC): live, rounded to what the CC carries.
export function editValue(s: Session, change: Change): Session {
  const p = paramByKey(change.key);
  return setValue(s, p, fromCc(p, toCc(p, change.value)));
}

export interface Placed {
  pattern: number; // the tone's index in the session
  key: string;
  value: Value;
}

// A value put back by undo or redo into a pattern's tone.
export function putValue(s: Session, at: Placed): Session {
  const tones = s.tones.slice();
  tones[at.pattern] = { ...tones[at.pattern]!, [at.key]: at.value };
  return { ...s, tones };
}

export interface Outgoing {
  key: string;
  cc: number;
  value: number; // 0–127
}

// What SEND ALL sends: every known value that has a CC, as CC values.
export function sendable(tone: Tone): Outgoing[] {
  return PARAMS.filter((p) => p.cc !== undefined && tone[p.key]!.source !== "unknown")
    .map((p) => ({ key: p.key, cc: p.cc!, value: toCc(p, tone[p.key]!.value) }));
}

// Values just sent to the S-1: live now.
export function markLive(s: Session, sent: Outgoing[]): Session {
  const i = s.current ?? UNKNOWN_PATTERN;
  const tone = { ...s.tones[i]! };
  for (const o of sent) tone[o.key] = { ...tone[o.key]!, source: "live" };
  const tones = s.tones.slice();
  tones[i] = tone;
  return { ...s, tones };
}
