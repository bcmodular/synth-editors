import { describe, expect, it } from "vitest";
import { insertEffect, removeInsert } from "./insertPlanner";
import { refusal, studio } from "./testStudio";

describe("inserting an effect on a source", () => {
  it("loads it into the highest free slot, sets how wet it is, and puts it after the source's processing", () => {
    const plan = insertEffect(studio(), { source: "TD-3-MO", effect: "Tape Delay" });
    expect(plan.summary).toBe("Put Tape Delay (TAPE-DL) on TD-3-MO as an insert, in FX 8");
    expect(plan.confirm).toBe("It changes an insert and loads an effect, and can't be undone from here");
    expect(plan.permanent).toBe(true);
    expect(plan.changes.map((c) => [c.param.address, c.value, c.step])).toEqual([
      ["/fx/8/mdl", "TAPE-DL", 1],
      ["/fx/8/fxmix", 30, 2],
      ["/ch/12/postins/ins", "FX8", 3],
      ["/ch/12/postins/on", 1, 3],
    ]);
  });

  it("puts a standard effect in the standard slots, all effect", () => {
    const plan = insertEffect(studio(), { source: "Guitar", effect: "UK Rock Amp" });
    expect(plan.changes.map((c) => [c.param.address, c.value])).toEqual([
      ["/fx/16/mdl", "UKROCK"], ["/fx/16/fxmix", 100], ["/ch/9/postins/ins", "FX16"], ["/ch/9/postins/on", 1],
    ]);
  });

  it("takes settings over the defaults, checked against their ranges", () => {
    const plan = insertEffect(studio(), { source: "TD-3-MO", effect: "TAPE-DL", params: { time: 300, fxmix: 45 } });
    expect(plan.changes.map((c) => [c.param.address, c.value])).toContainEqual(["/fx/8/time", 300]);
    expect(plan.changes.map((c) => [c.param.address, c.value])).toContainEqual(["/fx/8/fxmix", 45]);
    expect(refusal(() => insertEffect(studio(), { source: "TD-3-MO", effect: "TAPE-DL", params: { time: 5 } }))).toBe("time goes from 60 to 650 ms");
  });

  it("uses the other insert point when one is taken, and refuses when both are", () => {
    const desk = studio();
    desk.set("/ch/12/postins/ins", "FX5");
    expect(insertEffect(desk, { source: "TD-3-MO", effect: "TAPE" }).changes.map((c) => c.param.address)).toContain("/ch/12/preins/ins");
    desk.set("/ch/12/preins/ins", "FX6");
    expect(refusal(() => insertEffect(desk, { source: "TD-3-MO", effect: "TAPE" }))).toBe("TD-3-MO has an insert at both insert points already; take one off first");
  });

  it("gives an aux input its one insert point", () => {
    expect(insertEffect(studio(), { source: "Phone", effect: "TAPE" }).changes.map((c) => c.param.address)).toContain("/aux/1/preins/ins");
  });

  it("refuses when no slot that can hold the effect is free", () => {
    const desk = studio();
    for (let slot = 3; slot <= 8; slot++) desk.set(`/ch/${slot}/postins/ins`, `FX${slot}`);
    expect(refusal(() => insertEffect(desk, { source: "TD-3-MO", effect: "Tape Delay" }))).toBe("No free FX slot can hold Tape Delay: FX 1-8 are in use");
  });
});

describe("taking an insert off", () => {
  it("switches it out and empties the insert point, leaving the slot's effect", () => {
    const desk = studio();
    desk.set("/ch/12/postins/ins", "FX8");
    desk.set("/ch/12/postins/on", 1);
    const plan = removeInsert(desk, { source: "TD-3-MO" });
    expect(plan.summary).toBe("Take FX 8 off TD-3-MO");
    expect(plan.confirm).toBe("It changes an insert");
    expect(plan.changes.map((c) => [c.param.address, c.value])).toEqual([["/ch/12/postins/on", 0], ["/ch/12/postins/ins", "NONE"]]);
  });

  it("refuses a source with no insert", () => {
    expect(refusal(() => removeInsert(studio(), { source: "S-1" }))).toBe("S-1 has no insert");
  });
});
