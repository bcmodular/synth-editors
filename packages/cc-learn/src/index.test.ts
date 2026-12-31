import { describe, expect, it } from "vitest";
import { NO_TAKEOVER, ccValue, parseAssignments } from "./index";
import type { CcAssignment, CcInput, Takeover } from "./index";

const a = (cc: number, target: string, channel: number | null = 1): CcAssignment => ({
  channel,
  cc,
  target,
  mode: "jump",
});

describe("assignments", () => {
  it("reads stored assignments, dropping bad ones", () => {
    expect(parseAssignments(null)).toBeNull();
    expect(parseAssignments("nope")).toBeNull();
    expect(parseAssignments(JSON.stringify([a(74, "cutoff"), { cc: "x" }, { ...a(1, "m"), mode: "odd" }]))).toEqual([
      a(74, "cutoff"),
    ]);
  });
});

// Runs a sequence of CC values through one assignment; `current` is the target's value before each, unless the
// last value set is kept (current: "follow").
function run(mode: CcInput["mode"], values: number[], start: number | null, max = 127) {
  let t: Takeover = NO_TAKEOVER;
  let current = start;
  const out: (number | null)[] = [];
  for (const value of values) {
    const r = ccValue({ mode, value, current, max }, t);
    t = r.takeover;
    out.push(r.value);
    if (r.value !== null) current = r.value;
  }
  return out;
}

describe("ccValue", () => {
  it("pickup waits for the knob to reach the value, then follows", () => {
    expect(run("pickup", [10, 20, 49, 60, 30], 50)).toEqual([null, null, 49, 60, 30]);
    expect(run("pickup", [10, 90, 91], 50)).toEqual([null, 90, 91]); // jumped across it
  });

  it("pickup lets go when something else moves the value", () => {
    let t: Takeover = NO_TAKEOVER;
    const step = (value: number, current: number) => {
      const r = ccValue({ mode: "pickup", value, current, max: 127 }, t);
      t = r.takeover;
      return r.value;
    };
    expect(step(50, 50)).toBe(50);
    expect(step(52, 50)).toBe(52);
    expect(step(54, 100)).toBeNull(); // a preset recall moved it to 100
    expect(step(101, 100)).toBe(101);
  });
});
