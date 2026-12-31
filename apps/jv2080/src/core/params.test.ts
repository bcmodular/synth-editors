import { describe, expect, it } from "vitest";
import { EFX_PARAM_COUNT, EFX_TYPES, efxParamOffset } from "./efx";
import { ALL_PARAMS, COMMON_PARAMS, TONE_PARAMS } from "./params";
import { param, paramWidth } from "./paramValue";
import { COMMON_SIZE, TONE_SIZE } from "./patch";
import { waveGroupBytes, waveGroupOf } from "./waves";

describe("parameter table", () => {
  it("has unique ids and offsets that fit their block without overlapping", () => {
    expect(new Set(ALL_PARAMS.map((p) => p.id)).size).toBe(ALL_PARAMS.length);
    for (const [params, size] of [[COMMON_PARAMS, COMMON_SIZE], [TONE_PARAMS, TONE_SIZE]] as const) {
      const used = new Set<number>();
      for (const p of params) {
        for (let i = 0; i < paramWidth(p); i++) {
          expect(used.has(p.offset + i), p.id).toBe(false);
          used.add(p.offset + i);
        }
        expect(p.offset + paramWidth(p), p.id).toBeLessThanOrEqual(size);
        expect(p.min, p.id).toBeLessThanOrEqual(p.max);
      }
    }
  });
});

describe("EFX types", () => {
  it("has 40 types with parameters in distinct slots 1–12, at Common 13–24", () => {
    expect(EFX_TYPES).toHaveLength(40);
    for (const t of EFX_TYPES) {
      const slots = t.params.map((p) => p.slot);
      expect(new Set(slots).size, t.name).toBe(slots.length);
      expect(slots, t.name).toEqual([...slots].sort((a, b) => a - b));
      expect(Math.max(...slots), t.name).toBeLessThanOrEqual(EFX_PARAM_COUNT);
    }
    expect(efxParamOffset(1)).toBe(13);
    expect(efxParamOffset(12)).toBe(24);
  });

  it("uses the measured wire order, not the manual's list order", () => {
    const eq = EFX_TYPES[0]!;
    expect(eq.name).toBe("STEREO-EQ");
    expect(eq.params.map((p) => p.name)).toEqual(
      ["Low Freq", "Low Gain", "High Freq", "High Gain", "P1 Freq", "P1 Q", "P1 Gain", "P2 Freq", "P2 Q", "P2 Gain", "Level"]);
    expect(EFX_TYPES[1]!.params.map((p) => p.name)).toEqual(["Drive", "Pan", "Amp Type", "Low Gain", "High Gain", "Level"]);
  });

  it("leaves unused slots out", () => {
    const odChorus = EFX_TYPES[25]!; // OVERDRIVE→CHORUS: slot 6 is unused
    expect(odChorus.params.map((p) => p.slot)).toEqual([1, 2, 3, 4, 5, 7, 8]);
  });
});

describe("waves", () => {
  it("maps groups to the bytes found on the JV (type 0, ID 1 / 2)", () => {
    expect(waveGroupBytes("INT-B")).toEqual([0, 2]);
    expect(waveGroupOf(0, 1)).toBe("INT-A");
    expect(waveGroupOf(2, 1)).toBeUndefined();
  });
});

describe("the further parameters (paramsMore.ts)", () => {
  it("sit at the manual's offsets", () => {
    const at = (id: string) => param(id).offset;
    expect([at("waveGain"), at("toneDelayTime"), at("keyUpper"), at("rxPan")]).toEqual([0x05, 0x0a, 0x0f, 0x14]);
    expect([at("lfo1KeyTrigger"), at("lfo1Sync"), at("lfo2KeyTrigger"), at("lfo2Sync")]).toEqual([0x2e, 0x34, 0x36, 0x3c]);
    expect([at("pitchEnvVelSens"), at("filterEnvVelCurve"), at("filterEnvTimeKeyfollow"), at("ampEnvTimeKeyfollow")]).toEqual([0x42, 0x56, 0x5a, 0x6d]);
    expect([at("panLfo2"), at("structure34"), at("patchCategory")]).toEqual([0x7c, 0x46, 0x49]);
  });
});

describe("the controller matrix and EFX control (paramsControl.ts)", () => {
  const at = (id: string) => param(id).offset;
  it("sit at the manual's offsets (p. 189–190)", () => {
    expect([at("efxCtrlSource1"), at("efxCtrlDepth2"), at("ctrlSource2"), at("efxCtrlHold"), at("ctrl3Hold")])
      .toEqual([0x1d, 0x20, 0x3a, 0x3c, 0x3f]);
    expect([at("ctrl1Dest1"), at("ctrl1Depth1"), at("ctrl1Dest4"), at("ctrl2Dest1"), at("ctrl3Depth4")])
      .toEqual([0x15, 0x16, 0x1b, 0x1d, 0x2c]);
  });
});
