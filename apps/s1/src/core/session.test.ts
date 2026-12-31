import { describe, expect, it } from "vitest";
import { parsePrm, PATTERNS } from "./prm";
import { choosePattern, currentTone, editedSinceBackup, emptySession, hearCc, loadBackup, type Session } from "./session";
import { testPatternText } from "./testPattern";

const backupOver = (s: Session) => {
  const patterns = Array.from({ length: PATTERNS }, (_, i) => parsePrm(testPatternText({ VCF_CUTOFF: i })));
  patterns[5] = null as never; // no file for 1-06
  return loadBackup(s, "2025-11-23", patterns);
};
const backup = () => backupOver(emptySession());

describe("session", () => {
  it("takes a CC from the S-1 as a live value of the playing pattern, and keeps it across pattern changes", () => {
    let s = choosePattern(backup(), 3);
    s = hearCc(s, 74, 127);
    expect(currentTone(s).VCF_CUTOFF).toEqual({ value: 255, source: "live" });
    expect(editedSinceBackup(s, 3)).toBe(true);
    s = choosePattern(s, 4);
    expect(currentTone(s).VCF_CUTOFF).toEqual({ value: 4, source: "backup" });
    s = choosePattern(s, 3);
    expect(currentTone(s).VCF_CUTOFF!.value).toBe(255);
  });

  it("holds CCs heard before the pattern is known apart", () => {
    const s = hearCc(backup(), 71, 100);
    expect(currentTone(s).VCF_RESONANCE!.source).toBe("live");
    expect(currentTone(choosePattern(s, 0)).VCF_RESONANCE!.source).toBe("backup");
  });
});
