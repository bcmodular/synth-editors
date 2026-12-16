import { describe, expect, it } from "vitest";
import { defaultDesk } from "../../e2e/rig";
import { fx } from "./addresses";
import { findSlot, loadEffect, setEffectParam } from "./fxPlanner";
import { Refused, type PlanContext } from "./planner";
import { deriveRig } from "./rig";

// The example studio: FX 1 is a Hall on the Reverb bus, FX 2 a Stereo Delay on the Delay bus, the rest are empty.
function studio(): PlanContext & { set: (address: string, value: number | string) => void } {
  const values = new Map([...defaultDesk()].map(([a, arg]) => [a, arg.value as number | string]));
  return { get: (a) => values.get(a), set: (a, v) => void values.set(a, v) };
}

const refusal = (work: () => unknown): string => {
  try {
    work();
  } catch (e) {
    if (e instanceof Refused) return e.message;
    throw e;
  }
  return "";
};

describe("finding a slot", () => {
  const rig = deriveRig(studio().get);

  it("takes a number, with or without FX", () => {
    expect(findSlot(rig, "FX 3").slot).toBe(3);
    expect(findSlot(rig, "fx16").slot).toBe(16);
    expect(findSlot(rig, "2").slot).toBe(2);
  });

  it("takes the bus an effect is on", () => {
    expect(findSlot(rig, "reverb").slot).toBe(1);
    expect(findSlot(rig, "Delay").slot).toBe(2);
  });

  it("refuses anything else", () => {
    expect(refusal(() => findSlot(rig, "FX 17"))).toMatch(/No effect at "FX 17"/);
    expect(refusal(() => findSlot(rig, "Koala"))).toMatch(/No effect at "Koala"/);
  });
});

describe("loading an effect", () => {
  it("writes the slot's model, after confirmation, and can't be undone", () => {
    const plan = loadEffect(studio(), { target: "FX 4", effect: "tape delay" });
    expect(plan.summary).toBe("Load Tape Delay (TAPE-DL) into FX 4");
    expect(plan.changes).toEqual([{ param: fx(4).model, value: "TAPE-DL", what: "FX 4 → Tape Delay (TAPE-DL)", from: "NONE" }]);
    expect(plan.confirm).toBe("It loads an effect into an empty slot");
    expect(plan.permanent).toBe(true);
  });

  it("says what it replaces", () => {
    const plan = loadEffect(studio(), { target: "Reverb", effect: "VSS3" });
    expect(plan.confirm).toBe("It replaces Hall Reverb (HALL) and its settings, and can't be undone from here");
  });

  it("has nothing to write when the slot already holds the effect", () => {
    expect(loadEffect(studio(), { target: "FX 1", effect: "HALL" }).changes).toEqual([]);
  });

  it("keeps the premium effects to slots 1-8", () => {
    expect(refusal(() => loadEffect(studio(), { target: "FX 9", effect: "HALL" }))).toBe(
      "Hall Reverb only loads in FX 1-8; FX 9 takes the standard effects and channel strips",
    );
    expect(loadEffect(studio(), { target: "FX 9", effect: "TAPE" }).changes).toHaveLength(1);
  });

  it("keeps a slot on a bus named for a kind of effect to that kind", () => {
    expect(refusal(() => loadEffect(studio(), { target: "FX 1", effect: "ST-DL" }))).toBe(
      "FX 1 is the effect on the Reverb bus, so it stays a reverb; Stereo Delay isn't one",
    );
    expect(refusal(() => loadEffect(studio(), { target: "Delay", effect: "Chorus" }))).toMatch(/stays a delay/);
    expect(loadEffect(studio(), { target: "Delay", effect: "BBD-DL" }).changes).toHaveLength(1);
  });

  it("refuses an effect the desk doesn't have, and the empty one", () => {
    expect(refusal(() => loadEffect(studio(), { target: "FX 4", effect: "Wobbulator" }))).toBe('The Wing has no effect called "Wobbulator"');
    expect(refusal(() => loadEffect(studio(), { target: "FX 4", effect: "NONE" }))).toMatch(/no effect called/);
  });
});

describe("setting a parameter", () => {
  it("writes the loaded effect's parameter in its own unit, straight away", () => {
    const plan = setEffectParam(studio(), { target: "Delay", param: "time", value: 375 });
    expect(plan.summary).toBe("Set FX 2 (Stereo Delay) time to 375 ms");
    expect(plan.confirm).toBeNull();
    expect(plan.changes).toHaveLength(1);
    expect(plan.changes[0]).toMatchObject({ param: { address: "/fx/2/time", type: "f" }, value: 375, what: "FX 2 time 375 ms", unit: "ms", from: 1 });
    expect(plan.changes[0]?.tolerance).toBeCloseTo(0.51, 2);
  });

  it("takes a parameter by its label, and a choice in any case", () => {
    const plan = setEffectParam(studio(), { target: "FX 2", param: "Factor", value: "3/8" });
    expect(plan.changes[0]).toMatchObject({ param: { address: "/fx/2/fact", type: "s" }, value: "3/8" });
    expect(setEffectParam(studio(), { target: "FX 2", param: "mode", value: "x" }).changes[0]?.value).toBe("X");
  });

  it("allows a log parameter a step of its own size", () => {
    const plan = setEffectParam(studio(), { target: "FX 1", param: "decay", value: 2 });
    expect(plan.changes[0]?.tolerance).toBeGreaterThan(0.02);
    expect(plan.changes[0]?.tolerance).toBeLessThan(0.05);
  });

  it("sets the slot's own mix", () => {
    const plan = setEffectParam(studio(), { target: "FX 1", param: "fxmix", value: 80 });
    expect(plan.changes[0]).toMatchObject({ param: { address: "/fx/1/fxmix", type: "f" }, value: 80, from: 100 });
  });

  it("has nothing to write when the desk already has the value", () => {
    const desk = studio();
    desk.set("/fx/2/time", 375.2);
    expect(setEffectParam(desk, { target: "FX 2", param: "time", value: 375 }).changes).toEqual([]);
  });

  it("refuses a value outside the range, or not a choice", () => {
    expect(refusal(() => setEffectParam(studio(), { target: "FX 2", param: "time", value: 9000 }))).toBe("time goes from 1 to 3000 ms");
    expect(refusal(() => setEffectParam(studio(), { target: "FX 2", param: "mode", value: "ping" }))).toBe("mode is one of: ST, X or M");
  });

  it("refuses a parameter the effect doesn't have", () => {
    expect(refusal(() => setEffectParam(studio(), { target: "FX 1", param: "time", value: 100 }))).toMatch(/^Hall Reverb has no "time"\. It has: pdel, size, dcy/);
  });

  it("refuses an empty slot, and an effect it doesn't know", () => {
    expect(refusal(() => setEffectParam(studio(), { target: "FX 5", param: "time", value: 100 }))).toBe("FX 5 is empty; load an effect first");
    const desk = studio();
    desk.set("/fx/5/mdl", "NEWFX");
    expect(refusal(() => setEffectParam(desk, { target: "FX 5", param: "time", value: 100 }))).toMatch(/doesn't know the parameters of NEWFX/);
  });
});
