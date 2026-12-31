import { describe, expect, it } from "vitest";
import { clampDb, formatDb, isOff, sameLevel } from "./levels";

describe("levels", () => {
  it("treats -144 dB as off", () => {
    expect(isOff(-144)).toBe(true);
    expect(isOff(-90)).toBe(false);
    expect(formatDb(-144)).toBe("-∞");
  });

  it("clamps to what the desk takes", () => {
    expect(clampDb(-Infinity)).toBe(-144);
    expect(clampDb(12)).toBe(10);
    expect(clampDb(Number.NaN)).toBe(-144);
    expect(clampDb(-6)).toBe(-6);
  });

  it("matches levels within the desk's rounding", () => {
    expect(sameLevel(-6, -6.05)).toBe(true);
    expect(sameLevel(-6, -6.5)).toBe(false);
    expect(sameLevel(-144, -143.95)).toBe(true);
  });
});
