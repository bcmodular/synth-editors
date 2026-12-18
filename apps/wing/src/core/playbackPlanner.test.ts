import { describe, expect, it } from "vitest";
import { recorded, setPlayback } from "./playbackPlanner";
import { refusal, studio } from "./testStudio";

// The fake studio has two recordings: the JV-2080's (USB 27) and the S-1's (USB 41).
describe("recorded", () => {
  it("lists the sources whose channel has an alternate input, and whether each is playing", () => {
    const desk = studio();
    desk.set("/ch/11/in/set/altsrc", 1);
    expect(recorded(desk.get).map((r) => [r.source.name, r.from, r.playing])).toEqual([["JV-2080", "USB 27", false], ["S-1", "USB 41", true]]);
  });
});

describe("setPlayback", () => {
  it("switches one source to its recording and back, without asking", () => {
    const desk = studio();
    const on = setPlayback(desk, { source: "jv-2080", playback: true });
    expect(on).toMatchObject({ summary: "Switch JV-2080 to its recording (USB 27)", confirm: null });
    expect(on.changes.map((c) => [c.param.address, c.value])).toEqual([["/ch/3/in/set/altsrc", 1]]);
    desk.set("/ch/3/in/set/altsrc", 1);
    expect(setPlayback(desk, { source: "JV-2080", playback: true }).changes).toEqual([]);
    expect(setPlayback(desk, { source: "JV-2080", playback: false }).changes.map((c) => c.value)).toEqual([0]);
  });

  it("takes a channel off the desk's global switch before switching it, so its own switch decides", () => {
    const desk = studio();
    desk.set("/ch/3/in/set/srcauto", 1);
    desk.set("/io/altsw", 1); // the global switch on Alt: the JV-2080, which follows it, plays its recording
    expect(recorded(desk.get).map((r) => r.playing)).toEqual([true, false]);
    const off = setPlayback(desk, { source: "JV-2080", playback: false });
    expect(off.changes.map((c) => [c.param.address, c.value])).toEqual([["/ch/3/in/set/srcauto", 0]]); // its own is on live already
    expect(off.changes[0]!.what).toBe("JV-2080 stops following the desk's global input switch");
    const all = setPlayback(desk, { source: null, playback: false });
    expect(all.changes.map((c) => c.param.address)).toEqual(["/ch/3/in/set/srcauto"]);
    desk.set("/io/altsw", 0);
    const on = setPlayback(desk, { source: "JV-2080", playback: true });
    expect(on.changes.map((c) => [c.param.address, c.value])).toEqual([["/ch/3/in/set/srcauto", 0], ["/ch/3/in/set/altsrc", 1]]);
  });

  it("refuses a source with no recording, or one the desk doesn't have", () => {
    expect(refusal(() => setPlayback(studio(), { source: "TR-8S", playback: true }))).toBe("TR-8S has no recording to play: its channel has no alternate input");
    expect(refusal(() => setPlayback(studio(), { source: "Kazoo", playback: true }))).toMatch(/^No source named "Kazoo"/);
  });

  it("switches every recording at once after asking, and everything back without", () => {
    const desk = studio();
    const on = setPlayback(desk, { source: null, playback: true });
    expect(on.changes.map((c) => c.param.address)).toEqual(["/ch/3/in/set/altsrc", "/ch/11/in/set/altsrc"]);
    expect(on.confirm).toBe("It takes 2 channels off their live inputs");
    desk.set("/ch/3/in/set/altsrc", 1);
    desk.set("/ch/6/in/set/altsrc", 1); // switched on the desk, with no alternate input
    const off = setPlayback(desk, { source: null, playback: false });
    expect(off.changes.map((c) => c.param.address)).toEqual(["/ch/3/in/set/altsrc", "/ch/6/in/set/altsrc"]);
    expect(off.confirm).toBeNull();
  });

  it("refuses to play everything when nothing is recorded", () => {
    const desk = studio();
    desk.set("/ch/3/in/conn/altgrp", "OFF");
    desk.set("/ch/11/in/conn/altgrp", "OFF");
    expect(refusal(() => setPlayback(desk, { source: null, playback: true }))).toMatch(/^No channel has a recording to play/);
  });
});
