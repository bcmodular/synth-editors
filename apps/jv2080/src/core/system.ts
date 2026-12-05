// The JV's System Common block (manual p. 188), as far as the editor needs it: with SYSTEM › MIDI › Tx Edit Data on,
// choosing a patch on the JV's panel sends a DT1 of System Common 02–05 (Patch Group Type, Patch Group ID and Patch
// Number, seen on the bench 2026-12-05). It names the patch, not what's in it, so the editor reads the patch in.
import { addrToInt, type Dt1Message } from "./sysex";

const PATCH_CHOICE_FIRST = 0x02; // System Common starts at 00 00 00 00
const PATCH_CHOICE_LAST = 0x05;

// Whether a DT1 from the JV writes any of the patch-choice bytes.
export function choosesPatch(dt: Pick<Dt1Message, "addr" | "data">): boolean {
  const first = addrToInt(dt.addr);
  const last = first + dt.data.length - 1;
  return first <= PATCH_CHOICE_LAST && last >= PATCH_CHOICE_FIRST;
}
