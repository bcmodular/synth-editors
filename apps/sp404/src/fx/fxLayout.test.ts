import { describe, expect, it } from "vitest";
import { EFFECTS } from "../core/effects";
import { FX_LAYOUT } from "./fxLayout";

describe("FX_LAYOUT", () => {
  it("has one layout per effect, in id order, with a control per parameter", () => {
    expect(FX_LAYOUT).toHaveLength(EFFECTS.length);
    EFFECTS.forEach((fx, i) => {
      const layout = FX_LAYOUT[i]!;
      expect(layout.name.toLowerCase()).toBe(fx.name.toLowerCase());
      expect(layout.controls).toHaveLength(fx.params.length);
    });
  });
});
