import { describe, expect, it } from "vitest";
import { deviceMix, padChanges, toggleMute, type MixerPad, type PadMix } from "./mixer";

const mix = (level: number, extra: Partial<PadMix> = {}): PadMix => ({
  level, pan: 64, routing: 0, muteGroup: 0, attack: 0, hold: 100, release: 0, ...extra,
});
const pad = (n: number, level: number, extra: Partial<PadMix> = {}): MixerPad => ({
  pad: n, name: `Pad ${n}`, mix: mix(level, extra), muted: false,
});

describe("app-side mute", () => {
  it("sends level 0 while muted and restores the level after", () => {
    const muted = toggleMute(pad(0, 100));
    expect(deviceMix(muted).level).toBe(0);
    expect(muted.mix.level).toBe(100);
    expect(padChanges(pad(0, 100), muted)).toEqual([{ pad: 0, field: "level", value: 0 }]);
    expect(padChanges(muted, toggleMute(muted))).toEqual([{ pad: 0, field: "level", value: 100 }]);
  });
});

