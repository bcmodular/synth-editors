import { describe, expect, it } from "vitest";
import { initPatch } from "../core/patch";
import { activeSlot, clickSlot, initialState, morphTo, setMode, setParam, toggleMorph } from "./granularState";

const start = () => initialState(initPatch());

describe("granular slots", () => {
  it("stores into an empty slot, recalls a stored one, and knows which one is live", () => {
    let s = setParam(start(), "spread", 40);
    s = clickSlot(s, 2);
    expect(s.slots[2]?.patch.spread).toBe(40);
    expect(activeSlot(s)).toBe(2);
    s = setParam(s, "spread", 90);
    expect(activeSlot(s)).toBe(-1);
    s = clickSlot(s, 2);
    expect(s.patch.spread).toBe(40);
  });

  it("deletes in DEL mode and leaves slots alone in AUDITION", () => {
    let s = clickSlot(start(), 0);
    expect(clickSlot(setMode(s, "audition"), 0).slots[0]).not.toBeNull();
    s = clickSlot(setMode(s, "del"), 0);
    expect(s.slots[0]).toBeNull();
  });

  it("morphs towards a target slot and keeps the blend when turned off", () => {
    let s = setParam(start(), "grains", 0);
    s = clickSlot(setParam(s, "grains", 100), 5); // slot 6 holds grains 100
    s = setParam(s, "grains", 0);
    s = toggleMorph(s);
    s = clickSlot(s, 5);
    expect(s.morph?.target).toBe(5);
    s = morphTo(s, 5, 0.5);
    expect(s.patch.grains).toBe(50);
    expect(setParam(s, "grains", 3).patch.grains).toBe(50); // edits wait while morphing
    s = toggleMorph(s);
    expect(s.morph).toBeNull();
    expect(s.patch.grains).toBe(50);
  });
});
