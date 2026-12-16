// The loop guard (docs/wing-spec.md), checked on the desk as a plan would leave it: a device's return is never sent
// to its own feed, the bus named for it. A plan is refused if it makes a loop that wasn't there before, so a loop
// made by hand doesn't block every other change. (The X32's second guard has no counterpart: there are no FX
// returns to send back into their own effect. The third, a send effect keeping its kind, is in fxPlanner.ts.)

import { deriveRig, stripLabel, type Lookup } from "./rig";
import type { DeskValue } from "./value";

export interface Proposed {
  param: { address: string };
  value: DeskValue;
}

// The desk as it would be after the writes.
export function overlay(get: Lookup, writes: Proposed[]): Lookup {
  const after = new Map(writes.map((w) => [w.param.address, w.value]));
  return (a) => (after.has(a) ? after.get(a) : get(a));
}

export function loops(get: Lookup): string[] {
  return deriveRig(get).destinations.flatMap((d) => {
    const back = d.deviceReturn;
    const looped = back?.sends.some((x) => x.bus === d.n);
    return back && looped ? [`${back.name} (${stripLabel(back)}) would be sent to its own feed, ${d.name}`] : [];
  });
}

// Loops the writes would make that the desk doesn't have now.
export function newLoops(get: Lookup, writes: Proposed[]): string[] {
  const before = new Set(loops(get));
  return loops(overlay(get, writes)).filter((l) => !before.has(l));
}
