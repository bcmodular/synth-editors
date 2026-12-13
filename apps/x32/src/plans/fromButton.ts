// A plan from a panel's button, applied without asking: the button is the user's say-so, where the chat's reading of a
// sentence might not be. It is still guarded, read back and undoable.

import type { Plan, PlanContext } from "../core/planner";

export const fromButton = (make: (ctx: PlanContext) => Plan) => (ctx: PlanContext): Plan => ({ ...make(ctx), confirm: null });
