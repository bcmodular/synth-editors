// What a plan is (docs/wing-spec.md, "Still to port"): the values to write for one thing the user asked for, worked
// out from the desk as it is now, with whether a person has to confirm it first. Nothing is written here.

import { sameValue, type Write } from "./applier";
import { newLoops } from "./guards";
import type { Lookup } from "./rig";
import type { DeskValue } from "./value";

export interface PlanChange extends Write {
  from: DeskValue | undefined; // undefined: the app hasn't read it
}

export interface Plan {
  summary: string;
  changes: PlanChange[];
  confirm: string | null; // why a person must confirm it first; null: applied straight away
  permanent?: boolean; // can't be undone from here (an effect load replaces every setting of the slot)
}

export interface PlanContext {
  get: Lookup;
}

export class Refused extends Error {
  constructor(reason: string) {
    super(reason);
    this.name = "Refused";
  }
}

// A write as a plan's change, or nothing if the desk already has the value.
export function change(get: Lookup, w: Write): PlanChange[] {
  const from = get(w.param.address);
  return sameValue(from, w.value, w.tolerance) ? [] : [{ ...w, from }];
}

// A plan that passed the loop guard; one that would make a feedback loop is refused.
export function guarded(ctx: PlanContext, plan: Plan): Plan {
  const made = newLoops(ctx.get, plan.changes);
  if (made.length) throw new Refused(`Refused: ${made[0]}, a feedback loop`);
  return plan;
}

const movedSince = (get: Lookup, c: PlanChange): boolean => !sameValue(get(c.param.address), c.value, c.tolerance);

// The plan that puts back what an applied plan changed. Values the app never read can't be put back; if any of the
// rest was changed again since, the undo waits for confirmation.
export function undoPlan(ctx: PlanContext, applied: Plan): Plan {
  const known = applied.changes.filter((c) => c.from !== undefined);
  const changes = known.flatMap((c) => change(ctx.get, { ...c, value: c.from as DeskValue, what: `${c.what}: back as it was` }));
  const moved = known.some((c) => movedSince(ctx.get, c));
  return guarded(ctx, { summary: `Undo: ${applied.summary}`, changes, confirm: moved ? "Something it set has been changed since" : null });
}
