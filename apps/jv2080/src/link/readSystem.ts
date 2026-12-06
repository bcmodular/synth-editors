// Reads the JV's System Common state (core/system.ts): one RQ1, and the DT1 that answers it, or undefined if none
// comes. SysEx reaches the JV whatever its patch channel, so this is how the editor learns the channel to choose
// patches on, and checks that a patch it chose is the one the JV holds.

import { addrToInt, parseDt1, rq1 } from "../core/sysex";
import { SYSTEM_STATE, systemState, type SystemState } from "../core/system";
import type { JvLink } from "./useJvLink";

const REPLY_MS = 1000;

export function readSystem(link: Pick<JvLink, "send" | "subscribe" | "device">): Promise<SystemState | undefined> {
  const want = addrToInt([...SYSTEM_STATE.addr]);
  return new Promise((resolve) => {
    const done = (s: SystemState | undefined) => {
      clearTimeout(timer);
      off();
      resolve(s);
    };
    const off = link.subscribe((msg) => {
      const dt = parseDt1(msg);
      const answers = dt?.checksumOk && addrToInt(dt.addr) === want && dt.data.length === SYSTEM_STATE.size;
      if (answers) done(systemState(dt.data));
    });
    const timer = setTimeout(() => done(undefined), REPLY_MS);
    link.send(rq1([...SYSTEM_STATE.addr], SYSTEM_STATE.size, link.device), "RQ1 System Common state");
  });
}
