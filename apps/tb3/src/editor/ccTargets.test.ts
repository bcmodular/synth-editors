import { describe, expect, it, vi } from "vitest";
import { getEfxType, setEfxType } from "../core/patch";
import { demoPatch } from "./demoPatch";
import { efxTarget } from "./ccTargets";
import { writeTarget } from "./useLaunchkey";
import type { CcTargetsCtx } from "./useLaunchkey";

const COMP_THRESHOLD = efxTarget(1, 0x04);

describe("EFX targets read and write", () => {
  const ctx = (typeIndex: number): CcTargetsCtx => ({
    patch: setEfxType(demoPatch(), 1, typeIndex),
    setParam: vi.fn(),
    setEfxByte: vi.fn(),
    tuning: 64,
    setTuning: vi.fn(),
    morph: null,
    setMorph: vi.fn(),
  });

  it("sets the byte while its type is selected, and leaves it alone otherwise", () => {
    const comp = ctx(1);
    expect(getEfxType(comp.patch!, 1)).toBe(1);
    writeTarget(comp, COMP_THRESHOLD, 30, vi.fn());
    expect(comp.setEfxByte).toHaveBeenCalledWith(1, 0x04, 30);
    const other = ctx(2);
    writeTarget(other, COMP_THRESHOLD, 30, vi.fn());
    expect(other.setEfxByte).not.toHaveBeenCalled();
  });
});
