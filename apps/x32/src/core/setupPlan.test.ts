import { describe, expect, it } from "vitest";
import studio from "../../rig/studio.json";
import { desiredTargets } from "./desired";
import { parseRigFile } from "./rigFile";
import { applyOrder, driftText, manualSteps, planSetup, show, showOf } from "./setupPlan";

const rig = parseRigFile(studio);
const targets = desiredTargets(rig);

describe("planSetup", () => {
  it("lists every target on a desk that doesn't answer, grouped by area", () => {
    const plan = planSetup(targets, () => undefined);
    expect(plan.changes).toHaveLength(targets.length);
    expect(plan.byArea.routing.length).toBe(36);
    expect(plan.byArea.fx.length).toBe(25); // 8 feeds, 4 types, 13 parameters
    expect(plan.unchanged).toBe(0);
  });

  it("leaves out what already matches", () => {
    const desk = new Map(targets.map((t) => [t.param.address, t.value]));
    desk.set("/ch/19/config/name", "");
    const plan = planSetup(targets, (a) => desk.get(a));
    expect(plan.changes.map((c) => [c.what, c.from, c.value])).toEqual([['ch 19 named "TD-3-MO"', "", "TD-3-MO"]]);
    expect(plan.unchanged).toBe(targets.length - 1);
  });

  it("matches effect parameters within the desk's rounding, and writes them all again when the type changes", () => {
    const desk = new Map(targets.map((t) => [t.param.address, t.value]));
    desk.set("/fx/3/par/02", (desk.get("/fx/3/par/02") as number) + 0.005);
    expect(planSetup(targets, (a) => desk.get(a)).changes).toEqual([]);
    desk.set("/fx/3/type", 4); // CHAM
    const changes = planSetup(targets, (a) => desk.get(a)).changes.map((c) => c.what);
    const decay = planSetup(targets, (a) => desk.get(a)).changes.find((c) => c.what === "FX 3 Decay 4 s")!;
    expect(showOf(decay, decay.value)).toBe("4 s"); // in its own units, not as a fader level
    expect(changes).toEqual(["FX 3 → Hall Reverb (HALL)", "FX 3 Pre Delay 80 ms", "FX 3 Decay 4 s", "FX 3 Lo Cut 350 Hz", "FX 3 Hi Cut 8000 Hz"]);
  });

  it("orders writes routing first and names last", () => {
    const order = applyOrder(planSetup(targets, () => undefined).changes).map((c) => c.step);
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBe(1);
    expect(order.at(-1)).toBe(6);
  });

  it("turns phantom notes into manual steps", () => {
    expect(manualSteps(rig)[0]).toBe("Mic: phantom power, check: only if the mic is a condenser (switch it in X32-Edit; the app never does)");
    expect(manualSteps(rig)).toContain(rig.manual[0]);
  });

  it("shows values for people", () => {
    expect(show(undefined)).toBe("(no answer)");
    expect(show("P-6")).toBe('"P-6"');
    expect(show(3)).toBe("3");
    expect(show(0, "f")).toBe("-∞");
    expect(show(0, "i")).toBe("0");
  });

  it("says what differs in a few lines for the chat", () => {
    expect(driftText(planSetup(targets, (a) => new Map(targets.map((t) => [t.param.address, t.value])).get(a)))).toMatch(/^The desk matches the rig file/);
    const text = driftText(planSetup(targets, () => undefined));
    expect(text).toMatch(/settings differ from the rig file; 0 match\.\n- input routing: 36 settings, e\.g\. /);
    expect(text).toContain("The Setup panel's Apply sets them");
  });
});
