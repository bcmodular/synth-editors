import { describe, expect, it } from "vitest";
import { encodeDefinition, parseDefinition, type Definition } from "./definition";
import { TokenParser } from "./tokens";

const bytes = (text: string) => text.match(/../g)!.map((x) => parseInt(x, 16));

// Taken from the protocol document's dumps of the root and of /$ctl/daw.
const CH = "0000000070b101390000026368074348414e4e454c0000";
const DAW_ON = "df17c242beefaeab000003246f6e06444157204f4e02400000000000000001";
const DAW_CONN = "df17c2424e5c7f34000004636f6e6e0a434f4e4e454354494f4e005000020344494e000355534200";

describe("parseDefinition", () => {
  it("reads a node at the root", () => {
    expect(parseDefinition(bytes(CH))).toEqual({
      parent: 0, hash: 0x70b10139, index: 0, name: "ch", longName: "CHANNEL", type: "node", readOnly: false,
    });
  });

  it("reads a read-only whole number with its range", () => {
    expect(parseDefinition(bytes(DAW_ON))).toMatchObject({
      parent: 0xdf17c242, hash: 0xbeefaeab, name: "$on", longName: "DAW ON", type: "int", readOnly: true, min: 0, max: 1,
    });
  });

  it("reads a list of choices", () => {
    expect(parseDefinition(bytes(DAW_CONN))).toMatchObject({ name: "conn", type: "enum", readOnly: false, items: ["DIN", "USB"] });
  });

  it("says when a definition is cut short", () => {
    expect(() => parseDefinition(bytes(DAW_ON).slice(0, 20))).toThrow("cut short");
  });
});

describe("encodeDefinition", () => {
  const base = { parent: 0x70b10139, hash: 0xdf00dfd1, index: 3, longName: "", readOnly: false };
  const cases: Definition[] = [
    { ...base, name: "1", type: "node" },
    { ...base, name: "fdr", type: "fader" },
    { ...base, name: "fxmix", type: "linear", min: 0, max: 100, steps: 101 },
    { ...base, name: "f", type: "log", min: 20, max: 20000, steps: 601 },
    { ...base, name: "in", type: "int", min: -1, max: 64, readOnly: true },
    { ...base, name: "mode", type: "enum", items: ["PRE", "POST", "GRP"] },
    { ...base, name: "ratio", type: "floatEnum", values: [1.5, 2, 4] },
    { ...base, name: "name", type: "string", maxLength: 16 },
  ];

  it("writes what parseDefinition reads, in the framing the token parser expects", () => {
    for (const d of cases) {
      const [token] = new TokenParser().push(encodeDefinition(d));
      expect(token?.kind).toBe("definition");
      expect(parseDefinition((token as { body: number[] }).body)).toEqual(d);
    }
  });

  it("matches the document's bytes for /ch", () => {
    const d = parseDefinition(bytes(CH));
    expect(encodeDefinition(d)).toEqual([0xdf, 0, 0x17, ...bytes(CH)]);
  });
});
