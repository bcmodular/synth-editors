// The JV's Sound Mode as it last said, and whether that is the mode the tab showing wants. It is read once the ports
// are known and whenever the window comes to the front, and heard in any DT1 the JV sends for it: the answers to the
// editor's own reads, and a change on its panel too if the JV sends one with Tx Edit Data on (not yet seen on the JV).

import { useEffect, useState } from "react";
import { addrToInt, parseDt1 } from "../core/sysex";
import { PATCH_MODE, PERFORMANCE_MODE, readSoundMode } from "../link/soundMode";
import type { JvLink } from "../link/useJvLink";

// The Sound Mode a message from the JV carries, if it is a DT1 that starts at System Common's first byte.
export function soundModeIn(msg: number[]): number | undefined {
  const dt = parseDt1(msg);
  if (!dt?.checksumOk) return undefined;
  return addrToInt(dt.addr) === 0 ? dt.data[0] : undefined;
}

export function useJvMode(link: JvLink, connected: boolean) {
  const [mode, setMode] = useState<number>();
  const { subscribe, send, device } = link;
  useEffect(() => {
    if (!connected) return setMode(undefined);
    const off = subscribe((msg) => {
      const heard = soundModeIn(msg);
      if (heard !== undefined) setMode(heard);
    });
    const read = () => void readSoundMode({ subscribe, send, device });
    read();
    window.addEventListener("focus", read);
    return () => {
      off();
      window.removeEventListener("focus", read);
    };
  }, [connected, subscribe, send, device]);
  return mode;
}

const MODE_NAMES = ["Performance", "Patch", "GM"];

// The name of the mode the JV is in when it isn't the tab's: Performance mode for the Performance tab (judged once the
// tab has put the JV there), Patch mode otherwise. Null when it is as wanted or not known.
export function wrongModeName(mode: number | undefined, performing: boolean, entered: boolean): string | null {
  if (mode === undefined) return null;
  if (performing && !entered) return null;
  const wanted = performing ? PERFORMANCE_MODE : PATCH_MODE;
  return mode === wanted ? null : MODE_NAMES[mode] ?? "another";
}
