// The JV's USER patches over MIDI (core/userBank.ts): reading one slot or all 128 (silent: RQ1 at the slot's own
// address, nothing is chosen), and writing one slot, checked by reading it back.

import { bufferToPatch, emptyPatch, type Patch } from "../core/patch";
import { patchDt1sAt, samePatch, USER_SLOTS, userPatchBase, type Bank128 } from "../core/userBank";
import { readPatch, sendPaced, sleep } from "./readPatch";
import type { JvLink } from "./useJvLink";

type BankLink = Pick<JvLink, "send" | "subscribe" | "note" | "device">;

const SETTLE_MS = 60; // after a write, before reading it back

export async function readUserPatch(link: BankLink, slot: number): Promise<Patch | undefined> {
  const buffer = emptyPatch();
  const ok = await readPatch(link, buffer, () => {}, userPatchBase(slot));
  return ok ? bufferToPatch(buffer) : undefined;
}

// All 128, in order; `onProgress` after each. Resolves to the slot that didn't answer if one doesn't.
export type BankRead = Bank128 | { failedAt: number };

export async function readUserBank(link: BankLink, onProgress: (done: number) => void): Promise<BankRead> {
  const bank: (Patch | undefined)[] = [];
  for (let slot = 1; slot <= USER_SLOTS; slot++) {
    const patch = await readUserPatch(link, slot);
    if (!patch) return { failedAt: slot };
    bank.push(patch);
    onProgress(slot);
  }
  return bank;
}

// Writes the slot and reads it back: true if the JV then holds `patch` there.
export async function writeUserPatch(link: BankLink, slot: number, patch: Patch): Promise<boolean> {
  await sendPaced(link, patchDt1sAt(patch, userPatchBase(slot), link.device), `DT1 USER ${slot}`);
  await sleep(SETTLE_MS);
  return samePatch(await readUserPatch(link, slot), patch);
}
