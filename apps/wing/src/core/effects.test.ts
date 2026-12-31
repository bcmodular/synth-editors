import { describe, expect, it } from "vitest";
import { checkValue, findEffect, findParam, type Effect } from "./effects";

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

describe("an effect's parameters", () => {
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
