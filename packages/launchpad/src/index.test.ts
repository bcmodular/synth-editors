import { describe, expect, it } from "vitest";
import { ledsRgb, parseLaunchpad } from "./index";

describe("launchpad", () => {
  it("parses pads, pressure, channel pressure and buttons", () => {
    expect(parseLaunchpad([0x90, 81, 100])).toEqual({ type: "pad", note: 81, velocity: 100 });
    expect(parseLaunchpad([0x80, 81, 64])).toEqual({ type: "pad", note: 81, velocity: 0 });
    expect(parseLaunchpad([0xa0, 81, 30])).toEqual({ type: "pressure", note: 81, value: 30 });
    expect(parseLaunchpad([0xd0, 55])).toEqual({ type: "channelPressure", value: 55 });
    expect(parseLaunchpad([0xb0, 50, 127])).toEqual({ type: "button", cc: 50, value: 127 });
    expect(parseLaunchpad([0xf8])).toBeUndefined();
  });

  it("sets several LEDs in one message, clamped to 0–63", () => {
    expect(ledsRgb([[81, [63, 0, 0]], [82, [70, 31.6, -1]]])).toEqual(
      [0xf0, 0x00, 0x20, 0x29, 0x02, 0x10, 0x0b, 81, 63, 0, 0, 82, 63, 32, 0, 0xf7],
    );
  });
});
