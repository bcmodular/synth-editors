import { describe, expect, it } from "vitest";
import { AUDIO_CHANNEL, Framer, METER_CHANNEL, Unframer } from "./frame";

const hex = (bytes: ArrayLike<number>) => Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
const bytes = (text: string) => Uint8Array.from(text.match(/../g)!.map((x) => parseInt(x, 16)));

describe("Framer", () => {
  it("selects the channel when it changes, as in the protocol document's examples", () => {
    const f = new Framer();
    expect(hex(f.frame(0, bytes("d702dfaf0e02")))).toBe("dfd0d702dfaf0e02");
    expect(hex(f.frame(1, bytes("d702dfdf0e02")))).toBe("dfd1d702dfdf0e02");
    expect(hex(f.frame(0, bytes("d702dfd10e02")))).toBe("dfd0d702dfded10e02");
    expect(hex(f.frame(0, bytes("01")))).toBe("01");
  });

  it("marks a 0xdf at the end, or before a byte that would read as a channel", () => {
    const f = new Framer();
    f.frame(AUDIO_CHANNEL, []);
    expect(hex(f.frame(AUDIO_CHANNEL, bytes("d7df17c242dd")))).toBe("d7df17c242dd");
    expect(hex(f.frame(AUDIO_CHANNEL, bytes("d700df")))).toBe("d700dfde");
    expect(hex(f.frame(AUDIO_CHANNEL, bytes("dfdfd1")))).toBe("dfdfded1");
    expect(hex(f.frame(AUDIO_CHANNEL, bytes("dfde")))).toBe("dfdede");
  });
});

describe("Unframer", () => {
  it("drops everything until a channel is selected", () => {
    expect(new Unframer().push(bytes("0102dfd10304"))).toEqual([{ channel: 1, bytes: [3, 4] }]);
  });

  it("reads the document's example: d702dfdeaf0e02 is d702dfaf0e02", () => {
    const u = new Unframer();
    u.push(bytes("dfd1"));
    expect(hex(u.push(bytes("d702dfdeaf0e02"))[0]!.bytes)).toBe("d702dfaf0e02");
  });

  it("splits the stream by channel", () => {
    const runs = new Unframer().push(bytes("dfd10102dfd3aadfd103"));
    expect(runs).toEqual([{ channel: 1, bytes: [1, 2] }, { channel: METER_CHANNEL, bytes: [0xaa] }, { channel: 1, bytes: [3] }]);
  });

  it("keeps its place when an escape is split between chunks", () => {
    const u = new Unframer();
    expect(u.push(bytes("dfd101df"))).toEqual([{ channel: 1, bytes: [1] }]);
    expect(u.push(bytes("de02"))).toEqual([{ channel: 1, bytes: [0xdf, 2] }]);
  });

  it("reads back whatever the framer wrote", () => {
    const cases = ["df", "dfdf", "dfdfd1", "dfde", "d7df17c242dd", "00dfd0dfdddfdedfdf01", "dfaf"];
    for (const data of cases) {
      const framed = new Framer().frame(AUDIO_CHANNEL, bytes(data));
      const runs = new Unframer().push([...framed, 0xdf, 0xd1]); // a channel select ends a trailing escape
      expect(hex(runs.flatMap((r) => r.bytes))).toBe(data);
    }
  });
});
