import { describe, expect, it } from "vitest";
import { EFFECTS } from "../core/fx";
import { FX_GROUPS } from "./fxGroups";

describe("effect groups", () => {
  it("hold every effect once", () => {
    const ids = FX_GROUPS.flatMap((g) => g.effects.map((fx) => fx.id));
    expect([...ids].sort((a, b) => a - b)).toEqual(EFFECTS.map((fx) => fx.id).sort((a, b) => a - b));
  });
});
