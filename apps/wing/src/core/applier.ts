// The only module that writes to the desk. It refuses any address outside the allowed list, writes in step order, a
// few at a time, and reads every written value back. It stops at the first batch that doesn't read back as written.

import type { Param } from "./addresses";
import { formatDb } from "./levels";
import type { DeskValue } from "./value";

// One value to write.
export interface Write {
  param: Param;
  value: DeskValue;
  what: string; // for people: "FX 2 time 375 ms"
  step?: number; // written in step order; a batch never spans two steps
  tolerance?: number; // reads back within this of the value (the desk rounds a parameter to its own steps)
  unit?: string; // how the value reads: "ms"
}

// Numbers cross the wire as 32-bit floats, so 0.35 reads back as 0.34999999.
const FLOAT_SLACK = 1e-5;
const slack = (want: number, tolerance = 0): number => tolerance + FLOAT_SLACK * Math.max(1, Math.abs(want));

// Whether the desk has the value asked for. Text is compared as written; the desk spells its own choices.
export function sameValue(got: DeskValue | undefined, want: DeskValue, tolerance?: number): boolean {
  if (typeof got !== "number" || typeof want !== "number") return got === want;
  return Math.abs(got - want) <= slack(want, tolerance);
}

const rounded = (n: number): number => Math.round(n * 1000) / 1000;

// "375 ms", "ST", or "?" for a value the app hasn't read.
export function showValue(w: Pick<Write, "unit">, v: DeskValue | undefined): string {
  if (v === undefined) return "?";
  if (typeof v !== "number") return v;
  if (w.unit === "dB") return formatDb(v);
  return w.unit ? `${rounded(v)} ${w.unit}` : String(rounded(v));
}

export class NotAllowed extends Error {
  constructor(addresses: string[]) {
    super(`Refused: ${addresses.slice(0, 5).join(", ")}${addresses.length > 5 ? ` and ${addresses.length - 5} more` : ""} isn't on the allowed list`);
    this.name = "NotAllowed";
  }
}

export function refuseOutside(changes: Write[], allowed: RegExp[]): void {
  const refused = changes.map((c) => c.param.address).filter((a) => !allowed.some((r) => r.test(a)));
  if (refused.length) throw new NotAllowed(refused);
}

export interface DeskIO {
  read(param: Param): Promise<DeskValue>;
  write(param: Param, value: DeskValue): Promise<void>;
}

export interface Mismatch {
  change: Write;
  got: DeskValue | undefined; // undefined: no answer
}

export interface ApplyResult {
  written: number;
  total: number;
  mismatches: Mismatch[];
}

export const WRITE_BATCH = 16;
// A desk can answer a read with the old value for a moment after a write (seen on the X32), so read-back waits a
// little first, and asks again about anything that doesn't match before calling it a mismatch.
export const SETTLE_MS = 100;
export const READ_TRIES = 5;
const pause = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

async function readOnce(desk: DeskIO, changes: Write[]): Promise<Mismatch[]> {
  const got = await Promise.all(changes.map((c) => desk.read(c.param).catch(() => undefined)));
  return changes.flatMap((change, i) => (sameValue(got[i], change.value, change.tolerance) ? [] : [{ change, got: got[i] }]));
}

async function readBack(desk: DeskIO, batch: Write[]): Promise<Mismatch[]> {
  let mismatches: Mismatch[] = batch.map((change) => ({ change, got: undefined }));
  for (let tries = 0; tries < READ_TRIES && mismatches.length; tries++) {
    await pause(SETTLE_MS);
    mismatches = await readOnce(desk, mismatches.map((m) => m.change));
  }
  return mismatches;
}

const inStepOrder = (changes: Write[]): Write[] => [...changes].sort((a, b) => (a.step ?? 0) - (b.step ?? 0));

// Up to WRITE_BATCH writes of one step: a step is read back before the next starts (an effect's model before its
// parameters, which only exist once the model is loaded).
const fits = (batch: Write[], w: Write) => batch.length < WRITE_BATCH && batch[0]!.step === w.step;

function batches(ordered: Write[]): Write[][] {
  const out: Write[][] = [];
  for (const w of ordered) {
    const last = out.at(-1);
    if (last && fits(last, w)) last.push(w);
    else out.push([w]);
  }
  return out;
}

// A write the desk can't take at all (no such setting, read-only) shows up as a read-back mismatch.
const send = (desk: DeskIO, batch: Write[]) => Promise.all(batch.map((c) => desk.write(c.param, c.value).catch(() => undefined)));

export async function applyChanges(desk: DeskIO, changes: Write[], allowed: RegExp[]): Promise<ApplyResult> {
  refuseOutside(changes, allowed);
  const ordered = inStepOrder(changes);
  let written = 0;
  for (const batch of batches(ordered)) {
    await send(desk, batch);
    written += batch.length;
    const mismatches = await readBack(desk, batch);
    if (mismatches.length) return { written, total: ordered.length, mismatches };
  }
  return { written, total: ordered.length, mismatches: [] };
}
