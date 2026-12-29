import { describe, expect, it } from "vitest";
import studio from "../../rig/studio.json";
import { parseRigFile, RigFileError } from "./rigFile";

const minimal = () => ({
  sources: [{ strip: "ch 3", name: "JV-2080", colour: "green", socket: "LCL 17-18" }, { strip: "ch 9", name: "Mic", socket: "LCL 24", phantom: "check first" }],
  spare: { channels: ["ch 18-20"], buses: ["bus 7-16"] },
  buses: [{ bus: 1, name: "Reverb", tap: "post", level: "0 dB", main: true }, { bus: 5, name: "To King Rat", level: "-3 dB", output: "XLR out 4" }],
  fx: [{ slot: 1, on: "bus 1" }],
  outputs: [{ output: "XLR out 1-2", source: "monitor speakers" }, { output: "XLR out 4", source: "bus 5" }],
  manual: ["Set gains by hand."],
});

describe("parseRigFile", () => {
  it("reads the studio's rig file", () => {
    const rig = parseRigFile(studio);
    expect(rig.sources).toHaveLength(30);
    expect(rig.sources.find((s) => s.name === "TR-8S")).toMatchObject({ strip: { kind: "ch", n: 9 }, socket: { group: "LCL", n: 1, stereo: true }, colour: 9 });
    expect(rig.sources.find((s) => s.name === "DAW 18")!.socket).toEqual({ group: "USB", n: 18, stereo: false });
    expect(rig.buses.map((b) => [b.bus, b.name, b.main, b.outputs])).toEqual([
      [1, "Reverb 1", true, []], [2, "Reverb 2", true, []], [3, "Reverb 3", true, []], [4, "Delay", true, []],
      [5, "To SP-404", false, [5, 6]], [6, "To tablet", false, [7, 8]],
    ]);
    expect(rig.buses[4]).toMatchObject({ tap: "pre", levelDb: 0 });
    expect(rig.buses.map((b) => b.notFrom)).toEqual([[], [], [], [], [{ kind: "ch", n: 14 }], [{ kind: "ch", n: 15 }]]); // each sampler's own channel
    expect(rig.fx).toEqual([{ slot: 1, bus: 1 }, { slot: 2, bus: 2 }, { slot: 3, bus: 3 }, { slot: 4, bus: 4 }]);
    expect(rig.spareChannels.map((s) => s.n)).toEqual([6, 16, 33, 34, 35, 36, 37, 38, 39, 40]);
    expect(rig.externals).toEqual([{ slot: 16, name: "King Rat", send: [4], back: { group: "LCL", n: 23, stereo: false } }]);
    expect(rig.spareBuses).toEqual([7, 8, 9, 10, 11, 12, 13, 14, 15, 16]);
  });

  it("reads each source's recording track and the mixes recorded as heard", () => {
    const rig = parseRigFile(studio);
    expect(rig.sources.find((s) => s.name === "JV-2080")!.track).toEqual({ group: "USB", n: 27, stereo: true });
    expect(rig.sources.find((s) => s.name === "TR-8S Out 4")!.track).toEqual({ group: "USB", n: 48, stereo: false });
    expect(rig.sources.find((s) => s.name === "DAW 1-2")!.track).toBeNull();
    expect(rig.usbMixes).toEqual([{ first: 1, bus: null }, { first: 3, bus: 1 }, { first: 5, bus: 2 }, { first: 7, bus: 3 }, { first: 9, bus: 4 }]);
  });

  it("refuses a track that isn't on USB, isn't as wide as its socket, or shares a USB socket", () => {
    const withTrack = (track: string, more: object = {}) => ({ ...minimal(), sources: [{ strip: "ch 3", name: "JV-2080", socket: "LCL 17-18", track }], ...more });
    expect(() => parseRigFile(withTrack("LCL 1-2"))).toThrow(/must be on USB/);
    expect(() => parseRigFile(withTrack("USB 25"))).toThrow(/as wide as its socket/);
    expect(() => parseRigFile(withTrack("USB 1-2", { usb: { outputs: [{ output: "USB 1-2", source: "main" }] } }))).toThrow(/USB out 1" is there twice/);
    expect(() => parseRigFile({ ...minimal(), usb: { outputs: [{ output: "USB 3", source: "main" }] } })).toThrow(/isn't a pair of USB outputs/);
    expect(() => parseRigFile({ ...minimal(), usb: { outputs: [{ output: "USB 3-4", source: "aux 1" }] } })).toThrow(/isn't main or a bus/);
  });

  it("reads the monitor path: the speakers on a pair of XLR outs, the phones on the front jack", () => {
    expect(parseRigFile(minimal()).monitors).toEqual([{ kind: "speakers", group: "LCL", first: 1, label: "XLR out 1-2", levelDb: null }]);
    const phones = { ...minimal(), outputs: [{ output: "front phones", source: "monitor phones" }, { output: "XLR out 7-8", source: "monitor speakers", level: "0 dB" }] };
    expect(parseRigFile(phones).monitors.map((m) => [m.kind, m.group, m.first, m.levelDb])).toEqual([["phones", "AUX", 7, null], ["speakers", "LCL", 7, 0]]);
    expect(() => parseRigFile({ ...minimal(), outputs: [{ output: "XLR out 3", source: "monitor speakers" }] })).toThrow(/needs a pair of XLR outs/);
  });

  it("reads the main mix on a pair of XLR outs", () => {
    expect(parseRigFile({ ...minimal(), outputs: [{ output: "XLR out 1-2", source: "main" }] }).mainOutputs).toEqual([1, 2]);
    expect(() => parseRigFile({ ...minimal(), outputs: [{ output: "XLR out 1", source: "main" }] })).toThrow(/needs a pair of XLR outs/);
  });

  it("turns what the app can't set into steps by hand", () => {
    expect(parseRigFile(minimal()).manual).toEqual([
      "Mic: phantom power, check first (switch it on the desk; the app never does)",
      "Choose each effect by ear and load it from the Effects panel or the chat: the rig file doesn't name the Wing's models yet.",
      "Set gains by hand.",
    ]);
  });

  const broken: [string, (r: ReturnType<typeof minimal>) => void, RegExp][] = [
    ["a stereo source on two strips", (r) => (r.sources[0]!.strip = "ch 3-4"), /must be one strip/],
    ["a strip the desk doesn't have", (r) => (r.sources[0]!.strip = "ch 41"), /no ch 41/],
    ["a socket the desk doesn't have", (r) => (r.sources[0]!.socket = "LCL 25"), /isn't one socket or a pair/],
    ["three sockets", (r) => (r.sources[0]!.socket = "LCL 1-3"), /isn't one socket or a pair/],
    ["an unknown colour", (r) => (r.sources[0]!.colour = "beige"), /colour the desk doesn't/],
    ["a name used twice", (r) => (r.sources[1]!.name = "jv-2080"), /"jv-2080" is there twice/],
    ["a strip used twice", (r) => (r.sources[1]!.strip = "ch 3"), /the strip "ch 3" is there twice/],
    ["a level that isn't in dB", (r) => (r.buses[0]!.level = "loud"), /isn't in dB/],
    ["an output that isn't an XLR out", (r) => (r.buses[1]!.output = "P16 3"), /isn't an XLR out/],
    ["an output used twice", (r) => Object.assign(r.buses[0]!, { output: "XLR out 4" }), /the output "XLR out 4" is there twice/],
    ["an insert in a slot an effect has", (r) => Object.assign(r, { inserts: [{ slot: r.fx[0]!.slot, name: "Pedal", send: "XLR out 8", return: "LCL 23" }] }), /the slot "FX \d+" is there twice/],
    ["an insert sent as a pair and returned on one socket", (r) => Object.assign(r, { inserts: [{ slot: 9, name: "Pedal", send: "XLR out 7-8", return: "LCL 23" }] }), /same width/],
    ["an effect that isn't on a bus", (r) => (r.fx[0]!.on = "ch 1"), /isn't an FX slot on a bus/],
  ];
  it.each(broken)("refuses %s", (_what, breakIt, why) => {
    const raw = minimal();
    breakIt(raw);
    expect(() => parseRigFile(raw)).toThrow(RigFileError);
    expect(() => parseRigFile(raw)).toThrow(why);
  });
});
