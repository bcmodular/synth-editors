import { describe, expect, it } from "vitest";
import { currentScene, deletePresetAt, deleteSceneAt, recallSceneAt, slotsOn, storePresetAt, storeSceneAt, type Locks } from "./fxLibrary";
import { choose, emptyFxState, setParam, toggleOn, type FxState } from "./fxState";

const FILTER_DRIVE = 1;
const NONE: Locks = new Set();
const LOCK_1: Locks = new Set([1]);
const A = { bus: 1, slot: 0 } as const;

const withDrive = (): FxState => choose(emptyFxState(), 1, FILTER_DRIVE);

describe("presets", () => {
  it("deletes a slot, and LOCK keeps a bus's presets from being stored or deleted", () => {
    const s = storePresetAt(withDrive(), A, NONE);
    expect(storePresetAt(withDrive(), A, LOCK_1)).toEqual(withDrive());
    expect(deletePresetAt(s, A, LOCK_1)).toBe(s);
    expect(slotsOn(deletePresetAt(s, A, NONE), 1)[0]).toBeNull();
  });
});

describe("FX scenes", () => {
  it("stores all five buses and recalls them, leaving locked buses alone", () => {
    let s = choose(withDrive(), 3, FILTER_DRIVE);
    s = storeSceneAt(s, 4);
    expect(currentScene(s)).toBe(4);
    s = toggleOn(setParam(s, 3, 0, 1), 1);
    expect(currentScene(s)).toBeUndefined();
    const back = recallSceneAt(s, 4, LOCK_1);
    expect(back.buses[3].values[0]).toBe(70);
    expect(back.buses[1].on).toBe(false); // bus 1 is locked
    expect(recallSceneAt(s, 4, NONE).buses[1].on).toBe(true);
    expect(deleteSceneAt(s, 4).scenes[4]).toBeNull();
    expect(recallSceneAt(s, 5, NONE)).toBe(s); // an empty scene does nothing
  });
});

