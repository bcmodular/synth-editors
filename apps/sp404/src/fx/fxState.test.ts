import { describe, expect, it } from "vitest";
import { choose, emptyFxState, readFxState, setParam, toggleOn } from "./fxState";
import { effectsForBus } from "../core/fx";

const FILTER_DRIVE = 1;

describe("FX state", () => {
  it("clamps parameter values and ignores buses with no effect", () => {
    const s = choose(emptyFxState(), 1, FILTER_DRIVE);
    expect(setParam(s, 1, 0, 300).buses[1]!.values[0]).toBe(127);
    expect(setParam(emptyFxState(), 2, 0, 5)).toEqual(emptyFxState());
    expect(toggleOn(emptyFxState(), 2)).toEqual(emptyFxState());
  });

  it("refuses an effect the bus can't load", () => {
    const inputOnly = effectsForBus(5).find((fx) => !effectsForBus(1).includes(fx))!;
    expect(choose(emptyFxState(), 1, inputOnly.id)).toEqual(emptyFxState());
  });

  it("reads back a saved state and drops anything that doesn't fit", () => {
    const saved = choose(emptyFxState(), 5, effectsForBus(5)[0]!.id);
    expect(saved.buses[5]!.fxId).not.toBe(0);
    expect(readFxState(JSON.stringify(saved))).toEqual(saved);
    const bad = { buses: { 1: { fxId: 999, on: true, values: [] }, 2: { fxId: 1, on: true, values: [1] } } };
    expect(readFxState(JSON.stringify(bad))).toEqual(emptyFxState());
    expect(readFxState("nonsense")).toEqual(emptyFxState());
  });
});
