import { describe, expect, it } from "vitest";
import { address, requestDefinitions, requestValue, TokenParser, valueBytes } from "./tokens";

const intBytes = (value: number) => valueBytes({ as: "int", value });
const floatBytes = (value: number) => valueBytes({ as: "float", value });
const stringBytes = (value: string) => valueBytes({ as: "string", value });

const bytes = (text: string) => text.match(/../g)!.map((x) => parseInt(x, 16));
const hex = (b: number[]) => b.map((x) => x.toString(16).padStart(2, "0")).join("");
const parse = (text: string) => new TokenParser().push(bytes(text));

describe("writing", () => {
  it("asks for a value and for definitions by hash, as in the document", () => {
    expect(hex(requestValue({ hash: 0xbeefaeab }))).toBe("d7beefaeabdc");
    expect(hex(requestDefinitions({ hash: 0xdf17c242 }))).toBe("d7df17c242dd");
    expect(hex(requestDefinitions(null))).toBe("dadd");
  });

  it("writes whole numbers in the shortest form", () => {
    expect(hex(intBytes(0))).toBe("00");
    expect(hex(intBytes(63))).toBe("3f");
    expect(hex(intBytes(64))).toBe("d30040");
    expect(hex(intBytes(-1))).toBe("d3ffff");
    expect(hex(intBytes(70000))).toBe("d400011170");
  });

  it("writes a level as a float, as the document shows a fader at -144 dB", () => {
    expect(hex([...address({ hash: 0x38ae75c2 }), ...floatBytes(-144)])).toBe("d738ae75c2d5c3100000");
  });

  it("writes strings by length", () => {
    expect(hex(stringBytes(""))).toBe("d0");
    expect(hex(stringBytes("PRE"))).toBe("82505245");
    expect(stringBytes("x".repeat(64))[0]).toBe(0xbf);
    expect(stringBytes("x".repeat(65)).slice(0, 2)).toEqual([0xd1, 64]);
    expect(() => stringBytes("x".repeat(257))).toThrow("too long");
  });
});

describe("TokenParser", () => {
  it("reads the document's notifications: a fader and a mute", () => {
    expect(parse("d738ae75c2d5c3100000d7f50f69f801")).toEqual([
      { kind: "hash", hash: 0x38ae75c2 }, { kind: "value", value: -144 },
      { kind: "hash", hash: 0xf50f69f8 }, { kind: "value", value: 1 },
    ]);
  });

  it("reads an answer to a value request, with its end", () => {
    expect(parse("d7beefaeab01de")).toEqual([
      { kind: "hash", hash: 0xbeefaeab }, { kind: "value", value: 1 }, { kind: "op", op: "end" },
    ]);
  });

  it("reads every kind of value it writes", () => {
    const values = [0, 63, 64, -1, -32768, 70000, -70000, "", "PRE", "x".repeat(64), "x".repeat(65), "x".repeat(256), "Señal"];
    for (const v of values) {
      const written = typeof v === "number" ? intBytes(v) : stringBytes(v);
      expect(new TokenParser().push(written)).toEqual([{ kind: "value", value: v }]);
    }
    expect(new TokenParser().push(floatBytes(-10.5))).toEqual([{ kind: "value", value: -10.5 }]);
  });

  it("reads a definition as its bytes, with a short or a long length", () => {
    expect(parse("df0003aabbccde")).toEqual([{ kind: "definition", body: [0xaa, 0xbb, 0xcc] }, { kind: "op", op: "end" }]);
    expect(parse("df000000000002aabb")).toEqual([{ kind: "definition", body: [0xaa, 0xbb] }]);
  });

  it("passes over tokens the app doesn't use", () => {
    expect(parse("41c1636800d6000000003fd20001d9ffe5").filter((t) => t.kind !== "other")).toEqual([
      { kind: "value", value: 0 }, { kind: "value", value: 0x3f },
    ]);
  });

  it("waits for the rest of a token split between chunks", () => {
    const p = new TokenParser();
    const whole = bytes("d738ae75c2d5c3100000825052458141df0003aabbccd100" + "41");
    const tokens = whole.flatMap((b) => p.push([b]));
    expect(tokens).toEqual(new TokenParser().push(whole));
    expect(tokens).toHaveLength(6);
  });

  it("reads the requests a client sends", () => {
    expect(parse("dadd" + "d700000001dc")).toEqual([
      { kind: "op", op: "root" }, { kind: "op", op: "define" }, { kind: "hash", hash: 1 }, { kind: "op", op: "request" },
    ]);
  });
});
