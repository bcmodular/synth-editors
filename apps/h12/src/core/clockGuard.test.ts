import { describe, expect, it } from "vitest";
import { blockClock, CLOCK_GUARD_SETTINGS, clockOpen } from "./clockGuard";
import { CLOCK, NOME_IN } from "./sync";
import { settingKey } from "./targets";

// Every input's message filter: clock blocked, except on the inputs listed (their other bits kept as given).
function filters(open: Record<number, number> = {}): Map<string, number[]> {
  return new Map(CLOCK_GUARD_SETTINGS.map((s) => [settingKey(s), [s.index in open ? open[s.index]! : CLOCK | 0x80]]));
}

describe("CLOCK_GUARD_SETTINGS", () => {
  it("covers every input but the Nome II's, and only the clock bit", () => {
    expect(CLOCK_GUARD_SETTINGS).toHaveLength(29);
    expect(CLOCK_GUARD_SETTINGS.some((s) => s.index === NOME_IN)).toBe(false);
    expect(CLOCK_GUARD_SETTINGS.every((s) => s.mask === CLOCK)).toBe(true);
    expect(CLOCK_GUARD_SETTINGS[3]!.label).toBe("Message filter of USB host 4");
  });
});

describe("blockClock", () => {
  it("blocks clock on the inputs that let it through, keeping their other bits", () => {
    const current = filters({ 3: 0x0080, 27: 0 });
    expect(clockOpen(current)).toEqual([3, 27]);
    expect(blockClock(current)).toEqual({ ok: [
      { label: "Message filter of USB host 4", setting: 2, index: 3, words: [CLOCK | 0x80] },
      { label: "Message filter of MIDI In 4", setting: 2, index: 27, words: [CLOCK] },
    ] });
  });

  it("writes nothing when clock is blocked everywhere already", () => {
    expect(blockClock(filters())).toEqual({ ok: [] });
  });

  it("says so when the filters weren't read", () => {
    expect(clockOpen(new Map())).toBeUndefined();
    expect(blockClock(new Map())).toEqual({ problem: "The inputs' message filters weren't read" });
  });
});
