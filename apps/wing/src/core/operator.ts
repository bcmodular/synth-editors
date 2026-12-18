// Plans from the panels (and, later, the chat) go through here: a plan that needs confirming is held until the user
// presses Apply; the rest are applied straight away. Applied plans go on the undo stack. Writes go through the
// applier, under the allowed list, and are read back.

import { applyChanges, type ApplyResult, type DeskIO, type Mismatch } from "./applier";
import { undoPlan, type Plan, type PlanContext } from "./planner";

// What the app may write is listed here and nowhere else: never faders, preamps, phantom power or routing
// (docs/wing-spec.md). First, an FX slot's model, its mix and the loaded model's own parameters.
export const FX_ALLOWED: RegExp[] = [/^\/fx\/([1-9]|1[0-6])\/[^/]+$/];
// A send's switch and level, from a channel or an aux input. Not its tap point.
export const SENDS_ALLOWED: RegExp[] = [/^\/(ch|aux)\/\d+\/send\/\d+\/(on|lvl)$/];
// A channel's or aux input's insert points: which FX slot, and whether it's switched in.
export const INSERTS_ALLOWED: RegExp[] = [/^\/(ch|aux)\/\d+\/(pre|post)ins\/(on|ins)$/];
// The switch between a channel's input and its alternate input (a recording played back). Not what either is.
export const PLAYBACK_ALLOWED: RegExp[] = [/^\/(ch|aux)\/\d+\/in\/set\/(altsrc|srcauto)$/];
// Everything the app may write.
export const APP_ALLOWED: RegExp[] = [...FX_ALLOWED, ...SENDS_ALLOWED, ...INSERTS_ALLOWED, ...PLAYBACK_ALLOWED];

export type Outcome =
  | { kind: "applied"; plan: Plan; result: ApplyResult }
  | { kind: "nothing"; plan: Plan } // already as asked
  | { kind: "waiting"; plan: Plan } // held for the user to confirm
  | { kind: "mismatch"; plan: Plan; mismatch: Mismatch }
  | { kind: "offline"; plan: Plan };

export interface OperatorDesk extends DeskIO {
  connected(): boolean;
}

interface Held {
  plan: Plan;
  undoable: boolean;
}

export class Operator {
  private held: Held | null = null;
  private readonly undoStack: Plan[] = [];
  private readonly listeners = new Set<() => void>();

  constructor(private readonly desk: OperatorDesk, private readonly allowed: RegExp[]) {}

  get pending(): Plan | null {
    return this.held?.plan ?? null;
  }

  get lastApplied(): Plan | null {
    return this.undoStack.at(-1) ?? null;
  }

  onChange(listener: () => void): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  // Apply a plan now, or hold it for confirmation. A new plan replaces one still waiting.
  async propose(plan: Plan): Promise<Outcome> {
    if (!plan.changes.length) return this.settle({ kind: "nothing", plan });
    return this.holdOrApply({ plan, undoable: !plan.permanent });
  }

  // Apply at once, without asking and without going on the undo stack (the tempo button: the press is the
  // confirmation, and the next press sets it again).
  async applyNow(plan: Plan): Promise<Outcome> {
    if (!plan.changes.length) return this.settle({ kind: "nothing", plan });
    return this.apply({ plan, undoable: false });
  }

  async confirm(): Promise<Outcome | null> {
    const held = this.held;
    if (!held) return null;
    this.held = null;
    return this.apply(held);
  }

  cancel(): void {
    this.held = null;
    this.changed();
  }

  // Undo the last applied plan. If its values were changed since, the undo is held for confirmation.
  async undo(ctx: PlanContext): Promise<Outcome | null> {
    const last = this.undoStack.pop();
    if (!last) return null;
    const plan = undoPlan(ctx, last);
    if (!plan.changes.length) return this.settle({ kind: "nothing", plan });
    return this.holdOrApply({ plan, undoable: false });
  }

  private holdOrApply(held: Held): Promise<Outcome> | Outcome {
    if (!held.plan.confirm) return this.apply(held);
    this.held = held;
    return this.settle({ kind: "waiting", plan: held.plan });
  }

  private async apply({ plan, undoable }: Held): Promise<Outcome> {
    if (!this.desk.connected()) return this.settle({ kind: "offline", plan });
    const result = await applyChanges(this.desk, plan.changes, this.allowed);
    const mismatch = result.mismatches[0];
    if (mismatch) return this.settle({ kind: "mismatch", plan, mismatch });
    if (undoable) this.undoStack.push(plan);
    return this.settle({ kind: "applied", plan, result });
  }

  private settle(outcome: Outcome): Outcome {
    this.changed();
    return outcome;
  }

  private changed(): void {
    for (const l of this.listeners) l();
  }
}
