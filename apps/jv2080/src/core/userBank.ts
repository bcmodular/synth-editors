// The JV's USER patches (11 nn 00 00, nn = slot − 1): the same blocks as the temporary patch at another address, so
// they are read with RQ1 without choosing them (the sound doesn't change) and written with DT1. A bank is 128 slots;
// one that hasn't been read is undefined. A bank file is the slots' DT1s one after another, as a bank dump.
//
// The editor keeps the bank as first read (the original, never replaced) and the bytes it last read or wrote for each
// slot (the record). From those a slot is marked: as the original, written from the editor, or changed on the JV.

import { splitSysex } from "@synth-editors/midi";
import { PATCH_BLOCKS, type Patch } from "./patch";
import { addrToInt, dt1Packets, intToAddr, parseDt1, type Address } from "./sysex";

export const USER_SLOTS = 128;
export const TEMP_PATCH: Address = [0x03, 0x00, 0x00, 0x00];

export const userPatchBase = (slot: number): Address => [0x11, slot - 1, 0x00, 0x00]; // slot 1–128

// An address in the patch at `from`, as the same place in the patch at `to`.
export const rebase = (addr: Address, from: Address, to: Address): Address =>
  intToAddr(addrToInt(addr) - addrToInt(from) + addrToInt(to));

// The whole patch as DT1s to the patch at `base` (9 packets, as patchToDt1s).
export function patchDt1sAt(patch: Patch, base: Address, device?: number): number[][] {
  return PATCH_BLOCKS.flatMap((def, i) => dt1Packets(rebase(def.addr, TEMP_PATCH, base), patch[i]!, device));
}

export type Bank128 = readonly (Patch | undefined)[];

export const emptyBank = (): Bank128 => new Array<Patch | undefined>(USER_SLOTS).fill(undefined);

export const withSlot = (bank: Bank128, slot: number, patch: Patch): Bank128 =>
  bank.map((p, i) => (i === slot - 1 ? patch : p));

export const samePatch = (a: Patch | undefined, b: Patch | undefined) =>
  Boolean(a && b) && a!.every((block, i) => block.length === b![i]!.length && block.every((v, j) => v === b![i]![j]));

export function encodeBank(bank: Bank128, device?: number): Uint8Array {
  return Uint8Array.from(bank.flatMap((p, i) => (p ? patchDt1sAt(p, userPatchBase(i + 1), device).flat() : [])));
}

const SLOT_SPAN = addrToInt([0x00, 0x01, 0x00, 0x00]);

// Where a USER address falls: its slot, block and offset; undefined outside the USER patches' blocks.
function locate(addr: Address) {
  const from = addrToInt(addr) - addrToInt(userPatchBase(1));
  const slot = Math.floor(from / SLOT_SPAN);
  if (from < 0 || slot >= USER_SLOTS) return undefined;
  const within = from - slot * SLOT_SPAN;
  for (const [block, def] of PATCH_BLOCKS.entries()) {
    const offset = within - (addrToInt(def.addr) - addrToInt(TEMP_PATCH));
    if (offset >= 0 && offset < def.size) return { slot, block, offset };
  }
  return undefined;
}

// A bank from a file of DT1s to the USER patches. Slots that aren't whole, or fail a checksum, are undefined.
export function decodeBank(bytes: ArrayLike<number>): Bank128 {
  const blocks = Array.from({ length: USER_SLOTS }, () => PATCH_BLOCKS.map((b) => new Array<number>(b.size).fill(-1)));
  for (const message of splitSysex(bytes)) {
    const dt = parseDt1(message);
    const at = dt?.checksumOk ? locate(dt.addr) : undefined;
    if (!dt || !at) continue;
    const block = blocks[at.slot]![at.block]!;
    dt.data.slice(0, block.length - at.offset).forEach((v, i) => (block[at.offset + i] = v));
  }
  return blocks.map((patch) => (patch.every((b) => b.every((v) => v >= 0)) ? patch : undefined));
}

export type SlotMark = "original" | "written" | "changed";

export interface UserBankState {
  original: Bank128; // as first read; never replaced
  record: Bank128; // as last read or written
  written: readonly number[]; // slots (1–128) whose record is what the editor wrote
}

// How a slot stands against the original; undefined before the backup.
export function slotMark(s: UserBankState, slot: number): SlotMark | undefined {
  const original = s.original[slot - 1];
  const record = s.record[slot - 1];
  if (!original || !record) return undefined;
  if (samePatch(original, record)) return "original";
  return s.written.includes(slot) ? "written" : "changed";
}

// A slot the editor wrote.
export function afterWrite(s: UserBankState, slot: number, patch: Patch): UserBankState {
  const written = s.written.filter((n) => n !== slot);
  const isOriginal = samePatch(patch, s.original[slot - 1]);
  return { ...s, record: withSlot(s.record, slot, patch), written: isOriginal ? written : [...written, slot] };
}

// A slot read from the JV: if it isn't what the record says, it changed on the JV.
export function afterRead(s: UserBankState, slot: number, patch: Patch): UserBankState {
  if (samePatch(s.record[slot - 1], patch)) return s;
  return { ...s, record: withSlot(s.record, slot, patch), written: s.written.filter((n) => n !== slot) };
}

// A whole bank read from the JV: the original the first time, and the record brought up to date.
export function afterBackup(s: UserBankState | undefined, bank: Bank128): UserBankState {
  if (!s) return { original: bank, record: bank, written: [] };
  return bank.reduce<UserBankState>((cur, patch, i) => (patch ? afterRead(cur, i + 1, patch) : cur), s);
}
