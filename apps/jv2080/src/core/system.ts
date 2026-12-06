// The JV's System Common block (manual p. 188), as far as the editor needs it. Patch Group Type, Patch Group ID and
// Patch Number (02–05) name the patch the JV holds; with SYSTEM › MIDI › Tx Edit Data on, choosing a patch on the JV's
// panel sends them as a DT1 (seen on the bench 2026-12-05). It names the patch, not what's in it, so the editor reads
// the patch in. Receive Program Change, Receive Bank Select (14, 15) and Patch Receive Channel (1D) say whether and
// where the JV takes the program changes the editor sends to choose a patch.
import type { Bank } from "./banks";
import { addrToInt, type Dt1Message } from "./sysex";

const PATCH_CHOICE_FIRST = 0x02; // System Common starts at 00 00 00 00
const PATCH_CHOICE_LAST = 0x05;
const PATCH_CHANNEL = 0x1d;

// Whether a DT1 from the JV writes any of the patch-choice bytes.
export function choosesPatch(dt: Pick<Dt1Message, "addr" | "data">): boolean {
  const first = addrToInt(dt.addr);
  const last = first + dt.data.length - 1;
  return first <= PATCH_CHOICE_LAST && last >= PATCH_CHOICE_FIRST;
}

// One read covers the patch choice to the patch channel.
export const SYSTEM_STATE = { addr: [0, 0, 0, PATCH_CHOICE_FIRST], size: PATCH_CHANNEL - PATCH_CHOICE_FIRST + 1 } as const;

export interface SystemState {
  groupType: number;
  groupId: number;
  patch: number; // 1-based
  takesPrograms: boolean; // Receive Program Change and Receive Bank Select both on
  patchChannel: number; // 0–15
}

const at = (data: readonly number[], offset: number) => data[offset - PATCH_CHOICE_FIRST] ?? 0;

// The bytes of a SYSTEM_STATE read.
export function systemState(data: readonly number[]): SystemState {
  return {
    groupType: at(data, 0x02),
    groupId: at(data, 0x03),
    patch: ((at(data, 0x04) << 4) | at(data, 0x05)) + 1,
    takesPrograms: at(data, 0x14) === 1 && at(data, 0x15) === 1,
    patchChannel: at(data, PATCH_CHANNEL),
  };
}

// Whether the JV holds patch `patch` (1–128) of `bank`.
export const holdsPatch = (s: SystemState, bank: Bank, patch: number) =>
  s.groupType === 0 && s.groupId === bank.groupId && s.patch === patch;
