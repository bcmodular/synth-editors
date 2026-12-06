import { describe, expect, it } from "vitest";
import { editValue, markLive, putValue, sendable } from "./edits";
import { parsePrm, PATTERNS } from "./prm";
import { choosePattern, counts, currentTone, editedSinceBackup, emptySession, loadBackup } from "./session";
import { testPatternText } from "./testPattern";

const backup = () => {
  const patterns = Array.from({ length: PATTERNS }, (_, i) => parsePrm(testPatternText({ VCF_CUTOFF: i })));
  patterns[5] = null as never; // no file for 1-06
  return loadBackup(emptySession(), "2025-11-23", patterns);
};

describe("edits", () => {
  it("takes an edit from the app as live, rounded to what its CC carries", () => {
    const s = editValue(choosePattern(backup(), 3), { key: "VCF_CUTOFF", value: 200 });
    expect(s.tones[3]!.VCF_CUTOFF).toEqual({ value: 201, source: "live" }); // CC 100
    expect(editedSinceBackup(s, 3)).toBe(true);
    const back = putValue(s, { pattern: 3, key: "VCF_CUTOFF", value: { value: 3, source: "backup" } });
    expect(back.tones[3]!.VCF_CUTOFF).toEqual({ value: 3, source: "backup" });
  });

  it("sends every known value with a CC, and marks them live", () => {
    const s = choosePattern(backup(), 3);
    const out = sendable(currentTone(s));
    expect(out.find((o) => o.key === "VCF_CUTOFF")).toEqual({ key: "VCF_CUTOFF", cc: 74, value: 1 });
    expect(out.some((o) => o.key === "REVERB_TYPE")).toBe(false); // no CC
    expect(sendable(currentTone(choosePattern(backup(), 5)))).toEqual([]); // nothing known
    expect(counts(currentTone(markLive(s, out))).backup).toBe(0);
  });
});
