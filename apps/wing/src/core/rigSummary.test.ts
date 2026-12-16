import { describe, expect, it } from "vitest";
import { effectsText, rigSummary } from "./rigSummary";
import { studio } from "./testStudio";

describe("rigSummary", () => {
  it("lists sources with their sends, destinations with where they go, and the FX slots with their settings", () => {
    const desk = studio();
    desk.set("/fx/1/dcy", 1.8);
    const text = rigSummary({ get: desk.get });
    expect(text).toContain("- Volca Kick: ch 1; sends to: Reverb -10 dB (post-fader)");
    expect(text).toContain("- S-1: ch 11; sends to: none");
    expect(text).toMatch(/- To King Rat: bus 1 → .*; the device returns on ch 13/);
    expect(text).toMatch(/- Reverb: bus 2 → FX 1, the main mix/);
    expect(text).toMatch(/- FX 1: Hall Reverb \(HALL\), the effect on the Reverb bus \(sources are sent to it\); fxmix 100 %, .*dcy 1\.8 s/);
    expect(text).toContain("- Empty and free: FX 3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15, 16 (reverbs, delays, modulation and pitch only load in FX 1-8)");
  });

  it("narrows to the names asked for, without the FX slots", () => {
    const text = rigSummary({ get: studio().get, names: ["s-1", "Delay"] });
    expect(text).toContain("- S-1: ch 11");
    expect(text).not.toContain("Volca Kick");
    expect(text).toContain("- Delay: bus 3");
    expect(text).not.toContain("FX slots");
  });

  it("says when nothing matched", () => {
    expect(rigSummary({ get: studio().get, names: ["Kazoo"] })).toContain("Sources:\n- (none matched)");
  });
});

describe("effectsText", () => {
  it("lists every effect in a line each for an empty query", () => {
    const lines = effectsText("").split("\n");
    expect(lines).toHaveLength(64);
    expect(lines).toContain("- HALL: Hall Reverb (reverb; FX 1-8 only)");
  });

  it("gives the best matches with what they do and their settings", () => {
    const text = effectsText("tape delay");
    expect(text.split("\n")[0]).toMatch(/^- TAPE-DL: Tape Delay \(delay; FX 1-8 only\)\. /);
    expect(text).toMatch(/Settings: .*time/);
    expect(effectsText("kazoo solo")).toMatch(/^No effect matches/);
  });
});
