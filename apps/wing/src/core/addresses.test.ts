import { describe, expect, it } from "vitest";
import { config, strip, stripPath } from "./addresses";

describe("addresses", () => {
  it("doesn't pad strip numbers", () => {
    expect(stripPath(strip("ch", 1))).toBe("/ch/1");
    expect(stripPath(strip("aux", 5))).toBe("/aux/5");
    expect(config(strip("bus", 11)).name).toEqual({ address: "/bus/11/name", type: "s" });
    expect(config(strip("ch", 40)).color.address).toBe("/ch/40/col");
  });

  it("refuses strips the Wing doesn't have", () => {
    expect(() => strip("ch", 0)).toThrow();
    expect(() => strip("ch", 41)).toThrow();
    expect(() => strip("aux", 9)).toThrow();
    expect(() => strip("bus", 1.5)).toThrow();
  });
});
