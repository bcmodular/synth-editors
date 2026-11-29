import { describe, expect, it } from "vitest";
import { studioDesk, studioRig, studioShared } from "../../e2e/studio";
import type { DeskValue } from "./cache";
import { fromDesk, EFFECTS, toDesk, typeName, typeValue } from "./effects";
import { insertFx, removeInsert, setFxParam, setFxType } from "./fxPlanner";
import type { Plan, PlanContext } from "./planner";

// The studio desk; with freeFx4, bus 7-8 renamed "FX 4" (no kind), as if the rig left FX 4 for inserts.
function desk(freeFx4 = false): PlanContext & { values: Map<string, DeskValue>; apply: (p: Plan) => void } {
  const values = new Map([...studioDesk()].map(([a, arg]) => [a, arg.value as DeskValue]));
  if (freeFx4) for (const n of ["07", "08"]) values.set(`/bus/${n}/config/name`, "FX 4");
  if (freeFx4) values.set("/fx/4/type", 13); // CRS, as from the factory
  return {
    values, get: (a) => values.get(a), shared: studioShared, feeds: studioRig.fx,
    apply: (p) => p.changes.forEach((c) => values.set(c.param.address, c.value)),
  };
}

const writes = (p: Plan) => Object.fromEntries(p.changes.map((c) => [c.param.address, c.value]));

describe("effects tables", () => {
  it("names types per slot range and scales parameters both ways", () => {
    expect(typeName({ slot: 1, value: 10 })).toBe("Stereo Delay (DLY)");
    expect(typeName({ slot: 5, value: 0 })).toBe("Dual GEQ (GEQ2)");
    expect([typeValue({ slot: 1 }, "dly"), typeValue({ slot: 1 }, "Stereo Delay"), typeValue({ slot: 5 }, "DLY")]).toEqual([10, 10, null]);
    const time = EFFECTS.DLY!.params[1]!;
    expect(toDesk({ def: time, value: 250 })).toBeCloseTo(249 / 2999, 6);
    expect(fromDesk(time, toDesk({ def: time, value: 250 }))).toBe("250 ms");
    const decay = EFFECTS.HALL!.params[1]!;
    expect(fromDesk(decay, toDesk({ def: decay, value: 2.5 }))).toBe("2.5 s");
    expect(toDesk({ def: EFFECTS.DLY!.params[3]!, value: "3/2" })).toBe(6);
    expect(() => toDesk({ def: EFFECTS.DLY!.params[2]!, value: "wide" })).toThrow("Mode takes ST, X, M");
  });
});

describe("insertFx", () => {
  it("never takes the slot of a bus named for an effect: the studio's are all reverbs and a delay", () => {
    expect(() => insertFx(desk(), { source: "TD-3-MO", effect: "DLY" })).toThrow("No free FX slot can hold DLY");
  });

  it("puts a delay on the TD-3 in a free slot, after asking (acceptance 5, without the tempo)", () => {
    const ctx = desk(true);
    const plan = insertFx(ctx, { source: "TD-3-MO", effect: "DLY" });
    expect(plan.summary).toBe("Put Stereo Delay (DLY) on TD-3-MO as an insert, in FX 4; FX 4 stops being fed by bus 7-8");
    expect(plan.confirm).not.toBeNull();
    const w = writes(plan);
    expect(w).toMatchObject({ "/fx/4/source/l": 0, "/fx/4/type": 10, "/fx/4/par/03": 0, "/fx/4/par/04": 6, "/ch/03/insert/sel": 7, "/ch/03/insert/on": 1 });
    expect(w["/fx/4/par/01"]).toBeCloseTo(0.3, 6); // mix 30 %
    expect(plan.changes.map((c) => c.step)).toEqual([...plan.changes.map((c) => c.step)].sort());
  });

  it("puts a stereo source's sides on the effect's two sides", () => {
    const w = writes(insertFx(desk(true), { source: "TB-3", effect: "Stereo Chorus" }));
    expect([w["/ch/11/insert/sel"], w["/ch/12/insert/sel"]]).toEqual([7, 8]);
  });

  it("refuses what can't be an insert", () => {
    expect(() => insertFx(desk(true), { source: "TD-3-MO", effect: "HALL" })).toThrow("has no dry/wet mix");
    expect(() => insertFx(desk(true), { source: "Rev 1 Rtn", effect: "DLY" })).toThrow("only channels have an insert point");
    expect(() => insertFx(desk(true), { source: "TD-3-MO", effect: "Rotary Speaker" })).toThrow("doesn't know");
    const ctx = desk(true);
    ctx.apply(insertFx(ctx, { source: "TD-3-MO", effect: "DLY" }));
    expect(() => insertFx(ctx, { source: "TD-3-MO", effect: "CRS" })).toThrow("already has FX 4");
  });

  it("never takes a send effect, and says so when none is left", () => {
    const ctx = desk(true);
    ctx.apply(insertFx(ctx, { source: "TD-3-MO", effect: "DLY" }));
    expect(() => insertFx(ctx, { source: "Volca Bass", effect: "DLY" })).toThrow("No free FX slot");
    expect(ctx.values.get("/fx/1/type")).toBe(1); // FX 1 (AMBI) (Reverb 1) is a send effect: the TB-3 is sent to it
  });
});

describe("removeInsert", () => {
  it("takes the insert off and feeds the slot from its bus again", () => {
    const ctx = desk(true);
    ctx.apply(insertFx(ctx, { source: "TD-3-MO", effect: "DLY" }));
    const plan = removeInsert(ctx, { source: "TD-3-MO" });
    expect(plan.summary).toBe("Take FX 4 off TD-3-MO, and feed it from bus 7-8 again");
    expect(writes(plan)).toMatchObject({ "/ch/03/insert/on": 0, "/ch/03/insert/sel": 0, "/fx/4/source/l": 7, "/fx/4/source/r": 8 });
    expect(() => removeInsert(ctx, { source: "S-1" })).toThrow("S-1 has no insert");
  });
});

describe("setFxParam and setFxType", () => {
  it("sets a parameter by the bus that feeds the slot, straight away", () => {
    const plan = setFxParam(desk(), { target: "Reverb 1", param: "decay", value: 2.5 });
    expect(plan.summary).toBe("Set FX 1 (Ambiance (AMBI)) Decay to 2.5 s");
    expect(plan.confirm).toBeNull();
    expect(plan.changes[0]!.tolerance).toBeGreaterThan(0);
  });

  it("tunes the reverbs from Maillot's tables, the Vintage Room on the studio's reverb included", () => {
    const ctx = desk();
    ctx.values.set("/fx/1/type", 7); // VRM
    const plan = setFxParam(ctx, { target: "Reverb 1", param: "decay", value: 3 });
    expect(plan.summary).toBe("Set FX 1 (Vintage Room (VRM)) Decay to 3 s");
    expect(plan.changes[0]!.param.address).toBe("/fx/1/par/02");
    expect(writes(setFxParam(ctx, { target: "FX 1", param: "Freeze", value: "ON" }))).toEqual({ "/fx/1/par/13": 1 });
    ctx.values.set("/fx/1/type", 2); // RPLT: the right echo feedback is par 16
    expect(setFxParam(ctx, { target: "FX 1", param: "Echo Feed R", value: 50 }).changes[0]!.param.address).toBe("/fx/1/par/16");
  });

  it("leaves a synced delay's time to the tempo", () => {
    const ctx = desk(true);
    ctx.apply(insertFx(ctx, { source: "TD-3-MO", effect: "DLY" }));
    expect(() => setFxParam(ctx, { target: "TD-3-MO", param: "Time", value: 300 })).toThrow("follows the tempo");
    expect(setFxParam({ ...ctx, freeDelays: [4] }, { target: "TD-3-MO", param: "Time", value: 300 }).summary).toMatch(/Time to 300 ms/); // runs free
    expect(writes(setFxParam(ctx, { target: "FX 4", param: "Factor L", value: "1" }))).toEqual({ "/fx/4/par/04": 4 });
  });

  it("refuses retyping a send effect (guard 3, acceptance 9), and asks before retyping a free one", () => {
    expect(() => setFxType(desk(), { target: "FX 1", effect: "PLAT" })).toThrow("FX 1 is a send effect (fed by Reverb 1)");
    const plan = setFxType(desk(), { target: "Reverb 2", effect: "PLAT" });
    expect(plan.summary).toBe("Change FX 2 to Plate Reverb (PLAT)");
    expect(plan.confirm).not.toBeNull();
    expect(() => setFxType(desk(), { target: "Reverb 2", effect: "DLY" })).toThrow("fed by the Reverb 2 bus, so it stays a reverb");
    expect(setFxType(desk(), { target: "Delay", effect: "DLY" }).summary).toBe("Change FX 4 to Stereo Delay (DLY)");
  });

  it("says what it can't find", () => {
    expect(() => setFxParam(desk(), { target: "Moon", param: "Mix", value: 1 })).toThrow('No effect at "Moon"');
    expect(() => setFxParam(desk(), { target: "Reverb 1", param: "Wobble", value: 1 })).toThrow("Wobble isn't a parameter here");
  });
});
