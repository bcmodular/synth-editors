import { describe, expect, it } from "vitest";
import { checkValue, describeParam, EFFECTS, findEffect, findParam, fitsSlot, MODEL_CODES, modelName, searchEffects, type Effect } from "./effects";

const must = (name: string): Effect => {
  const e = findEffect(name);
  if (!e) throw new Error(`No effect ${name}`);
  return e;
};
const param = (effect: string, name: string) => {
  const x = findParam(must(effect), name);
  if (!x) throw new Error(`No ${name} on ${effect}`);
  return x;
};

describe("the effects catalogue", () => {
  it("lists the desk's models in the desk's own order", () => {
    expect(MODEL_CODES).toHaveLength(65);
    expect(MODEL_CODES.slice(0, 5)).toEqual(["NONE", "EXT", "HALL", "ROOM", "CHAMBER"]);
    expect(MODEL_CODES.slice(-3)).toEqual(["*VINTAGE*", "*BUS*", "*MASTER*"]);
    expect(new Set(MODEL_CODES).size).toBe(65);
  });

  it("describes every effect, and names every parameter once", () => {
    for (const e of EFFECTS) {
      expect(e.description, e.code).not.toBe("");
      const names = e.params.map((x) => x.name);
      expect(new Set(names).size, e.code).toBe(names.length);
    }
  });

  it("gives every parameter a range or a list of choices", () => {
    for (const e of EFFECTS) {
      for (const x of e.params) {
        if (x.type === "choice") expect(x.choices?.length, `${e.code} ${x.name}`).toBeGreaterThan(1);
        else expect(x.min, `${e.code} ${x.name}`).toBeLessThan(x.max ?? NaN);
      }
    }
  });

  it("finds an effect by code or by name", () => {
    expect(must("st-dl").name).toBe("Stereo Delay");
    expect(must("Stereo Delay").code).toBe("ST-DL");
    expect(findEffect("Wobbulator")).toBeNull();
  });

  it("names a model for the Rig panel", () => {
    expect(modelName("HALL")).toBe("Hall Reverb (HALL)");
    expect(modelName("NONE")).toBe("empty");
    expect(modelName("NEWFX")).toBe("NEWFX");
  });

  it("keeps the premium effects to slots 1-8", () => {
    expect(fitsSlot(must("HALL"), 8)).toBe(true);
    expect(fitsSlot(must("HALL"), 9)).toBe(false);
    expect(fitsSlot(must("TAPE"), 16)).toBe(true);
    expect(fitsSlot(must("*BUS*"), 12)).toBe(true);
    expect(EFFECTS.filter((e) => e.kind === "reverb" || e.kind === "delay").every((e) => e.tier === "premium")).toBe(true);
  });

  it("finds effects by what they sound like", () => {
    expect(searchEffects("tape delay").map((e) => e.code)).toEqual(["TAPE-DL"]);
    expect(searchEffects("plate").map((e) => e.code)).toEqual(["PLATE", "V-PLATE", "BPLATE"]);
    expect(searchEffects("reverb shimmer")[0]?.code).toBe("SHIMMER");
    expect(searchEffects("none")).toEqual([]);
    expect(searchEffects("kazoo")).toEqual([]);
  });

  it("has the VSS3's own presets as a parameter", () => {
    const presets = param("VSS3", "preset").choices ?? [];
    expect(presets).toHaveLength(109);
    expect(presets).toContain("Small Wood Room");
  });
});

describe("an effect's parameters", () => {
  it("are found by name or by label", () => {
    expect(param("HALL", "dcy")).toMatchObject({ type: "log", min: 0.2, max: 5, unit: "s" });
    expect(param("HALL", "Decay").name).toBe("dcy");
    expect(findParam(must("HALL"), "wobble")).toBeNull();
  });

  it("are described for the chat", () => {
    expect(describeParam(param("HALL", "dcy"))).toBe("dcy (decay): 0.2 to 5 s");
    expect(describeParam(param("ST-DL", "mode"))).toBe("mode: ST, X or M");
    expect(describeParam(param("DIMCRS", "sw1"))).toBe("sw1: off or on");
    expect(describeParam(param("HALL", "size"))).toBe("size (hall size): 0 to 100");
  });

  it("take a number inside their range", () => {
    expect(checkValue(param("ST-DL", "time"), 375)).toEqual({ ok: true, value: 375 });
    expect(checkValue(param("ST-DL", "time"), "375")).toEqual({ ok: true, value: 375 });
    expect(checkValue(param("ST-DL", "time"), 5000)).toEqual({ ok: false, why: "time goes from 1 to 3000 ms" });
    expect(checkValue(param("ST-DL", "time"), "long")).toEqual({ ok: false, why: "time takes a number" });
    expect(checkValue(param("ST-DL", "time"), "")).toEqual({ ok: false, why: "time takes a number" });
  });

  it("take whole numbers only where the desk does", () => {
    expect(checkValue(param("HALL", "pdel"), 20)).toEqual({ ok: true, value: 20 });
    expect(checkValue(param("HALL", "pdel"), 20.5)).toEqual({ ok: false, why: "pdel takes a whole number" });
  });

  it("take a choice in the desk's own spelling", () => {
    expect(checkValue(param("ST-DL", "fact"), "3/8")).toEqual({ ok: true, value: "3/8" });
    expect(checkValue(param("ST-DL", "mode"), "st")).toEqual({ ok: true, value: "ST" });
    expect(checkValue(param("ST-DL", "mode"), "ping")).toEqual({ ok: false, why: "mode is one of: ST, X or M" });
  });
});
