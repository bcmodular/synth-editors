// A performance as the editor keeps it (docs/jv2080-performance-design.md): five parts (6–9 for patches on channels
// 6–9, 10 for the drums), three effect buses, chorus and reverb. It goes to the JV's temporary performance
// (01 00 00 00, manual p. 189); nothing is written to the JV's memory. Checked on the JV 2026-12-08:
// - writing a part's Patch Group ID and Number loads that patch into the part (group IDs as in Patch mode; for part
//   10 they choose a rhythm set, two per group);
// - a DT1 to the part's temporary patch (02 0n 00 00) replaces what it plays, until the part's patch number is
//   written again: so a library patch is sent after the part's block;
// - the JV has one set of EFX settings per performance; EFX A, B and C each take theirs from PERFORM (that set) or
//   from a part's patch. Here A is PERFORM, B and C are the patches of parts 15 and 16, which are switched off:
//   only the EFX fields of those two temporary patches are written.
//
// Performance Common's EFX, chorus and reverb bytes (0D–2C) are Patch Common's (0C–2B) one byte on, so each bus is
// kept as a Patch Common block and the patch editor's EFX, chorus and reverb controls work on it.

import { BANKS } from "./banks";
import { nameBytes, type Patch } from "./patch";
import { addOffset, addrHex, dt1, nibbles, type Address } from "./sysex";
import { patchDt1sAt } from "./userBank";

export const PART_NUMBERS = [6, 7, 8, 9, 10] as const; // the parts the editor uses; part = MIDI channel
export const DRUM_PART = 10;
export const BUS_NAMES = ["EFX A", "EFX B", "EFX C"] as const;
const BUS_CARRIERS = [undefined, 15, 16] as const; // the silent parts whose patches hold EFX B and C

export const ROUTES = ["DRY", "EFX A", "EFX B", "EFX C", "DIR 1", "DIR 2", "PATCH"] as const;
export const ROUTE_PATCH = 6;
// A route as the JV has it: Output Assign (MIX, EFX, DIR1, DIR2, PAT) and Output Select (A, B, C).
const ROUTE_BYTES: readonly (readonly [number, number])[] = [[0, 0], [1, 0], [1, 1], [1, 2], [2, 0], [3, 0], [4, 0]];

// What a part plays: one of the JV's patches (or rhythm sets) by group and number, or a patch sent to it whole.
export type PartSound =
  | { kind: "jv"; groupId: number; number: number; name: string } // number from 1
  | { kind: "patch"; name: string; patch: Patch; source?: PartSource };

// Where a part's own copy of a patch came from, to offer the source's newer version: a file in the library (its
// path there) or a slot of the patch set that was open (the set's file, null if it had none, and the slot, from 0).
export type PartSource = { kind: "file"; path: string } | { kind: "set"; path: string | null; slot: number };

export interface PerfPart {
  on: boolean;
  sound: PartSound;
  level: number; // 0–127
  pan: number; // 0–127, 64 centre
  coarse: number; // 0–96, 48 = 0 semitones
  fine: number; // 0–100, 50 = 0 cents
  route: number; // index in ROUTES
  send: number; // Mix/EFX send, 0–127
  chorus: number;
  reverb: number;
  keyLow: number; // 0–127
  keyHigh: number;
}

export interface Performance {
  name: string;
  parts: readonly PerfPart[]; // as PART_NUMBERS
  buses: readonly (readonly number[])[]; // three Patch Common blocks: EFX A (with the chorus and reverb), B, C
}

export const groupName = (groupId: number) => BANKS.find((b) => b.groupId === groupId)?.name ?? `GROUP ${groupId}`;

// The JV's rhythm sets, as read from part 10 on the JV (USER's are as the factory left them).
export const RHYTHM_SETS: readonly { groupId: number; number: number; name: string }[] = [
  [1, "HouseDrumSet", "JazzDrumSet1"], [3, "PopDrumSet 1", "PopDrumSet 2"], [4, "PowerDrumSet", "RaveDrumSet"],
  [5, "JazzDrumSet2", "OrchDrumSet"], [6, "GM Drum Set", "BrushDrumSet"], [7, "PowerDrmSet2", "PowerRaveSet"],
].flatMap(([groupId, ...names]) =>
  names.map((name, i) => ({ groupId: groupId as number, number: i + 1, name: name as string })));

export const soundLabel = (s: PartSound) =>
  (s.kind === "jv" ? `${groupName(s.groupId)} ${String(s.number).padStart(3, "0")}` : "LIBRARY");

const PART_DEFAULTS = {
  on: true, level: 100, pan: 64, coarse: 48, fine: 50, route: 0, send: 127, chorus: 127, reverb: 127, keyLow: 0,
  keyHigh: 127,
};

// A new performance: PR-A 001–004 on parts 6–9, the first PR-A rhythm set on 10, everything dry; the buses start
// from `bus` (a Patch Common block: the demo patch's, or the edited patch's).
export function newPerformance(name: string, bus: readonly number[], patchNames: readonly string[] = []): Performance {
  const parts = PART_NUMBERS.map((part, i): PerfPart => {
    const sound: PartSound = part === DRUM_PART
      ? { kind: "jv", ...RHYTHM_SETS[2]! }
      : { kind: "jv", groupId: 3, number: i + 1, name: patchNames[i] ?? "" };
    return { ...PART_DEFAULTS, sound };
  });
  return { name, parts, buses: [[...bus], [...bus], [...bus]] };
}

// --- The bytes ---

const COMMON: Address = [0x01, 0x00, 0x00, 0x00];
const COMMON_BYTES = 0x44;
const PART_BYTES = 0x1a;
const ALL_PARTS = Array.from({ length: 16 }, (_, i) => i + 1);
// By part number (1–16): the part's block in the temporary performance, and its temporary patch.
const PART_ADDR: Record<number, Address> = Object.fromEntries(ALL_PARTS.map((n) => [n, [0x01, 0x00, 0x10 + n - 1, 0x00]]));
const PART_PATCH_ADDR: Record<number, Address> = Object.fromEntries(ALL_PARTS.map((n) => [n, [0x02, n - 1, 0x00, 0x00]]));
// Patch Common's EFX fields: type, 12 parameters, output, three sends, two control sources and depths.
const EFX_FIRST = 0x0c;
const EFX_LAST = 0x20;
const FX_LAST = 0x2b; // …then chorus and reverb, to Delay Feedback
const TEMPO = 120;
// EFX A, B and C's sources. The values are PERFORM (0), parts 1–9 (1–9), parts 11–16 (10–15): PERFORM, 15 and 16.
const BUS_SOURCES = [0, 14, 15] as const;

// Performance Common: the name, EFX A's settings, chorus, reverb, and the three sources.
export function commonBytes(perf: Performance): number[] {
  const out = new Array<number>(COMMON_BYTES).fill(0);
  nameBytes(perf.name).forEach((b, i) => (out[i] = b));
  out[0x0c] = BUS_SOURCES[0];
  perf.buses[0]!.slice(EFX_FIRST, FX_LAST + 1).forEach((b, i) => (out[0x0d + i] = b));
  [out[0x2d], out[0x2e]] = nibbles(TEMPO);
  out[0x2f] = 1; // Keyboard Range Switch: the parts' key ranges apply
  out[0x41] = 1; // Clock Source: SYSTEM
  out[0x42] = BUS_SOURCES[1];
  out[0x43] = BUS_SOURCES[2];
  return out;
}

// A patch sent whole has no number of its own: the part is pointed at USER 001 and then overwritten.
const refOf = (s: PartSound) => (s.kind === "jv" ? [0, s.groupId, ...nibbles(s.number - 1)] : [0, 1, 0, 0]);

// Performance Part: what's set here, and the JV's own defaults for the rest (receive switches on, no octave shift,
// nothing transmitted).
export function partBytes(p: PerfPart, part: number): number[] {
  const [assign, select] = ROUTE_BYTES[p.route] ?? ROUTE_BYTES[0]!;
  return [
    p.on ? 1 : 0, part - 1, ...refOf(p.sound), p.level, p.pan, p.coarse, p.fine, assign, p.send, p.chorus, p.reverb,
    1, 1, 1, p.keyLow, p.keyHigh, 3, 0, 0, 0, ...nibbles(128), select,
  ];
}

// --- What the JV should hold, as regions of memory, and the DT1s to get there ---

interface Region {
  addr: Address;
  data: readonly number[];
  whole?: readonly (readonly [number, number])[]; // byte ranges sent together if any byte in them changes
}

const PART_REF: readonly [number, number] = [2, 5]; // group type, group ID and the number's two nibbles

function regions(perf: Performance): Region[] {
  const parts = perf.parts.map((p, i): Region => {
    const part = PART_NUMBERS[i]!;
    return { addr: PART_ADDR[part]!, data: partBytes(p, part), whole: [PART_REF] };
  });
  const carriers = [1, 2].map((b): Region => ({
    addr: addOffset(PART_PATCH_ADDR[BUS_CARRIERS[b]!]!, EFX_FIRST),
    data: perf.buses[b]!.slice(EFX_FIRST, EFX_LAST + 1),
  }));
  return [{ addr: COMMON, data: commonBytes(perf) }, ...parts, ...carriers];
}

// Every part the editor doesn't use, switched off (Receive Switch).
const silenceOthers = (device?: number) =>
  ALL_PARTS.filter((part) => !(PART_NUMBERS as readonly number[]).includes(part))
    .map((part) => dt1(PART_ADDR[part]!, [0], device));

const patchOf = (p: PerfPart) => (p.sound.kind === "patch" ? p.sound.patch : undefined);

const partPatches = (perf: Performance, device?: number, only: (i: number) => boolean = () => true) =>
  perf.parts.flatMap((p, i) => {
    const patch = only(i) ? patchOf(p) : undefined;
    return patch ? patchDt1sAt(patch, PART_PATCH_ADDR[PART_NUMBERS[i]!]!, device) : [];
  });

// The whole performance: Common, the parts, the other parts off, the buses' carriers, then the patches sent whole
// (after their parts: writing a part's patch number loads that patch over whatever the part held).
export function performanceDt1s(perf: Performance, device?: number): number[][] {
  const [common, ...rest] = regions(perf).map((r) => dt1(r.addr, [...r.data], device));
  return [common!, ...silenceOthers(device), ...rest, ...partPatches(perf, device)];
}

// The changed bytes of a region, each on its own, except a `whole` range, which goes complete. One message per byte
// keeps every message's address its own, so a later change to a byte always replaces an earlier one in the send
// queue (messages over different stretches could otherwise overtake each other).
function changedRuns(before: Region, after: Region): [number, number][] {
  const wholeOf = (i: number) => (after.whole ?? []).find(([from, to]) => i >= from && i <= to);
  const runs = new Map<number, [number, number]>();
  after.data.forEach((b, i) => {
    if (b === before.data[i]) return;
    const [from, to] = wholeOf(i) ?? [i, i];
    runs.set(from, [from, to]);
  });
  return [...runs.values()];
}

export interface PerfEdit {
  edits: { key: string; msg: number[] }[]; // single changes, coalesced by key (the address)
  bulk: number[][]; // patches to send whole, after the edits
}

// What the JV is sent of a sound: where a patch came from doesn't go.
const soundKey = (s: PartSound) => JSON.stringify(s.kind === "patch" ? { ...s, source: undefined } : s);
const soundChanged = (a: PerfPart, b: PerfPart) => a.sound !== b.sound && soundKey(a.sound) !== soundKey(b.sound);

// What to send to take the JV from one performance to another: the bytes that differ, and any part's patch that is
// sent whole and whose part now plays something else.
export function performanceDiff(before: Performance, after: Performance, device?: number): PerfEdit {
  const was = regions(before);
  const edits = regions(after).flatMap((r, i) => changedRuns(was[i]!, r).map(([from, to]) => {
    const addr = addOffset(r.addr, from);
    return { key: addrHex(addr), msg: dt1(addr, r.data.slice(from, to + 1), device) };
  }));
  const bulk = partPatches(after, device, (i) => soundChanged(before.parts[i]!, after.parts[i]!));
  return { edits, bulk };
}

// --- Changes ---

export const setPart = (perf: Performance, index: number, change: Partial<PerfPart>): Performance =>
  ({ ...perf, parts: perf.parts.map((p, i) => (i === index ? { ...p, ...change } : p)) });

export const setBus = (perf: Performance, bus: number, common: readonly number[]): Performance =>
  ({ ...perf, buses: perf.buses.map((b, i) => (i === bus ? common : b)) });

// A bus filled from a patch's own EFX (type, parameters, output and sends), the rest of the bus as it was.
export function busFromPatch(perf: Performance, bus: number, patchCommon: readonly number[]): Performance {
  const next = [...perf.buses[bus]!];
  next.splice(EFX_FIRST, EFX_LAST - EFX_FIRST + 1, ...patchCommon.slice(EFX_FIRST, EFX_LAST + 1));
  return setBus(perf, bus, next);
}
