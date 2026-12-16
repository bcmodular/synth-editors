import { describe, expect, it } from "vitest";
import { busSide, colourName, colourNumber, insertName, insertSlot, outputBus, tapName } from "./enums";

describe("desk enums", () => {
  it("names colours from 1", () => {
    expect(colourName(1)).toBe("gray blue");
    expect(colourName(9)).toBe("red");
    expect(colourName(0)).toBe("colour 0");
    expect(colourNumber("Green")).toBe(5);
    expect(colourNumber("black")).toBeNull();
  });

  it("names tap points", () => {
    expect(tapName("PRE")).toBe("pre");
    expect(tapName("GRP")).toBe("group");
    expect(tapName("")).toBe("post");
  });

  it("maps insert names and output sources to slots and buses", () => {
    expect(insertSlot("NONE")).toBeNull();
    expect(insertSlot("FX12")).toBe(12);
    expect(insertName(3)).toBe("FX3");
    expect(outputBus("BUS", 7)).toBe(4);
    expect(outputBus("BUS", 8)).toBe(4);
    expect(outputBus("MAIN", 1)).toBeNull();
    expect([busSide(4, 0), busSide(4, 1)]).toEqual([7, 8]);
  });
});
