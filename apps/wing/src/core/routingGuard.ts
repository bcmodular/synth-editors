// The routing guard (docs/wing-spec.md, "Routing guard"): of everything the rig file asks for, the part that is
// routing, and what the desk has now that differs from it. A routing change made by mistake on the desk or in WING
// Edit is easy to miss and hard to find, so the app watches for it. Pure: the desk's values come in through a lookup.

import { sameValue } from "./applier";
import type { Lookup } from "./rig";
import type { Change, Target } from "./setupPlan";

// Names, colours and levels are for whoever is mixing: changing one isn't a routing mistake.
const NOT_ROUTING = /\/(name|col|clink|fdr|lvl)$/;

export const routingTargets = (targets: Target[]): Target[] => targets.filter((t) => !NOT_ROUTING.test(t.param.address));

// What has moved. A setting the app hasn't read yet isn't drift.
export function routingDrift(targets: Target[], get: Lookup): Change[] {
  return routingTargets(targets).flatMap((t) => {
    const from = get(t.param.address);
    return from === undefined || sameValue(from, t.value, t.tolerance) ? [] : [{ ...t, from }];
  });
}

// More than this is not a slip of the finger but a desk that was never set up (or a new rig file): that is for the
// Setup panel, which asks for a snapshot first.
export const RESTORE_LIMIT = 12;

// Names one state of drift, so that "ignore" lasts until something else moves.
export const driftKey = (drift: Change[]): string => drift.map((c) => `${c.param.address}=${String(c.from)}`).sort().join("\n");
