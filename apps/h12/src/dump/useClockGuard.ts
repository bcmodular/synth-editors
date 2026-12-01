// The clock guard over the H12 link (core/clockGuard.ts, through settings/useWriter.ts): which inputs other than the
// Nome II's let clock through, and blocking it on them, with the same read-back, backup and refusals as any change.

import { useCallback } from "react";
import { blockClockPlan, clockOpen, CLOCK_GUARD_SETTINGS } from "../core/clockGuard";
import { mapperFormatProblem } from "../core/status";
import type { HubState } from "../hub/useHub";
import { useWriter, type Wording, type WriterSpec } from "../settings/useWriter";

// Firmware 5.0 may store filters differently: the same guard as targets and sync modes.
const SPEC: WriterSpec = { list: CLOCK_GUARD_SETTINGS, backupKey: "h12.clockBackup",
  guard: (hub) => mapperFormatProblem(hub.firmware) };

const WHAT = "clock on every input but the Nome II's";
const WORDING: Wording = { doing: `Blocking ${WHAT}`, done: `Blocked ${WHAT}`, stopped: `Stopped blocking ${WHAT}`,
  unchanged: `Clock is already blocked on every input but the Nome II's` };

export function useClockGuard(hub: HubState, note: (text: string) => void = () => undefined) {
  const { current, apply, ...writer } = useWriter(hub, SPEC, note);
  const block = useCallback(() => apply(WORDING, blockClockPlan), [apply]);
  return { open: clockOpen(current), block, ...writer };
}

export type ClockGuard = ReturnType<typeof useClockGuard>;
