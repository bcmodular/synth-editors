import { describe, expect, it } from "vitest";
import { padKeys, padTiles, pressPad, typed, type PadState } from "./deckPad";
import { h12Tile } from "./deckStrip";

const pad = (draft: string, over: Partial<PadState> = {}): PadState => ({ draft, current: 11, ready: true, ...over });

describe("typed", () => {
  it("adds a digit, drops a leading 0, and stops past 127", () => {
    expect(typed("1", "2")).toBe("12");
    expect(typed("0", "7")).toBe("7");
    expect(typed("12", "7")).toBe("127");
    expect(typed("12", "8")).toBeUndefined();
    expect(typed("127", "0")).toBeUndefined();
  });
});

describe("padKeys", () => {
  it("lays out the digits, back, Cancel where the pedal key was and Set where Off was", () => {
    expect(padKeys(pad("")).map((k) => k.label)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "⌫", "",
      "", "Cancel", "Set"]);
  });

  it("greys digits that would pass 127, and Set until there's a new number", () => {
    const keys = padKeys(pad("12"));
    expect(keys.slice(0, 10).map((k) => !k.dead)).toEqual([true, true, true, true, true, true, true, false, false, true]);
    expect(padKeys(pad("11"))[14]!.enabled).toBe(false); // what it sends now
    expect(padKeys(pad("74"))[14]).toMatchObject({ enabled: true, lit: true, sub: "CC 74" });
  });
});

describe("pressPad", () => {
  it("types, goes back, cancels and sets", () => {
    expect(pressPad(pad("7"), 3)).toEqual({ kind: "draft", draft: "74" });
    expect(pressPad(pad("74"), 10)).toEqual({ kind: "draft", draft: "7" });
    expect(pressPad(pad("74"), 13)).toEqual({ kind: "close" });
    expect(pressPad(pad("74"), 14)).toEqual({ kind: "set", cc: 74 });
  });

  it("does nothing on a greyed key, or while the H12 is busy", () => {
    expect(pressPad(pad("12"), 7)).toEqual({ kind: "none" }); // 8: 128
    expect(pressPad(pad(""), 14)).toEqual({ kind: "none" });
    expect(pressPad(pad("74", { ready: false }), 14)).toEqual({ kind: "none" });
  });
});

it("shows the number so far and the CC now on the strip", () => {
  const [a, b] = padTiles(pad("74"), h12Tile({ ready: true, busy: false }));
  expect(a).toMatchObject({ top: "Pedal CC", big: "74" });
  expect(b).toMatchObject({ big: "CC 11" });
});
