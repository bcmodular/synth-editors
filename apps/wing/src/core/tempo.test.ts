import { describe, expect, it } from "vitest";
import { findEffect, findParam } from "./effects";
import { CLOCK, roundBpm, START, STOP, syncedDelays, TempoMeter, tempoPlan, timeFor } from "./tempo";
import { studio } from "./testStudio";

// Clock ticks at a tempo, from a start time; returns the time after the last.
function feed(m: TempoMeter, bpm: number, beats: number, from = 0): number {
  const tick = 60_000 / bpm / 24;
  let at = from;
  for (let i = 0; i < beats * 24; i++) m.take([CLOCK], (at += tick));
  return at;
}

describe("TempoMeter", () => {
  it("measures the tempo once a beat has passed, and settles after another", () => {
    const m = new TempoMeter();
    feed(m, 120, 1);
    expect(m.last).toBeNull();
    feed(m, 120, 0.5, 500);
    expect(roundBpm(m.last!)).toBe(120);
    expect(m.settled).toBe(false); // not a whole beat of readings yet
    feed(m, 120, 1, 750);
    expect(m.settled).toBe(true);
  });

  it("isn't settled while the tempo is moving, and keeps the last tempo after Stop", () => {
    const m = new TempoMeter();
    let at = feed(m, 120, 3);
    at = feed(m, 126, 0.5, at);
    expect(m.settled).toBe(false);
    m.take([STOP], at);
    expect([m.running, m.last! > 120]).toEqual([false, true]);
    m.take([START], at + 1000);
    expect(m.running).toBe(true);
    feed(m, 90, 3, at + 1000);
    expect(roundBpm(m.last!)).toBe(90);
    expect(m.settled).toBe(true);
  });
});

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

describe("syncedDelays", () => {
  it("lists the slots holding a delay with a time in ms, with its time and factor now", () => {
    const desk = studio();
    desk.set("/fx/2/time", 250);
    desk.set("/fx/2/fact", "3/4");
    expect(syncedDelays(desk.get)).toEqual([{ slot: 2, name: "Stereo Delay (ST-DL)", time: "250 ms", factor: "factor 3/4", free: false }]);
  });

  it("leaves out delays with a knob for a time, and marks the free ones", () => {
    const desk = studio();
    desk.set("/fx/3/mdl", "OILCAN");
    desk.set("/fx/4/mdl", "TAPE-DL");
    desk.set("/fx/4/time", 300);
    expect(syncedDelays(desk.get, [4]).map((d) => [d.slot, d.factor, d.free])).toEqual([[2, "factor 1/4", false], [4, "", true]]);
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
