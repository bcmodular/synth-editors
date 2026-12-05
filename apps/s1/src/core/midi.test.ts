import { describe, expect, it } from "vitest";
import { clockTempo, decode, programChange } from "./midi";

describe("MIDI", () => {
  it("decodes CCs, program changes and transport", () => {
    expect(decode([0xb2, 74, 100])).toEqual({ kind: "cc", channel: 3, cc: 74, value: 100 });
    expect(decode([0xcf, 3])).toEqual({ kind: "program", channel: 16, program: 3 });
    expect(decode([0xf8])).toEqual({ kind: "clock" });
    expect(decode([0x92, 60, 100])).toEqual({ kind: "other" });
  });

  it("builds a program change", () => {
    expect(programChange(16, 3)).toEqual([0xcf, 3]);
  });

  it("reads the tempo from a beat of clock ticks", () => {
    const ticks = Array.from({ length: 25 }, (_, i) => i * (500 / 24));
    expect(clockTempo(ticks)).toBeCloseTo(120);
    expect(clockTempo(ticks.slice(0, 10))).toBeNull();
  });
});
