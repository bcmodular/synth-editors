import { describe, expect, it } from "vitest";
import { clampPitch, exportName, fitOf, maxSeconds, newPad, setPad, swapPads, emptyBanks } from "./pads";
import { decodeWav16, encodeWav, renderPad, resample } from "./render";
import { emptySet, filesOf, sampleSetFromJson, sampleSetToJson } from "./sampleSet";

const sine = (rate: number, hz: number, seconds: number) =>
  Float32Array.from({ length: Math.round(rate * seconds) }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / rate));

describe("pads", () => {
  it("knows how long a pad can be", () => {
    expect(maxSeconds({ rate: 44100, mono: true })).toBeCloseTo(5.9);
    expect(maxSeconds({ rate: 22050, mono: true })).toBeCloseTo(11.8);
    expect(maxSeconds({ rate: 44100, mono: false })).toBeCloseTo(2.95);
    expect(maxSeconds({ rate: 11025, mono: true })).toBeCloseTo(23.6);
  });

  it("shortens a sample pitched up, and says how far over the limit it is", () => {
    const pad = { ...newPad({ file: "loop.wav", seconds: 8, channels: 2 }), mono: true, pitch: 1200 };
    expect(fitOf(pad, false)).toMatchObject({ seconds: 4, over: 0 });
    expect(fitOf({ ...pad, pitch: 0 }, false).over).toBeCloseTo(2.1);
    expect(fitOf({ ...pad, mono: false, pitch: 0 }, false).limit).toBeCloseTo(2.95);
    expect(fitOf({ ...pad, mono: false, pitch: 0 }, true).limit).toBeCloseTo(5.9);
  });

  it("rounds pitch to 100 cents within an octave either way", () => {
    expect([1349, -2000, 49].map(clampPitch)).toEqual([1200, -1200, 0]);
  });

  it("swaps pads across banks", () => {
    let banks = setPad(emptyBanks(), { bank: 0, pad: 0 }, newPad({ file: "a.wav", seconds: 1, channels: 1 }));
    banks = swapPads(banks, { bank: 0, pad: 0 }, { bank: 3, pad: 5 });
    expect(banks[0]![0]).toBeNull();
    expect(banks[3]![5]?.name).toBe("a");
  });

  it("names exported files safely", () => {
    expect(exportName(newPad({ file: "vox/ahh: take 2?.wav", seconds: 1, channels: 1 }))).toBe("vox_ahh_ take 2_.WAV");
  });
});

describe("rendering", () => {
  it("halves the length an octave up and keeps the tone", () => {
    const src = sine(44100, 441, 1);
    const out = resample(src, 0.5);
    expect(out.length).toBe(22050);
    expect(Math.max(...out)).toBeGreaterThan(0.45);
  });

  it("renders to the pad's rate, mono and pitch, and writes a WAV that reads back", () => {
    const src = { rate: 48000, channels: [sine(48000, 200, 0.5), sine(48000, 300, 0.5)] };
    const out = renderPad(src, { rate: 22050, speed: 2 ** (1200 / 1200), mono: true });
    expect(out.channels).toHaveLength(1);
    expect(out.channels[0]!.length).toBe(Math.floor((24000 * 22050) / 48000 / 2));
    const back = decodeWav16(encodeWav(out));
    expect(back.rate).toBe(22050);
    expect(back.channels[0]!.length).toBe(out.channels[0]!.length);
    expect(back.channels[0]![1000]).toBeCloseTo(out.channels[0]![1000]!, 3);
  });
});

describe("sample sets", () => {
  it("round-trips pads, settings and Force Mono", () => {
    const set = emptySet();
    set.banks[1]![2] = { ...newPad({ file: "vox.wav", seconds: 3.4, channels: 2 }), rate: 22050, pitch: 200, mono: true };
    set.banks[4]![0] = newPad({ file: "kick.wav", seconds: 1, channels: 1 });
    set.forceMono[4] = true;
    const back = sampleSetFromJson(sampleSetToJson(set));
    expect(back).toEqual(set);
    expect(filesOf(back)).toEqual(["vox.wav", "kick.wav"]);
  });

  it("skips pads it can't place", () => {
    const json = JSON.stringify({ format: "p6-sample-set", pads: [{ bank: 9, pad: 0, file: "x.wav" }, { bank: 0, pad: 0 }] });
    expect(sampleSetFromJson(json).banks.flat().every((p) => p === null)).toBe(true);
  });
});

describe("peaks", () => {
  it("keeps each column's lowest and highest value across channels", async () => {
    const { peaksOf, bandPoints } = await import("./peaks");
    const p = peaksOf([Float32Array.from([0.1, -0.5, 0.2, 0.9]), Float32Array.from([-0.7, 0, 0, 0])], 2);
    expect(Array.from(p.mins)).toEqual([Math.fround(-0.7), 0]);
    expect(Array.from(p.maxs)).toEqual([Math.fround(0.1), Math.fround(0.9)]);
    expect(bandPoints(p, 100, 20).split(" ")).toHaveLength(4);
  });
});
