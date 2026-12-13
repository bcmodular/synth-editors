import { describe, expect, it } from "vitest";
import studio from "../../rig/studio.json";
import type { Strip } from "./addresses";
import { busOutputs, parseRange, parseRigFile, parseSockets, parseStrips, RigFileError } from "./rigFile";

const stripName = (s: Strip) => `${s.kind} ${s.n}`;

describe("FX defaults", () => {
  const withFx = (fx: Record<string, unknown>) => ({ ...studio, fx: [{ slot: 2, source: "bus 3-4", ...fx }] });
  it("refuses an effect the slot can't hold, a parameter it hasn't, or a value out of its choices", () => {
    expect(() => parseRigFile(withFx({ effect: "Wobbler" }))).toThrow('FX 2 can\'t hold "Wobbler"');
    expect(() => parseRigFile(withFx({ effect: "Plate Reverb", params: { Wobble: 1 } }))).toThrow("Wobble isn't a parameter");
    expect(() => parseRigFile(withFx({ params: { Decay: 1 } }))).toThrow("params need an effect");
    expect(() => parseRigFile(withFx({ effect: "Rotary Speaker", params: { Speed: 1 } }))).toThrow("doesn't know");
  });

  it("keeps a slot fed by a bus named for a kind that kind", () => {
    expect(() => parseRigFile(withFx({ effect: "Stereo Delay" }))).toThrow("fed by the Reverb 2 bus, so it needs a reverb");
    expect(parseRigFile(withFx({ effect: "Chamber" })).fx[0]!.effect!.params).toEqual([]);
  });
});

describe("rig file parts", () => {
  it("parses ranges, strips and sockets", () => {
    expect(parseRange({ value: "5-6", where: "x" })).toEqual([5, 6]);
    expect(parseStrips({ value: "aux 3-4", where: "x" })).toEqual([{ kind: "auxin", n: 3 }, { kind: "auxin", n: 4 }]);
    expect(parseStrips({ value: "fxrtn 1", where: "x" })).toEqual([{ kind: "fxrtn", n: 1 }]);
    expect(parseSockets({ value: "XLR 9-10", where: "x" })).toEqual([9, 10]);
    expect(parseSockets({ value: "aux in 5", where: "x" })).toEqual([165]);
    expect(parseSockets({ value: "card 1", where: "x" })).toEqual([129]);
    expect(parseSockets({ value: "AES50-A 1-2", where: "x" })).toEqual([33, 34]); // the SD16's inputs 1-2
    expect(parseSockets({ value: "AES50-B 48", where: "x" })).toEqual([128]);
  });

  it("says where a mistake is", () => {
    expect(() => parseRange({ value: "6-5", where: "sources[2]" })).toThrow("Rig file, sources[2]");
    expect(() => parseStrips({ value: "channel 1", where: "x" })).toThrow(RigFileError);
    expect(() => parseStrips({ value: "ch 33", where: "x" })).toThrow("No ch 33");
    expect(() => parseSockets({ value: "jack 1", where: "x" })).toThrow("isn't a socket");
  });

  it("rejects bad names, colours, icons and mismatched sockets", () => {
    const one = (source: object) => () => parseRigFile({ sources: [source] });
    expect(one({ strip: "ch 1", name: "A name that is far too long" })).toThrow("1-12 characters");
    expect(one({ strip: "ch 1", name: "Kick", colour: "PINK" })).toThrow('colour "PINK"');
    expect(one({ strip: "ch 1", name: "Kick", icon: "Theremin" })).toThrow('icon "Theremin"');
    expect(one({ strip: "ch 1-2", name: "Kick", socket: "XLR 1" })).toThrow("doesn't match the number");
    expect(one({ strip: "aux 1", name: "Kick", socket: "XLR 1" })).toThrow("only channels take a socket");
    expect(one({ strip: "ch 29", name: "DAW 9", takeover: { name: "Out 3", socket: "XLR 1" } })).toThrow("only a source with a socket");
    expect(one({ strip: "ch 29", name: "DAW 9", socket: "card 9", takeover: { name: "Out 3" } })).toThrow("a takeover needs a socket");
    expect(one({ strip: "ch 25-26", name: "DAW 5-6", socket: "card 5-6", takeover: { name: "Dir1", socket: "XLR 11" } })).toThrow("doesn't match the number");
    expect(() => parseRigFile({ buses: [{ bus: "3-4", name: "Reverb", level: "loud" }] })).toThrow('level "loud"');
    const shared = (targets: unknown, extra = {}) => () => parseRigFile({ buses: [{ bus: "11-12", name: "Sampler", targets, ...extra }] });
    expect(shared([])).toThrow("targets must be a list");
    expect(shared([{ name: "P-6" }])).toThrow('target "P-6": every target needs an output');
    expect(shared([{ name: "P-6", output: "aux out 1" }])).toThrow("doesn't match the number");
    expect(shared([{ name: "P-6", output: "aux out 1-2" }], { output: "XLR out 1-2" })).toThrow("takes its output from the first");
  });
});

describe("the studio rig file", () => {
  const rig = parseRigFile(studio);

  it("parses", () => {
    expect(rig.sources.find((s) => s.name === "TB-3")).toMatchObject({
      strips: [{ kind: "ch", n: 15 }, { kind: "ch", n: 16 }], sockets: [35, 36], colour: 2, icon: 31, // SD16 inputs 3-4
    });
    expect(rig.sources.find((s) => s.name === "TR-8S Kick")).toMatchObject({ strips: [{ kind: "ch", n: 11 }], sockets: [43] }); // SD16 11
    expect(rig.sources.find((s) => s.name === "JV-2080")).toMatchObject({ sockets: [9, 10], takeover: null });
    expect(rig.sources.filter((s) => s.takeover).map((s) => [s.name, s.takeover!.name, s.takeover!.sockets])).toEqual([
      ["DAW 5-6", "JV-2080 Dir1", [11, 12]], ["DAW 7-8", "JV-2080 Dir2", [13, 14]],
      ["DAW 9", "TR-8S Out 3", [45]], ["DAW 10", "TR-8S Out 4", [46]], ["DAW 11", "TR-8S Out 5", [47]], ["DAW 12", "TR-8S Out 6", [48]],
    ]);
    expect(rig.unused.map(stripName)).toEqual(["auxin 1", "auxin 2", "auxin 3", "auxin 4", "auxin 5", "auxin 6", "bus 10", "bus 15", "bus 16"]);
    expect(rig.unusedColour).toBe(7);
    expect(rig.unusedOutputs).toHaveLength(9); // aux out 1-5, XLR out 1-4
    expect(rig.spare).toEqual([]);
    const sp = rig.buses.find((b) => b.name === "To SP-404")!;
    expect(sp).toMatchObject({ buses: [11, 12], tap: "pre", level: 767 / 1023, outputs: [{ kind: "main", n: 7 }, { kind: "main", n: 8 }], targets: [] });
    expect(rig.buses.map((b) => b.name)).toEqual(["Reverb 1", "Reverb 2", "Reverb 3", "Delay", "To King Rat", "To SP-404", "To iPad"]);
    expect(rig.fx.map((f) => f.sourceBuses)).toEqual([[1, 2], [3, 4], [5, 6], [7, 8]]);
    expect(rig.fx.map((f) => f.effect?.name)).toEqual(["Ambiance (AMBI)", "Rich Plate (RPLT)", "Hall Reverb (HALL)", "Stereo Delay (DLY)"]);
    expect(rig.cardOut).toHaveLength(30);
    expect(rig.cardOut.at(-1)).toEqual({ card: 32, source: { kind: "main", side: "R" }, tap: "post" });
  });

  it("gives each device's feed and return the same numbers, and every socket to one channel at most", () => {
    const sockets = rig.sources.flatMap((s) => [...s.sockets, ...(s.takeover?.sockets ?? [])]);
    expect(new Set(sockets).size).toBe(sockets.length);
    const outs = Object.fromEntries(rig.buses.filter((b) => b.outputs.length).map((b) => [b.name, b.outputs.map((o) => o.n)]));
    expect(outs).toEqual({ "To King Rat": [6], "To SP-404": [7, 8], "To iPad": [5, 6] });
  });

  it("reads a shared bus: one bus switched between devices, its output from the first", () => {
    const shared = parseRigFile({
      ...studio,
      buses: [{ bus: "11-12", name: "Sampler", tap: "pre", targets: [{ name: "SP-404", output: "XLR out 7-8" }, { name: "iPad", output: "XLR out 5-6" }] }],
    });
    const sampler = shared.buses[0]!;
    expect(sampler.outputs).toEqual([{ kind: "main", n: 7 }, { kind: "main", n: 8 }]);
    expect(sampler.targets.map((t) => t.name)).toEqual(["SP-404", "iPad"]);
    expect(busOutputs(sampler)).toHaveLength(4);
  });

  it("gives every channel at most one source", () => {
    const channels = [...rig.sources, ...rig.spare].flatMap((s) => s.strips).filter((s) => s.kind === "ch").map((s) => s.n);
    expect(new Set(channels).size).toBe(channels.length);
  });
});
