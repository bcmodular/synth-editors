// Reads the JV's System Common state (core/system.ts): one RQ1, and the DT1 that answers it, or undefined if none
// comes. SysEx reaches the JV whatever its patch channel, so this is how the editor learns the channel to choose
// patches on, and checks that a patch it chose is the one the JV holds.

import { SYSTEM_STATE, systemState, type SystemState } from "../core/system";
import { ask, type AskLink } from "./ask";

export async function readSystem(link: AskLink): Promise<SystemState | undefined> {
  const data = await ask(link, { addr: [...SYSTEM_STATE.addr], size: SYSTEM_STATE.size, label: "System Common state" });
  return data && systemState(data);
}
