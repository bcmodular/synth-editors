import { describe, expect, it } from "vitest";
import { CLOCK, CONTINUE, forwards, START, STOP } from "./clock";

describe("forwards", () => {
  it("forwards clock, Start, Continue and Stop", () => {
    for (const status of [CLOCK, START, CONTINUE, STOP]) expect(forwards([status])).toBe(true);
  });

  it("forwards nothing else", () => {
    expect(forwards([0x90, 60, 100])).toBe(false);
    expect(forwards([0xfe])).toBe(false); // active sensing
    expect(forwards([0xf2, 0, 0])).toBe(false); // song position
  });
});

