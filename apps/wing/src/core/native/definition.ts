// What the desk says a setting is: its name, its hash and its parent's, its type, and what values it takes
// ("WING Remote Protocols" V3.0.5, "Node Definition Response" and table 3). Encoding is for the fake desk.
// Imports only what the fake desk can load under plain Node.

import { Cursor, Incomplete, utf8, Writer } from "./cursor.ts";

export type NodeType = "node" | "linear" | "log" | "fader" | "int" | "enum" | "floatEnum" | "string";
const TYPES: NodeType[] = ["node", "linear", "log", "fader", "int", "enum", "floatEnum", "string"];
const READ_ONLY = 1 << 9;

export interface Definition {
  parent: number; // hash; 0 for the root's children
  hash: number;
  index: number;
  name: string; // one step of the path: "ch", "1", "fdr"
  longName: string;
  type: NodeType;
  readOnly: boolean;
  min?: number;
  max?: number;
  steps?: number;
  items?: string[]; // an enum's choices, in the desk's order
  values?: number[]; // a float enum's values
  maxLength?: number;
}

// A name: its length in one byte, then the text.
const name = (c: Cursor): string => c.text(c.u8());

type Details = Partial<Definition>;
const readRange = (c: Cursor): Details => ({ min: c.f32(), max: c.f32(), steps: c.u32() });
const list = <T>(c: Cursor, item: () => T): T[] => Array.from({ length: c.u16() }, item);

const DETAILS: Record<NodeType, (c: Cursor) => Details> = {
  node: () => ({}),
  linear: readRange,
  log: readRange,
  fader: () => ({}),
  int: (c) => ({ min: c.i32(), max: c.i32() }),
  // Each choice has a name and a longer one; the name is what the desk reads and writes.
  enum: (c) => ({ items: list(c, () => [name(c), name(c)][0]!) }),
  floatEnum: (c) => ({ values: list(c, () => [c.f32(), name(c)][0] as number) }),
  string: (c) => ({ maxLength: c.u16() }),
};

function parse(c: Cursor): Definition {
  const head = { parent: c.u32(), hash: c.u32(), index: c.u16(), name: name(c), longName: name(c) };
  const flags = c.u16();
  const type = TYPES[(flags >> 4) & 15] ?? "node";
  return { ...head, type, readOnly: (flags & READ_ONLY) !== 0, ...DETAILS[type](c) };
}

export function parseDefinition(body: ArrayLike<number>): Definition {
  try {
    return parse(new Cursor(body));
  } catch (e) {
    throw e instanceof Incomplete ? new Error("The definition is cut short") : e;
  }
}

// --- Encoding (the fake desk) ---

// A name as the desk writes it.
const named = (w: Writer, text: string): Writer => {
  const encoded = utf8(text);
  return w.u8(encoded.length).raw(encoded);
};
const range = (w: Writer, d: Definition) => w.f32(d.min ?? 0).f32(d.max ?? 0).u32(d.steps ?? 0);
const nothing = (w: Writer) => w;

const ENCODE: Record<NodeType, (w: Writer, d: Definition) => Writer> = {
  node: nothing,
  linear: range,
  log: range,
  fader: nothing,
  int: (w, d) => w.u32(d.min ?? 0).u32(d.max ?? 0),
  enum: (w, d) => (d.items ?? []).reduce((out, item) => named(named(out, item), ""), w.u16(d.items?.length ?? 0)),
  floatEnum: (w, d) => (d.values ?? []).reduce((out, v) => named(out.f32(v), ""), w.u16(d.values?.length ?? 0)),
  string: (w, d) => w.u16(d.maxLength ?? 0),
};

// The definition as the desk sends it: 0xdf, its length, then the body.
export function encodeDefinition(d: Definition): number[] {
  const flags = (TYPES.indexOf(d.type) << 4) | (d.readOnly ? READ_ONLY : 0);
  const head = named(named(new Writer().u32(d.parent).u32(d.hash).u16(d.index), d.name), d.longName).u16(flags);
  const body = ENCODE[d.type](head, d).bytes;
  return new Writer().u8(0xdf).u16(body.length).raw(body).bytes;
}
