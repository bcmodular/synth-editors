import { describe, expect, it } from "vitest";
import { knobAngle } from "./Knob";

describe("knobAngle", () => {
  it("runs from −135° at the minimum to +135° at the maximum, straight up in the middle", () => {
    expect([knobAngle(0, 0, 127), knobAngle(127, 0, 127), knobAngle(64, 0, 128)]).toEqual([-135, 135, 0]);
  });

  it("takes a range that doesn't start at 0, and keeps the pointer inside it", () => {
    expect([knobAngle(14, 14, 114), knobAngle(64, 14, 114), knobAngle(200, 14, 114), knobAngle(0, 14, 114)])
      .toEqual([-135, 0, 135, -135]);
  });

  it("stays put for a range of one value", () => {
    expect(knobAngle(5, 5, 5)).toBe(-135);
  });
});
