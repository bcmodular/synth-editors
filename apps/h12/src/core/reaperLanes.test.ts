import { describe, expect, it } from "vitest";
import { lanesFor, lanesOutcome, lanesRequest, usbOf } from "./reaperLanes";
import type { Recording } from "./wingPlayback";

const JV: Recording = { channel: 3, name: "JV-2080", from: "USB 27", playing: false };
const MIC: Recording = { channel: 20, name: "Mic", from: "AES 1", playing: false };

describe("usbOf", () => {
  it("reads the USB output a recording comes back on, and nothing from another source", () => {
    expect(usbOf("USB 27")).toBe(27);
    expect(usbOf(" USB 41 ")).toBe(41);
    expect(usbOf("AES 1")).toBeUndefined();
    expect(usbOf("USB ?")).toBeUndefined();
  });
});

describe("lanesFor", () => {
  it("asks for a channel's USB output: playback when switched to its recording, write when back to live", () => {
    expect(lanesFor([JV, MIC], 3, true)).toBe("27 playback");
    expect(lanesFor([JV, MIC], 3, false)).toBe("27 write");
  });

  it("asks for all with no channel", () => {
    expect(lanesFor([JV], null, true)).toBe("all playback");
    expect(lanesFor([], null, false)).toBe("all write");
  });

  it("asks for nothing for a channel with no recording, or one that doesn't come back over USB", () => {
    expect(lanesFor([JV, MIC], 9, true)).toBeUndefined();
    expect(lanesFor([JV, MIC], 20, true)).toBeUndefined();
  });
});

describe("lanesRequest", () => {
  it("clears the old result, stores the arguments, runs the script and reads the result, in one request", () => {
    expect(lanesRequest("_RSabc", "27 playback")).toBe("/_/SET/EXTSTATE/synth-lanes/result/none;"
      + "SET/EXTSTATE/synth-lanes/args/27%20playback;_RSabc;GET/EXTSTATE/synth-lanes/result");
  });
});

describe("lanesOutcome", () => {
  const answer = (result: string) => `EXTSTATE\tsynth-lanes\tresult\t${result}\n`;

  it("reads what the script did", () => {
    expect(lanesOutcome(answer("ok: 1 track to playback"))).toBe("ok");
    expect(lanesOutcome(answer("error: no track with MIDI and Audio lanes sends to USB 40"))).toBe("no-tracks");
    expect(lanesOutcome(answer("error: needs a USB output"))).toBe("problem");
  });

  it("tells no answer from a script that didn't run (a wrong action ID leaves the result cleared)", () => {
    expect(lanesOutcome(null)).toBe("no-answer");
    expect(lanesOutcome(answer("none"))).toBe("not-run");
    expect(lanesOutcome("")).toBe("not-run");
  });
});
