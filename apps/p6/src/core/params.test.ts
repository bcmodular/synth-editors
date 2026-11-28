import { describe, expect, it } from "vitest";
import { ccOfOption, display, nativeValue, optionOf, paramById, PARAMS } from "./params";
import type { ChoiceParam, RangeParam } from "./params";

describe("granular parameters", () => {
  it("uses each CC once, all from the P-6's table", () => {
    const ccs = PARAMS.map((p) => p.cc);
    expect(new Set(ccs).size).toBe(ccs.length);
    const table = [3, 7, 9, 10, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 23, 24, 25, 26, 28, 29, 30, 68, 71, 72, 73, 74, 75, 76, 77, 78, 79, 84, 85, 86, 87, 88, 89, 90, 91, 92];
    expect([...ccs].sort((a, b) => a - b)).toEqual(table);
  });

  it("has defaults inside 0–127", () => {
    for (const p of PARAMS) expect(p.default >= 0 && p.default <= 127, p.id).toBe(true);
  });

  it("splits 0–127 evenly between a choice's options, and finds each option's middle", () => {
    const type = paramById("filterType") as ChoiceParam;
    expect([0, 25, 26, 127].map((v) => optionOf(type, v))).toEqual([0, 0, 1, 4]);
    type.options.forEach((_, i) => expect(optionOf(type, ccOfOption(type, i))).toBe(i));
    const mode = paramById("startMode") as ChoiceParam;
    expect([63, 64].map((v) => optionOf(mode, v))).toEqual([0, 1]);
  });

  it("shows values on the P-6's own scale", () => {
    const speed = paramById("headSpeed") as RangeParam;
    expect(nativeValue(speed, 0)).toBe(-4);
    expect(nativeValue(speed, 127)).toBe(4);
    expect(display(speed, 127)).toBe("+4.00");
    expect(display(paramById("coarseTune"), 0)).toBe("-24");
    expect(["headSpeed", "coarseTune", "fineTune"].map((id) => display(paramById(id), 64))).toEqual(["0.00", "0", "0"]);
    expect(display(paramById("pan"), 0)).toBe("L64");
    expect(display(paramById("pan"), 127)).toBe("R63");
    expect(display(paramById("pan"), 64)).toBe("C");
    expect(display(paramById("level"), 100)).toBe("0.0 dB");
    expect(display(paramById("grainShape"), 0)).toBe("OFF");
    expect(display(paramById("grains"), 127)).toBe("8.0");
    expect(display(paramById("sample"), 127)).toBe("H-8");
  });
});
