import { describe, expect, it } from "vitest";
import { decodePacket, encodeMessage, float, int, str, type OscArg } from "../../../wing/src/core/osc";
import { askLayout, askSwitches, CHANNELS, EMPTY, heard, recordingFor, recordings, switchAll, switchChannel, type WingState } from "./wingPlayback";

const said = (s: WingState, address: string, ...args: OscArg[]) => heard(s, encodeMessage(address, args));
const sent = (packets: Uint8Array[]) => packets.flatMap((p) => decodePacket(p)).map((m) => [m.address, ...m.args.map((a) => a.value)]);

// The TB-3 on ch 11 with its track on USB 39, and the S-1 on ch 12 with none.
function studio(): WingState {
  let s = said(EMPTY, "/ch/11/name", str("TB-3"));
  s = said(s, "/ch/11/in/conn/altgrp", str("USB"));
  s = said(s, "/ch/11/in/conn/altin", str("39"), float(0.3), int(39));
  s = said(s, "/ch/11/in/set/altsrc", str("0"), float(0), int(0));
  s = said(s, "/ch/12/name", str("S-1"));
  return said(s, "/ch/12/in/conn/altgrp", str("OFF"));
}

describe("what the desk is asked", () => {
  it("asks every channel's name and alternate input", () => {
    const asked = sent(askLayout());
    expect(asked).toHaveLength(CHANNELS * 3);
    expect(asked.slice(0, 3)).toEqual([["/ch/1/name"], ["/ch/1/in/conn/altgrp"], ["/ch/1/in/conn/altin"]]);
  });

  it("asks the global switch and the switches of the channels with a recording", () => {
    expect(sent(askSwitches(studio()))).toEqual([["/io/altsw"], ["/ch/11/in/set/altsrc"], ["/ch/11/in/set/srcauto"]]);
  });
});

describe("recordings", () => {
  it("lists the channels with an alternate input, by the desk's answers", () => {
    expect(recordings(studio())).toEqual([{ channel: 11, name: "TB-3", from: "USB 39", playing: false }]);
    expect(recordings(said(studio(), "/ch/11/in/set/altsrc", int(1)))[0]?.playing).toBe(true);
  });

  it("goes by the global switch for a channel that follows it", () => {
    const following = said(studio(), "/ch/11/in/set/srcauto", int(1));
    expect(recordings(following)[0]?.playing).toBe(false);
    expect(recordings(said(following, "/io/altsw", int(1)))[0]?.playing).toBe(true);
    expect(recordings(said(studio(), "/io/altsw", int(1)))[0]?.playing).toBe(false); // on its own switch
  });

  it("finds a synth's by its channel's name", () => {
    const all = recordings(studio());
    expect(recordingFor(all, "tb-3")?.channel).toBe(11);
    expect(recordingFor(all, "S-1")).toBeUndefined();
  });

  it("ignores what it can't read, and other settings", () => {
    expect(heard(studio(), new Uint8Array([1, 2, 3]))).toEqual(studio());
    expect(said(studio(), "/ch/11/fdr", float(0))).toEqual(studio());
  });
});

describe("switching", () => {
  it("writes the channel's own switch, then asks again", () => {
    expect(sent(switchChannel(studio(), 11, true))).toEqual([
      ["/ch/11/in/set/altsrc", 1], ["/ch/11/in/set/srcauto"], ["/ch/11/in/set/altsrc"]]);
  });

  it("takes a channel off the global switch first", () => {
    const following = said(studio(), "/ch/11/in/set/srcauto", int(1));
    expect(sent(switchChannel(following, 11, false)).slice(0, 2)).toEqual([["/ch/11/in/set/srcauto", 0], ["/ch/11/in/set/altsrc", 0]]);
  });

  it("switches every recording that isn't there yet", () => {
    let s = said(studio(), "/ch/3/in/conn/altgrp", str("USB"));
    s = said(s, "/ch/3/in/set/altsrc", int(1));
    expect(sent(switchAll(s, true)).filter((m) => m.length > 1)).toEqual([["/ch/11/in/set/altsrc", 1]]);
    expect(sent(switchAll(s, false)).filter((m) => m.length > 1)).toEqual([["/ch/3/in/set/altsrc", 0]]);
  });
});
