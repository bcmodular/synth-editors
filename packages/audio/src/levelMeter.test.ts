import { describe, expect, it } from "vitest";
import { clearClip, formatDb, meterStep, silentMeter, toDb } from "./levelMeter";

describe("levelMeter", () => {
  it("rises at once to the peak of the frame, either polarity", () => {
    const m = meterStep(silentMeter(), [0.1, -0.5, 0.2], 0.1);
    expect(m.db).toBeCloseTo(toDb(0.5));
    expect(formatDb(m.db)).toBe("−6.0 dB");
  });

  it("latches the clip light and the highest peak until cleared", () => {
    let m = meterStep(silentMeter(), [1], 0);
    m = meterStep(m, [0.01], 5);
    expect(m.clipped).toBe(true);
    expect(m.maxDb).toBeCloseTo(0);
    m = clearClip(m);
    expect(m.clipped).toBe(false);
    expect(m.maxDb).toBe(-Infinity);
  });
});
