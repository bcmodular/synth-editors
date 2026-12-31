import { describe, expect, it } from "vitest";
import { EFFECTS, cc83For, effectsForBus, paramMode, syncParam } from "./fx";
import { FX_CCS } from "./fxTypes";
import { VALUE_TABLES } from "./valueTables";

const fx = (name: string) => {
  const found = EFFECTS.find((e) => e.name === name);
  if (!found) throw new Error(name);
  return found;
};

describe("effects table", () => {
  it("uses the knob CCs in order, each once", () => {
    for (const e of EFFECTS) {
      const slots = e.params.map((p) => FX_CCS.indexOf(p.cc));
      expect(slots.every((s, i) => s >= 0 && (i === 0 || s > (slots[i - 1] ?? -1))), e.name).toBe(true);
    }
  });

  it("has a value for every raw value or step", () => {
    for (const e of EFFECTS) {
      for (const p of e.params) {
        for (const mode of [paramMode(p, false), paramMode(p, true)]) {
          if (mode.display in VALUE_TABLES) {
            const table = VALUE_TABLES[mode.display as keyof typeof VALUE_TABLES];
            expect(table.length, `${e.name} ${p.key}`).toBe(mode.starts ? mode.starts.length : 128);
          }
          if (mode.starts) {
            expect(mode.starts[0]).toBe(0);
            expect([...mode.starts].sort((a, b) => a - b)).toEqual(mode.starts);
          }
        }
      }
    }
  });

  it("pairs every synced parameter with a SYNC switch", () => {
    for (const e of EFFECTS) {
      const synced = e.params.filter((p) => p.sync);
      expect(synced.length > 0, e.name).toBe(syncParam(e) !== undefined);
      expect(synced.length).toBeLessThanOrEqual(1);
    }
    expect(EFFECTS.filter((e) => syncParam(e)).map((e) => e.name)).toEqual([
      "Zan-Zou", "To-Gu-Ro", "TimeCtrlDly", "Super Filter", "Flanger", "Phaser", "Wah", "Slicer", "Tremolo / Pan",
      "DJFX Delay",
    ]);
  });
});

describe("buses", () => {
  it("gives every effect a unique CC 83 number within a bus group", () => {
    for (const bus of [1, 3, 5] as const) {
      const values = effectsForBus(bus).map((e) => cc83For(e, bus));
      expect(new Set(values).size).toBe(values.length);
      expect(values.every((v) => v >= 1 && v <= 127)).toBe(true);
    }
    expect(cc83For(fx("Cassette Sim"), 1)).toBe(20);
    expect(cc83For(fx("Cassette Sim"), 4)).toBe(3);
    expect(cc83For(fx("Cassette Sim"), 5)).toBe(14);
  });
});

