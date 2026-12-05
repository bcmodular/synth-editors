import { describe, expect, it } from "vitest";
import { display, fromCc, PARAMS, paramByCc, paramByKey, toCc } from "./params";

describe("parameters", () => {
  it("has one parameter per CC and per key", () => {
    const ccs = PARAMS.flatMap((p) => (p.cc === undefined ? [] : [p.cc]));
    expect(new Set(ccs).size).toBe(ccs.length);
    expect(new Set(PARAMS.map((p) => p.key)).size).toBe(PARAMS.length);
  });

  it("covers every tone CC in the manual's list that the S-1 sends", () => {
    const sent = [3, 5, ...Array.from({ length: 20 }, (_, i) => 12 + i), 71, 72, 73, 74, 75, 76, 78, 79, 80, 81, 82, 83, 85, 86, 87, 89, 90, 91, 92, 93,
      102, 103, 104, 105, 106, 107];
    expect(sent.filter((cc) => !paramByCc(cc))).toEqual([]);
  });

  it("scales a knob's CC to 0–255 and back", () => {
    const cutoff = paramByKey("VCF_CUTOFF");
    expect([0, 64, 127].map((cc) => fromCc(cutoff, cc))).toEqual([0, 129, 255]);
    for (let cc = 0; cc < 128; cc++) expect(toCc(cutoff, fromCc(cutoff, cc))).toBe(cc);
  });

  it("anchors draw multiply and comb at ×1.0 = CC 3, ×32.0 = CC 127", () => {
    const mult = paramByKey("OSC_DRAW_MULT");
    expect(fromCc(mult, 3)).toBe(7);
    expect(fromCc(mult, 0)).toBe(7);
    expect(fromCc(mult, 127)).toBe(255);
    expect(display(mult, 7)).toBe("×1.0");
    expect(display(mult, 255)).toBe("×32.0");
  });

  it("caps chop overtone at 200", () => {
    expect(fromCc(paramByKey("OSC_CHOP_OVERTONE"), 127)).toBe(200);
  });

  it("puts a chord voice's key shift 0 at CC 64", () => {
    const shift = paramByKey("CHORD_VOICE2_KEY_SHIFT");
    expect(fromCc(shift, 64)).toBe(0);
    expect(fromCc(shift, 71)).toBe(7);
    expect(fromCc(shift, 0)).toBe(-12);
    expect(display(shift, 7)).toBe("+7");
  });

  it("reads a switch's CC as its option, or as a band of 0–127", () => {
    const mode = paramByKey("ASSIGN_MODE");
    expect([0, 1, 2, 3].map((cc) => display(mode, fromCc(mode, cc)))).toEqual(["MONO", "UNISON", "POLY", "CHORD"]);
    expect(display(mode, fromCc(mode, 127))).toBe("CHORD");
    expect(display(mode, fromCc(mode, 40))).toBe("UNISON");
  });

  it("shows fine tune from its centre", () => {
    expect(display(paramByKey("FINE_TUNE"), 128)).toBe("0");
    expect(display(paramByKey("FINE_TUNE"), 120)).toBe("-8");
  });
});
