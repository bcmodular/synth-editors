// The JV's Sound Mode (System Common 00 00 00 00): PERFORMANCE, PATCH or GM. Set with a DT1 and read back, since the
// JV takes a moment to change (it answers once it has: it handles MIDI in order). On the JV 2026-12-08: the temporary
// patch and the temporary performance both survive a change of mode and back.

import { dt1, type Address } from "../core/sysex";
import { ask, type AskLink } from "./ask";

export const PERFORMANCE_MODE = 0;
export const PATCH_MODE = 1;

const SOUND_MODE: Address = [0x00, 0x00, 0x00, 0x00];
const TRIES = 3;

export async function readSoundMode(link: AskLink): Promise<number | undefined> {
  return (await ask(link, { addr: SOUND_MODE, size: 1, label: "Sound Mode" }))?.[0];
}

// True once the JV says it is in `mode`.
export async function setSoundMode(link: AskLink, mode: number): Promise<boolean> {
  link.send(dt1(SOUND_MODE, [mode], link.device), "DT1 Sound Mode");
  for (let i = 0; i < TRIES; i++) {
    if ((await readSoundMode(link)) === mode) return true;
  }
  return false;
}
