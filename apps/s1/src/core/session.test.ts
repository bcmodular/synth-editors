import { describe, expect, it } from "vitest";
import { parsePrm, PATTERNS } from "./prm";
import { UNKNOWN_PATTERN, choosePattern, counts, currentTone, editedSinceBackup, emptySession, hearCc, loadBackup, restart, type Session } from "./session";
import { testPatternText } from "./testPattern";

const backupOver = (s: Session) => {
  const patterns = Array.from({ length: PATTERNS }, (_, i) => parsePrm(testPatternText({ VCF_CUTOFF: i })));
  patterns[5] = null as never; // no file for 1-06
  return loadBackup(s, "2025-11-23", patterns);
};
const backup = () => backupOver(emptySession());

describe("session", () => {
  it("starts with everything unknown", () => {
    const s = emptySession();
    expect(s.current).toBeNull();
    expect(counts(currentTone(s)).unknown).toBeGreaterThan(40);
    expect(counts(currentTone(s)).live).toBe(0);
  });

  it("shows a pattern's backup once the S-1 says it's playing", () => {
    const s = choosePattern(backup(), 3);
    expect(currentTone(s).VCF_CUTOFF).toEqual({ value: 3, source: "backup" });
    expect(counts(currentTone(s)).unknown).toBe(0);
  });

  it("knows nothing of a pattern missing from the backup", () => {
    const s = choosePattern(backup(), 5);
    expect(currentTone(s).VCF_CUTOFF!.source).toBe("unknown");
  });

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

  it("doesn't call a CC that matches the backup an edit", () => {
    let s = choosePattern(loadBackup(emptySession(), "b", [parsePrm(testPatternText({ VCF_CUTOFF: 81 }))]), 0);
    s = hearCc(s, 74, 40); // 81 at half resolution
    expect(currentTone(s).VCF_CUTOFF!.source).toBe("live");
    expect(editedSinceBackup(s, 0)).toBe(false);
  });

  it("holds CCs heard before the pattern is known apart", () => {
    const s = hearCc(backup(), 71, 100);
    expect(currentTone(s).VCF_RESONANCE!.source).toBe("live");
    expect(currentTone(choosePattern(s, 0)).VCF_RESONANCE!.source).toBe("backup");
  });

  it("ignores CCs it doesn't know", () => {
    const s = choosePattern(backup(), 0);
    expect(hearCc(s, 1, 64)).toBe(s);
  });

  it("goes back to the backup when the S-1 restarts", () => {
    let s = hearCc(choosePattern(backup(), 3), 74, 127);
    s = restart(s);
    expect(s.current).toBeNull();
    expect(choosePattern(s, 3).tones[3]!.VCF_CUTOFF).toEqual({ value: 3, source: "backup" });
  });

  it("keeps what was heard when a backup is loaded", () => {
    let s = hearCc(emptySession(), 74, 127); // before the pattern or the backup is known
    s = hearCc(choosePattern(s, 3), 71, 0);
    s = backupOver(s);
    expect(s.tones[3]!.VCF_RESONANCE).toEqual({ value: 0, source: "live" });
    expect(s.tones[3]!.VCF_CUTOFF!.source).toBe("backup");
    expect(s.tones[UNKNOWN_PATTERN]!.VCF_CUTOFF).toEqual({ value: 255, source: "live" });
  });
});
