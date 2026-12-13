import { describe, expect, it } from "vitest";
import { studioDesk, studioRig, studioShared } from "../../e2e/studio";
import type { DeskValue } from "./cache";
import { desiredTargets } from "./desired";
import { chatAllowed } from "./operator";
import { Refused, type Plan, type PlanContext } from "./planner";
import { planSetup } from "./setupPlan";
import { isTakenOver, liveRig, takeoverPlan, takeovers } from "./takeover";

// The studio as the rig file sets it up, with the extra inputs it allows.
function desk(): PlanContext & { values: Map<string, DeskValue>; apply: (p: Plan) => void } {
  const values = new Map([...studioDesk(studioRig)].map(([a, arg]) => [a, arg.value as DeskValue]));
  return {
    values,
    get: (a) => values.get(a),
    shared: studioShared,
    takeovers: takeovers(studioRig),
    apply: (p) => p.changes.forEach((c) => values.set(c.param.address, c.value)),
  };
}

const rows = (p: Plan) => p.changes.map((c) => [c.param.address, c.value]);

describe("takeoverPlan", () => {
  it("puts an extra input on a DAW return's channels: input, name, colour and icon", () => {
    const plan = takeoverPlan(desk(), { input: "JV-2080 Dir1", on: true });
    expect(plan.summary).toBe("Put JV-2080 Dir1 on ch 25-26 instead of DAW 5-6");
    expect(rows(plan)).toEqual(expect.arrayContaining([
      ["/config/userrout/in/25", 11], ["/config/userrout/in/26", 12], // XLR 11-12
      ["/ch/25/config/name", "JV-2080 Dir1"], ["/ch/26/config/name", "JV-2080 Dir1"], ["/ch/25/config/color", 2],
    ]));
    expect(plan.confirm).not.toBeNull();
  });

  it("puts the DAW return back, found by either name", () => {
    const ctx = desk();
    ctx.apply(takeoverPlan(ctx, { input: "TR-8S Out 3", on: true }));
    expect(ctx.get("/config/userrout/in/29")).toBe(45); // SD16 input 13
    const back = takeoverPlan(ctx, { input: "DAW 9", on: false });
    expect(back.summary).toBe("Put DAW 9 back on ch 29 instead of TR-8S Out 3");
    ctx.apply(back);
    expect([ctx.get("/config/userrout/in/29"), ctx.get("/ch/29/config/name")]).toEqual([137, "DAW 9"]); // card in 9
  });

  it("plans nothing when it's already so, and names the extra inputs when one isn't known", () => {
    expect(takeoverPlan(desk(), { input: "TR-8S Out 4", on: false }).changes).toEqual([]);
    expect(() => takeoverPlan(desk(), { input: "TR-8S Out 9", on: true })).toThrow(Refused);
    expect(() => takeoverPlan(desk(), { input: "TR-8S Out 9", on: true })).toThrow(/Extra inputs: JV-2080 Dir1 \(instead of DAW 5-6\)/);
  });

  it("is within the chat's allowed list", () => {
    const allowed = chatAllowed(studioShared, takeovers(studioRig));
    for (const c of takeoverPlan(desk(), { input: "JV-2080 Dir2", on: true }).changes) {
      expect(allowed.some((r) => r.test(c.param.address)), c.param.address).toBe(true);
    }
    expect(allowed.some((r) => r.test("/config/userrout/in/03"))).toBe(false); // the JV-2080's own channels stay put
  });
});

describe("liveRig", () => {
  it("treats a channel taken over as set up, not as drift", () => {
    const ctx = desk();
    const plan = takeoverPlan(ctx, { input: "TR-8S Out 5", on: true });
    ctx.apply(plan);
    const taken = takeovers(studioRig).find((s) => s.name === "DAW 11")!;
    expect(isTakenOver(ctx.get, taken)).toBe(true);
    const touched = new Set(plan.changes.map((c) => c.param.address));
    const drift = (targets: ReturnType<typeof desiredTargets>) =>
      planSetup(targets, ctx.get).changes.filter((c) => touched.has(c.param.address));
    expect(drift(desiredTargets(studioRig)).length).toBeGreaterThan(0);
    expect(drift(desiredTargets(liveRig(studioRig, ctx.get)))).toEqual([]);
  });
});
