// The token stream on the native protocol's audio-engine channel ("WING Remote Protocols" V3.0.5, table 2; byte
// details checked against the open-source clients libwing and behringer_wing_binary_data_interface_library).
// Everything is big-endian. A setting is addressed by a 32-bit hash:
//
//   d7 <hash> dc          ask for its value        → d7 <hash> <value> de
//   d7 <hash> dd          ask for its definitions  → df <length> <definition> … de   (da dd for the root)
//   d7 <hash> <value>     set it; the desk also sends this, unasked, when a value changes
//
// Imports only what the fake desk can load under plain Node.

import { Cursor, Incomplete, utf8, Writer } from "./cursor.ts";

export type Op = "root" | "up" | "request" | "define" | "end" | "toggle";

export type Token =
  | { kind: "hash"; hash: number }
  | { kind: "value"; value: number | string }
  | { kind: "definition"; body: number[] }
  | { kind: "op"; op: Op }
  | { kind: "other" }; // navigation by index or name, steps, raw positions: nothing the app uses

// --- Writing ---

// Anything with a place in the desk's tree; null is the root.
export interface Addressed {
  hash: number;
}

const HASH = 0xd7;
export const END = 0xde;

export const address = (node: Addressed | null): number[] => (node ? new Writer().u8(HASH).u32(node.hash).bytes : [0xda]);
export const requestValue = (node: Addressed): number[] => [...address(node), 0xdc];
export const requestDefinitions = (node: Addressed | null): number[] => [...address(node), 0xdd];

// A value and the form to send it in.
export type Wire = { as: "int"; value: number } | { as: "float"; value: number } | { as: "string"; value: string };

export const MAX_STRING = 256; // bytes

// Whole numbers in the shortest form: the token itself up to 63, then 16 bits, then 32.
function intBytes({ value: n }: { value: number }): number[] {
  if (n >= 0 && n <= 0x3f) return [n];
  const fits16 = n >= -32768 && n <= 32767;
  return fits16 ? new Writer().u8(0xd3).u16(n).bytes : new Writer().u8(0xd4).u32(n).bytes;
}

// Strings by length: none, up to 64 (the length is in the token), up to 256 (a length byte).
function stringBytes({ value }: { value: string }): number[] {
  const encoded = utf8(value);
  if (encoded.length > MAX_STRING) throw new Error(`"${value.slice(0, 20)}…" is too long for the desk`);
  if (encoded.length === 0) return [0xd0];
  const head = encoded.length <= 64 ? [0x7f + encoded.length] : [0xd1, encoded.length - 1];
  return [...head, ...encoded];
}

export function valueBytes(wire: Wire): number[] {
  if (wire.as === "int") return intBytes(wire);
  return wire.as === "float" ? new Writer().u8(0xd5).f32(wire.value).bytes : stringBytes(wire);
}

// --- Reading ---

// Reads what follows a token byte. Running out of bytes throws Incomplete: the rest hasn't arrived yet.
type Reader = (c: Cursor, token: number) => Token;

const OTHER: Token = { kind: "other" };
const op = (name: Op): Reader => () => ({ kind: "op", op: name });
const skip = (length: number): Reader => (c) => {
  c.take(length);
  return OTHER;
};

// A definition: a 16-bit length (or 0 and then a 32-bit one), then that many bytes.
const definition: Reader = (c) => ({ kind: "definition", body: c.take(c.u16() || c.u32()) });

const SINGLE: Record<number, Reader> = {
  0xd0: () => ({ kind: "value", value: "" }),
  0xd1: (c) => ({ kind: "value", value: c.text(c.u8() + 1) }),
  0xd2: skip(2), // node index
  0xd3: (c) => ({ kind: "value", value: c.i16() }),
  0xd4: (c) => ({ kind: "value", value: c.i32() }),
  0xd5: (c) => ({ kind: "value", value: c.f32() }),
  0xd6: skip(4), // a position from 0 to 1, not the value
  [HASH]: (c) => ({ kind: "hash", hash: c.u32() }),
  0xd8: op("toggle"),
  0xd9: skip(1), // step up or down
  0xda: op("root"),
  0xdb: op("up"),
  0xdc: op("request"),
  0xdd: op("define"),
  [END]: op("end"),
  0xdf: definition,
};

// Tokens that are a range of bytes, by the top of each range.
const RANGES: [number, Reader][] = [
  [0x3f, (_c, token) => ({ kind: "value", value: token })], // a small whole number
  [0x7f, skip(0)], // node index
  [0xbf, (c, token) => ({ kind: "value", value: c.text(token - 0x7f) })],
  [0xcf, (c, token) => skip(token - 0xbf)(c, token)], // node name
];

function read(c: Cursor): Token {
  const token = c.u8();
  const reader = SINGLE[token] ?? RANGES.find(([top]) => token <= top)?.[1] ?? skip(0);
  return reader(c, token);
}

// Bytes of the audio-engine channel → tokens. Keeps what is left of a token split between chunks.
export class TokenParser {
  private pending: number[] = [];

  push(chunk: ArrayLike<number>): Token[] {
    const c = new Cursor(this.pending.concat(Array.from(chunk)));
    const tokens: Token[] = [];
    let whole = 0; // where the last complete token ended
    try {
      while (c.left > 0) {
        tokens.push(read(c));
        whole = c.at;
      }
    } catch (e) {
      if (!(e instanceof Incomplete)) throw e;
    }
    c.at = whole;
    this.pending = c.rest();
    return tokens;
  }
}
