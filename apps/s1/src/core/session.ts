// What the app knows about the S-1, pattern by pattern, and where each value came from.
//
// - backup: read from the chosen backup's file for the pattern, not confirmed since;
// - live: heard from the S-1 as a CC, or sent to it by the app, since the S-1 was last switched on;
// - unknown: no backup for this pattern, and not heard.
//
// The S-1 keeps unsaved edits per pattern until it's switched off, so values heard for a pattern stay with it when
// the pattern changes and come back when it's chosen again. A power cycle (and the backup mode is one) loses them:
// `restart` goes back to the backup. Pure functions: the React side holds a Session and replaces it.

import { fromCc, PARAMS, paramByCc, toCc, type Param } from "./params";
import { PATTERNS, type Pattern } from "./prm";

export type Source = "live" | "backup" | "unknown";

export interface Value {
  value: number; // in the backup file's units (params.ts)
  source: Source;
}

export type Tone = Record<string, Value>; // by parameter key

export interface Session {
  current: number | null; // the playing pattern (0–63), or null until the S-1 says
  tones: Tone[]; // 64 patterns, then one for "pattern not known yet"
  backup: (Pattern | null)[]; // 64
  backupName: string | null;
}

export const UNKNOWN_PATTERN = PATTERNS; // tones[64]: what's heard before the S-1 has said which pattern is playing

function toneFrom(pattern: Pattern | null): Tone {
  const tone: Tone = {};
  for (const p of PARAMS) {
    const v = pattern?.values[p.key];
    tone[p.key] = v === undefined ? { value: p.center ?? p.min, source: "unknown" } : { value: v, source: "backup" };
  }
  return tone;
}

export function emptySession(): Session {
  return {
    current: null,
    tones: Array.from({ length: PATTERNS + 1 }, () => toneFrom(null)),
    backup: Array.from({ length: PATTERNS }, () => null),
    backupName: null,
  };
}

// A tone's live values laid over another: what's been heard stays.
function keepLive(base: Tone, heard: Tone | undefined): Tone {
  const live = Object.entries(heard ?? {}).filter(([, v]) => v.source === "live");
  return { ...base, ...Object.fromEntries(live) };
}

// A backup chosen (or imported): every pattern takes what it holds, but values heard since the S-1 was switched on
// stay, since they're what the S-1 has now. (Taking a backup power-cycles the S-1, and `restart` handles that.)
export function loadBackup(s: Session, name: string, patterns: (Pattern | null)[]): Session {
  const tones = [...patterns.map(toneFrom), toneFrom(null)];
  return {
    ...s,
    backup: patterns,
    backupName: name,
    tones: tones.map((t, i) => keepLive(t, s.tones[i])),
  };
}

// The S-1 was switched off and on: unsaved edits are gone, so back to the backup, and the pattern is unknown again.
export const restart = (s: Session): Session =>
  loadBackup({ ...emptySession(), backup: s.backup, backupName: s.backupName }, s.backupName ?? "", s.backup);

// The S-1 changed pattern (its program change), or the app chose one.
export function choosePattern(s: Session, pattern: number): Session {
  if (pattern < 0 || pattern >= PATTERNS) return s;
  return { ...s, current: pattern };
}

// The tone being heard: the current pattern's, or the scratch one until the pattern is known.
export const currentTone = (s: Session): Tone => s.tones[s.current ?? UNKNOWN_PATTERN]!;

export function setValue(s: Session, p: Param, value: number): Session {
  const i = s.current ?? UNKNOWN_PATTERN;
  const tones = s.tones.slice();
  tones[i] = { ...tones[i]!, [p.key]: { value, source: "live" } };
  return { ...s, tones };
}

// A CC from the S-1 (a knob or pad function moved on its panel, or a motion playing). Unknown CCs are ignored.
export function hearCc(s: Session, cc: number, value: number): Session {
  const p = paramByCc(cc);
  return p ? setValue(s, p, fromCc(p, value)) : s;
}

export interface Counts {
  live: number;
  backup: number;
  unknown: number;
}

// How many of a tone's CC parameters are live, from the backup, or unknown. Parameters without a CC are always from
// the backup, so they aren't counted.
export function counts(tone: Tone): Counts {
  const c: Counts = { live: 0, backup: 0, unknown: 0 };
  for (const p of PARAMS) if (p.cc !== undefined) c[tone[p.key]!.source]++;
  return c;
}

// True when something heard for the pattern differs from its backup: it was edited on the S-1 since. Compared as CC
// values, since a CC carries half a knob's resolution.
export function editedSinceBackup(s: Session, pattern: number): boolean {
  const backup = s.backup[pattern]?.values;
  const tone = s.tones[pattern]!;
  return PARAMS.some((p) => {
    const v = tone[p.key]!;
    if (v.source !== "live") return false;
    const was = backup?.[p.key];
    return was === undefined || toCc(p, was) !== toCc(p, v.value);
  });
}
