import { describe, expect, it } from "vitest";
import { findEffect, findParam } from "./effects";
import { tempoPlan, timeFor } from "./tempo";
import { studio } from "./testStudio";

// Clock ticks at a tempo, from a start time; returns the time after the last.

const time = (code: string) => findParam(findEffect(code)!, "time")!;

describe("timeFor", () => {
  it("is a beat where the delay's range allows it", () => {
    expect(timeFor(time("ST-DL"), 120)).toEqual({ ms: 500, beats: 1 });
    expect(timeFor(time("ST-DL"), 90)).toEqual({ ms: 667, beats: 1 });
  });

  it("is the longest shorter note that fits a short delay", () => {
    expect(timeFor(time("TAPE-DL"), 120)).toEqual({ ms: 500, beats: 1 }); // 60-650 ms
    expect(timeFor(time("TAPE-DL"), 80)).toEqual({ ms: 375, beats: 0.5 });
    expect(timeFor(time("TAPE-DL"), 40)).toEqual({ ms: 375, beats: 0.25 });
  });
});

describe("tempoPlan", () => {
  it("sets every synced delay's time, without asking", () => {
    const desk = studio();
    desk.set("/fx/4/mdl", "TAPE-DL");
    const plan = tempoPlan(desk, 90);
    expect(plan.summary).toBe("Set the delays to 90 BPM: FX 2 667 ms, FX 4 333 ms");
    expect(plan.confirm).toBeNull();
    expect(plan.changes.map((c) => [c.param.address, c.value, c.what])).toEqual([
      ["/fx/2/time", 667, "FX 2 time 667 ms"],
      ["/fx/4/time", 333, "FX 4 time 333 ms"],
    ]);
  });

  it("leaves a delay running free alone, and writes nothing that's already right", () => {
    const desk = studio();
    desk.set("/fx/2/time", 500);
    expect(tempoPlan(desk, 120).changes).toEqual([]);
    expect(tempoPlan(desk, 100, [2]).changes).toEqual([]);
    expect(tempoPlan(desk, 100, [2]).summary).toBe("Set the delays to 100 BPM");
  });
});
