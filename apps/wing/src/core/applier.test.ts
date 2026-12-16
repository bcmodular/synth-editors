import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { applyChanges, NotAllowed, sameValue, showValue, type DeskIO, type Write } from "./applier";
import { p, type Param } from "./addresses";
import type { DeskValue } from "./value";

// A desk that stores what it is written, after `store` has had its say (rounding, or ignoring the write).
class Desk implements DeskIO {
  readonly values = new Map<string, DeskValue>();
  readonly written: string[] = [];
  store: (address: string, value: DeskValue) => DeskValue | undefined = (_a, v) => v;

  async read(param: Param): Promise<DeskValue> {
    const v = this.values.get(param.address);
    if (v === undefined) throw new Error("no answer");
    return v;
  }

  async write(param: Param, value: DeskValue): Promise<void> {
    this.written.push(param.address);
    const stored = this.store(param.address, value);
    if (stored !== undefined) this.values.set(param.address, stored);
  }
}

const ANY = [/^\/fx\//];
const time = (value: number, extra: Partial<Write> = {}): Write => ({ param: p("/fx/2/time", "f"), value, what: "FX 2 time", unit: "ms", ...extra });

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function apply(desk: Desk, changes: Write[], allowed = ANY) {
  const done = applyChanges(desk, changes, allowed);
  await vi.advanceTimersByTimeAsync(1000);
  return done;
}

describe("sameValue", () => {
  it("allows for a float's rounding on the wire, and no more", () => {
    expect(sameValue(Math.fround(0.35), 0.35)).toBe(true);
    expect(sameValue(0.36, 0.35)).toBe(false);
    expect(sameValue(375.4, 375, 0.5)).toBe(true);
    expect(sameValue(376, 375, 0.5)).toBe(false);
  });

  it("compares text as written, and nothing with a value never read", () => {
    expect(sameValue("ST", "ST")).toBe(true);
    expect(sameValue("X", "ST")).toBe(false);
    expect(sameValue(undefined, 1)).toBe(false);
    expect(sameValue("1", 1)).toBe(false);
  });
});

describe("showValue", () => {
  it("shows a value in its unit", () => {
    expect(showValue({ unit: "ms" }, 375)).toBe("375 ms");
    expect(showValue({}, Math.fround(0.35))).toBe("0.35");
    expect(showValue({}, "ST")).toBe("ST");
    expect(showValue({ unit: "ms" }, undefined)).toBe("?");
  });
});

describe("applyChanges", () => {
  it("writes each value and reads it back", async () => {
    const desk = new Desk();
    const result = await apply(desk, [time(375), { param: p("/fx/2/mode", "s"), value: "X", what: "FX 2 mode" }]);
    expect(result).toEqual({ written: 2, total: 2, mismatches: [] });
    expect(desk.values.get("/fx/2/time")).toBe(375);
    expect(desk.values.get("/fx/2/mode")).toBe("X");
  });

  it("refuses an address outside the allowed list before writing anything", async () => {
    const desk = new Desk();
    const changes = [time(375), { param: p("/ch/1/fdr", "f"), value: 0, what: "ch 1 fader" }];
    await expect(applyChanges(desk, changes, ANY)).rejects.toBeInstanceOf(NotAllowed);
    expect(desk.written).toEqual([]);
  });

  it("accepts a value the desk rounded to its own step", async () => {
    const desk = new Desk();
    desk.store = (_a, v) => Math.round(Number(v));
    expect((await apply(desk, [time(374.6, { tolerance: 0.51 })])).mismatches).toEqual([]);
  });

  it("reports a value the desk didn't take", async () => {
    const desk = new Desk();
    desk.values.set("/fx/2/time", 100);
    desk.store = () => undefined;
    const result = await apply(desk, [time(375)]);
    expect(result.mismatches).toEqual([{ change: time(375), got: 100 }]);
  });

  it("reports a setting the desk doesn't have", async () => {
    const desk = new Desk();
    desk.write = async () => {
      throw new Error("The desk has no setting /fx/2/time");
    };
    expect((await apply(desk, [time(375)])).mismatches).toEqual([{ change: time(375), got: undefined }]);
  });

  it("writes in step order, and stops at the first step that doesn't read back", async () => {
    const desk = new Desk();
    desk.store = (a, v) => (a.endsWith("/mdl") ? undefined : v);
    const model: Write = { param: p("/fx/2/mdl", "s"), value: "HALL", what: "FX 2 → Hall", step: 1 };
    const result = await apply(desk, [time(375, { step: 2 }), model]);
    expect(desk.written).toEqual(["/fx/2/mdl"]);
    expect(result).toMatchObject({ written: 1, total: 2 });
    expect(result.mismatches[0]?.change).toBe(model);
  });

  it("gives the desk a moment before calling a stale read a mismatch", async () => {
    const desk = new Desk();
    desk.values.set("/fx/2/time", 100);
    desk.store = () => undefined;
    setTimeout(() => desk.values.set("/fx/2/time", 375), 250);
    expect((await apply(desk, [time(375)])).mismatches).toEqual([]);
  });
});
