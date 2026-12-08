import { describe, expect, it } from "vitest";
import { demoPatch } from "../editor/demoPatch";
import { setParam, setPatchName } from "./patch";
import { param } from "./paramValue";
import {
  busFromPatch, commonBytes, newPerformance, partBytes, performanceDiff, performanceDt1s, RHYTHM_SETS,
  ROUTES, setBus, setPart, soundLabel, type PartSound, type PartSource, type Performance,
} from "./performance";
import { performanceFrom, performanceFromJson, performanceToJson } from "./performanceFile";
import { parseDt1 } from "./sysex";

const bus = demoPatch()[0]!;
const perf = (): Performance => newPerformance("LIVE SET", bus, ["64voicePiano", "Bright Piano", "Classique", "Nice Piano"]);
const sent = (msgs: number[][]) => msgs.map((m) => parseDt1(m)!).map((d) => ({ addr: [...d.addr], data: d.data }));
const libraryPatch = setPatchName(demoPatch(), "MY PAD");

describe("a new performance", () => {
  it("has PR-A 001–004 on parts 6–9 and a PR-A rhythm set on 10, all dry", () => {
    const p = perf();
    expect(p.parts.map((x) => soundLabel(x.sound))).toEqual(["PR-A 001", "PR-A 002", "PR-A 003", "PR-A 004", "PR-A 001"]);
    expect(p.parts[4]!.sound.name).toBe("PopDrumSet 1");
    expect(p.parts.every((x) => ROUTES[x.route] === "DRY")).toBe(true);
  });

  it("lists twelve rhythm sets, two per group", () => {
    expect(RHYTHM_SETS).toHaveLength(12);
    expect(RHYTHM_SETS.filter((r) => r.groupId === 7).map((r) => r.name)).toEqual(["PowerDrmSet2", "PowerRaveSet"]);
  });
});

describe("Performance Common", () => {
  const c = commonBytes(setBus(perf(), 0, setParam([bus], param("reverbType"), 6)[0]!));

  it("is 0x44 bytes, starting with the name", () => {
    expect(c).toHaveLength(0x44);
    expect(String.fromCharCode(...c.slice(0, 12))).toBe("LIVE SET    ");
  });

  it("takes EFX A from the performance and B and C from parts 15 and 16", () => {
    expect([c[0x0c], c[0x42], c[0x43]]).toEqual([0, 14, 15]);
  });

  it("holds bus A's EFX, chorus and reverb one byte on from Patch Common", () => {
    expect(c.slice(0x0d, 0x2d)).toEqual(bus.slice(0x0c, 0x27).concat([6], bus.slice(0x28, 0x2c)));
    expect(c[0x28]).toBe(6); // Reverb Type
  });

  it("turns the key ranges on, with tempo 120 from the system clock", () => {
    expect([c[0x2d], c[0x2e], c[0x2f], c[0x41]]).toEqual([7, 8, 1, 1]);
  });
});

describe("a Performance Part", () => {
  it("is 0x1A bytes: on, the channel of its number, the patch, the mix, the JV's defaults", () => {
    const part = { ...perf().parts[1]!, level: 90, pan: 30, keyLow: 36, keyHigh: 72 };
    expect(partBytes(part, 7)).toEqual([
      1, 6, 0, 3, 0, 1, 90, 30, 48, 50, 0, 127, 127, 127, 1, 1, 1, 36, 72, 3, 0, 0, 0, 8, 0, 0,
    ]);
  });

  it("routes by Output Assign and Output Select", () => {
    const at = (route: string) => {
      const b = partBytes({ ...perf().parts[0]!, route: ROUTES.indexOf(route as never) }, 6);
      return [b[0x0a], b[0x19]];
    };
    expect(["DRY", "EFX A", "EFX B", "EFX C", "DIR 1", "DIR 2", "PATCH"].map(at))
      .toEqual([[0, 0], [1, 0], [1, 1], [1, 2], [2, 0], [3, 0], [4, 0]]);
  });

  it("names a patch above 16 in two nibbles", () => {
    const sound = { kind: "jv" as const, groupId: 7, number: 128, name: "" };
    expect(partBytes({ ...perf().parts[0]!, sound }, 6).slice(2, 6)).toEqual([0, 7, 7, 15]);
  });
});

describe("sending a whole performance", () => {
  const withLibrary = setPart(perf(), 2, { sound: { kind: "patch", name: "MY PAD", patch: libraryPatch } });
  const msgs = sent(performanceDt1s(withLibrary));

  it("sends Common first, switches the eleven other parts off, then the five parts", () => {
    expect(msgs[0]!.addr).toEqual([1, 0, 0, 0]);
    const off = msgs.slice(1, 12);
    expect(off.map((m) => m.addr[2]! - 0x10 + 1)).toEqual([1, 2, 3, 4, 5, 11, 12, 13, 14, 15, 16]);
    expect(off.every((m) => m.data.length === 1 && m.data[0] === 0)).toBe(true);
    expect(msgs.slice(12, 17).map((m) => m.addr)).toEqual([0x15, 0x16, 0x17, 0x18, 0x19].map((a) => [1, 0, a, 0]));
  });

  it("writes only the EFX fields of parts 15 and 16's patches", () => {
    const carriers = msgs.slice(17, 19);
    expect(carriers.map((m) => m.addr)).toEqual([[2, 14, 0, 0x0c], [2, 15, 0, 0x0c]]);
    expect(carriers.every((m) => m.data.length === 21)).toBe(true);
  });

  it("sends a library patch whole to its part, after the part's block", () => {
    const patch = msgs.slice(19);
    expect(patch).toHaveLength(9);
    expect(patch.every((m) => m.addr[0] === 2 && m.addr[1] === 7)).toBe(true);
    expect(String.fromCharCode(...patch[0]!.data.slice(0, 12))).toBe("MY PAD      ");
    expect(msgs.find((m) => m.addr.join() === "1,0,23,0")!.data.slice(2, 6)).toEqual([0, 1, 0, 0]);
  });
});

describe("sending a change", () => {
  it("sends one byte for a level", () => {
    const { edits, bulk } = performanceDiff(perf(), setPart(perf(), 0, { level: 64 }));
    expect(sent(edits.map((e) => e.msg))).toEqual([{ addr: [1, 0, 0x15, 6], data: [64] }]);
    expect(bulk).toEqual([]);
  });

  it("sends the patch's group and number together", () => {
    const sound = { kind: "jv" as const, groupId: 3, number: 18, name: "" };
    const { edits } = performanceDiff(perf(), setPart(perf(), 0, { sound }));
    expect(sent(edits.map((e) => e.msg))).toEqual([{ addr: [1, 0, 0x15, 2], data: [0, 3, 1, 1] }]);
  });

  it("sends a route's two bytes", () => {
    const { edits } = performanceDiff(perf(), setPart(perf(), 4, { route: ROUTES.indexOf("EFX C") }));
    expect(sent(edits.map((e) => e.msg))).toEqual([{ addr: [1, 0, 0x19, 0x0a], data: [1] }, { addr: [1, 0, 0x19, 0x19], data: [2] }]);
  });

  it("sends a library patch whole when a part takes one, and again only when it changes", () => {
    const one = setPart(perf(), 1, { sound: { kind: "patch", name: "MY PAD", patch: libraryPatch } });
    const first = performanceDiff(perf(), one);
    expect(sent(first.edits.map((e) => e.msg))).toEqual([{ addr: [1, 0, 0x16, 2], data: [0, 1, 0, 0] }]);
    expect(first.bulk).toHaveLength(9);
    expect(performanceDiff(one, setPart(one, 1, { level: 1 })).bulk).toEqual([]);
    const other = setPart(one, 1, { sound: { kind: "patch", name: "B", patch: setPatchName(libraryPatch, "B") } });
    expect(performanceDiff(one, other)).toMatchObject({ edits: [] });
    expect(performanceDiff(one, other).bulk).toHaveLength(9);
  });

  it("sends a bus edit to Performance Common for A and to the carrier part's patch for B and C", () => {
    const edited = setParam([bus], param("efxMixSend"), 99)[0]!;
    const to = (b: number) => sent(performanceDiff(perf(), setBus(perf(), b, edited)).edits.map((e) => e.msg));
    expect(to(0)).toEqual([{ addr: [1, 0, 0, 0x1b], data: [99] }]);
    expect(to(1)).toEqual([{ addr: [2, 14, 0, 0x1a], data: [99] }]);
    expect(to(2)).toEqual([{ addr: [2, 15, 0, 0x1a], data: [99] }]);
  });

  it("sends each changed byte on its own, so a later change always replaces an earlier one", () => {
    const { edits } = performanceDiff(perf(), { ...perf(), name: "LIVE SOT" });
    expect(sent(edits.map((e) => e.msg))).toEqual([{ addr: [1, 0, 0, 6], data: [0x4f] }]);
    const both = performanceDiff(perf(), setPart(perf(), 0, { level: 1, pan: 2 })).edits;
    expect(both.map((e) => e.key)).toEqual(["01 00 15 06", "01 00 15 07"]);
  });

  it("keeps chorus and reverb edits on buses B and C to itself: the JV has one of each", () => {
    const edited = setParam([bus], param("reverbType"), 2)[0]!;
    expect(performanceDiff(perf(), setBus(perf(), 1, edited)).edits).toEqual([]);
  });
});

describe("a bus from a patch", () => {
  it("copies the patch's EFX and leaves the bus's chorus and reverb", () => {
    let patch = setParam(demoPatch(), param("efxType"), 9);
    patch = setParam(patch, param("reverbType"), 1);
    const next = busFromPatch(perf(), 0, patch[0]!).buses[0]!;
    expect(next[0x0c]).toBe(9);
    expect(next[0x27]).toBe(bus[0x27]);
  });
});

describe("keeping a performance", () => {
  it("round-trips through JSON", () => {
    const p = setPart(perf(), 3, { sound: { kind: "patch", name: "MY PAD", patch: libraryPatch }, on: false });
    expect(performanceFrom(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });

  it("keeps where a library patch came from, and drops a source that makes no sense", () => {
    const from = (source: unknown) => ({ kind: "patch", name: "X", patch: libraryPatch, source });
    const read = (source: unknown) => performanceFrom({ ...perf(), parts: perf().parts.map((x, i) => (i ? x : { ...x, sound: from(source) })) })!;
    const at = (source: unknown) => (read(source).parts[0]!.sound as { source?: unknown }).source;
    expect(at({ kind: "file", path: "Pads/Warm.syx" })).toEqual({ kind: "file", path: "Pads/Warm.syx" });
    expect(at({ kind: "set", path: null, slot: 3 })).toEqual({ kind: "set", path: null, slot: 3 });
    expect(at({ kind: "set", path: "A.jvset", slot: 1.5 })).toBeUndefined();
    expect(at({ kind: "file", path: 7 })).toBeUndefined();
  });

  it("reads a file's text, or says it isn't a performance", () => {
    const p = perf();
    expect(performanceFromJson(performanceToJson(p))).toEqual(p);
    expect(performanceFromJson("not json")).toBeUndefined();
    expect(performanceFromJson("{}")).toBeUndefined();
  });

  it("sends nothing to the JV when only a patch's source changes", () => {
    const sound = (source?: PartSource): PartSound => ({ kind: "patch", name: "X", patch: libraryPatch, ...(source && { source }) });
    const before = setPart(perf(), 0, { sound: sound() });
    const after = setPart(before, 0, { sound: sound({ kind: "file", path: "a.syx" }) });
    expect(performanceDiff(before, after, 0x10)).toEqual({ edits: [], bulk: [] });
  });

  it("refuses what isn't one", () => {
    const p = JSON.parse(JSON.stringify(perf())) as Record<string, unknown[]>;
    expect(performanceFrom(null)).toBeUndefined();
    expect(performanceFrom({ ...p, parts: p.parts!.slice(1) })).toBeUndefined();
    expect(performanceFrom({ ...p, buses: [[1, 2, 3]] })).toBeUndefined();
    expect(performanceFrom({ ...p, parts: p.parts!.map((x) => ({ ...(x as object), level: 300 })) })).toBeUndefined();
  });
});
