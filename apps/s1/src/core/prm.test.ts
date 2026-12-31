import { describe, expect, it } from "vitest";
import { chopSteps, drawWave, parsePrm, patternChanges, tempoOf } from "./prm";
import { testPatternText } from "./testPattern";

describe("pattern files", () => {
  it("reads values, steps and chords", () => {
    const p = parsePrm(testPatternText({ VCF_CUTOFF: 80, CHORD_VOICE2_KEY_SHIFT: -5, TEMPO: 12550 }, { 1: [63, 75, 67, 70], 3: [48] }));
    expect(p.values.VCF_CUTOFF).toBe(80);
    expect(p.values.CHORD_VOICE2_KEY_SHIFT).toBe(-5);
    expect(tempoOf(p.values)).toBe(125.5);
    expect(p.steps).toHaveLength(64);
    expect(p.steps[0]!.notes.map((n) => n.note)).toEqual([63, 75, 67, 70]);
    expect(p.steps[1]!.notes).toEqual([]);
    expect(p.steps[2]!.notes).toEqual([{ note: 48, velocity: 100, gate: 80 }]);
  });

  it("refuses a file that isn't an S-1 pattern", () => {
    expect(() => parsePrm("HELLO = 1\n")).toThrow(/Not an S-1 pattern/);
  });

  it("decodes the draw wave as signed bytes, low byte first", () => {
    const wave = drawWave({ OSC_DRAW_P1: 0xb59c, OSC_DRAW_P2: 0x0064 });
    expect(wave.slice(0, 4)).toEqual([-100, -75, 100, 0]);
    expect(wave).toHaveLength(16);
  });

  it("reads a chop row's steps from its bits", () => {
    expect(chopSteps(0xffff).every(Boolean)).toBe(true);
    expect(chopSteps(0b0101).slice(0, 4)).toEqual([true, false, true, false]);
  });

  it("tells a changed sound from a changed sequence", () => {
    const a = testPatternText({ VCF_CUTOFF: 80 }, { 1: [60] });
    expect(patternChanges(a, a)).toEqual({ sound: false, sequence: false });
    expect(patternChanges(a, testPatternText({ VCF_CUTOFF: 81 }, { 1: [60] }))).toEqual({ sound: true, sequence: false });
    expect(patternChanges(a, testPatternText({ VCF_CUTOFF: 80 }, { 1: [62] }))).toEqual({ sound: false, sequence: true });
    expect(patternChanges(a, testPatternText({ VCF_CUTOFF: 80, LENG: 32 }, { 1: [60] }))).toEqual({ sound: false, sequence: true });
  });
});
