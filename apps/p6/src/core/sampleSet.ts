// A sample set: a folder with set.json and the audio files its pads use (docs/p6-design.md › Sample sets). The JSON
// lists each filled pad and its export settings; the bank-wide Force Mono switches go with it.

import { BANKS, clampPitch, emptyBanks, PADS_PER_BANK, RATES, type Banks, type Pad, type Rate } from "./pads";

export interface SampleSet {
  banks: Banks;
  forceMono: boolean[];
}

interface PadEntry extends Pad {
  bank: number;
  pad: number;
}

export const emptySet = (): SampleSet => ({ banks: emptyBanks(), forceMono: BANKS.split("").map(() => false) });

export function sampleSetToJson(s: SampleSet): string {
  const pads: PadEntry[] = s.banks.flatMap((bank, b) => bank.flatMap((p, i) => (p ? [{ bank: b, pad: i, ...p }] : [])));
  return JSON.stringify({ format: "p6-sample-set", version: 1, forceMono: s.forceMono, pads }, null, 2);
}

const num = (v: unknown, fallback: number) => (typeof v === "number" && Number.isFinite(v) ? v : fallback);
const isIndex = (v: unknown, size: number): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) < size;

function padFrom(e: Record<string, unknown>): Pad | null {
  if (typeof e.file !== "string" || !e.file) return null;
  const rate = RATES.includes(e.rate as Rate) ? (e.rate as Rate) : 44100;
  return {
    name: typeof e.name === "string" && e.name ? e.name : e.file,
    file: e.file,
    seconds: Math.max(0, num(e.seconds, 0)),
    channels: num(e.channels, 2) >= 2 ? 2 : 1,
    rate,
    pitch: clampPitch(num(e.pitch, 0)),
    mono: e.mono === true,
  };
}

export function sampleSetFromJson(text: string): SampleSet {
  const raw = JSON.parse(text) as { format?: string; pads?: unknown; forceMono?: unknown };
  if (raw.format !== "p6-sample-set" || !Array.isArray(raw.pads)) throw new Error("Not a P-6 sample set");
  const set = emptySet();
  const forced = Array.isArray(raw.forceMono) ? raw.forceMono : [];
  set.forceMono = set.forceMono.map((_, i) => forced[i] === true);
  for (const e of raw.pads as Record<string, unknown>[]) place(set, e);
  return set;
}

// Put a pad entry where it says, if that's a real bank and pad.
function place(set: SampleSet, e: Record<string, unknown> | null) {
  if (!e) return;
  const { bank, pad } = e;
  if (isIndex(bank, BANKS.length) && isIndex(pad, PADS_PER_BANK)) set.banks[bank]![pad] = padFrom(e);
}

// The files a set needs, once each.
export const filesOf = (s: SampleSet) => [...new Set(s.banks.flat().flatMap((p) => (p ? [p.file] : [])))];
