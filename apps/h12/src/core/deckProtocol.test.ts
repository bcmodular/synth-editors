import { describe, expect, it } from "vitest";
import { commandsFor, deckInfo, keyEvent, keyId, keyIndex } from "./deckProtocol";

const v1 = commandsFor({ packet: 512 });
const v3 = commandsFor({ packet: 1024 });

const text = (r: Uint8Array, n: number) => String.fromCharCode(...r.subarray(0, n)).replace(/\0/g, ".");

describe("key ids", () => {
  it("runs down each column from the right", () => {
    // Row by row from the top left, as the drivers' tables have it.
    expect(Array.from({ length: 15 }, (_, i) => keyId(i))).toEqual([13, 10, 7, 4, 1, 14, 11, 8, 5, 2, 15, 12, 9, 6, 3]);
  });

  it("puts the strip's tiles, top to bottom, on ids 16–18", () => {
    expect([15, 16, 17].map(keyId)).toEqual([16, 17, 18]);
  });

  it("maps every id back, and nothing else", () => {
    for (let i = 0; i < 15; i++) expect(keyIndex(keyId(i))).toBe(i);
    expect(keyIndex(0)).toBeUndefined();
    expect(keyIndex(16)).toBeUndefined(); // the side strip
  });
});

describe("commands", () => {
  it("pads every command to the packet size, after CRT", () => {
    expect(v1.wake()).toHaveLength(512);
    expect(text(v1.wake(), 8)).toBe("CRT..DIS");
    expect(text(v3.flush(), 8)).toBe("CRT..STP");
    expect(v3.flush()).toHaveLength(1024);
    expect(text(v1.ping(), 12)).toBe("CRT..CONNECT");
  });

  it("puts the arguments where the deck reads them", () => {
    expect([...v1.brightness(70).subarray(5, 11)]).toEqual([0x4c, 0x49, 0x47, 0, 0, 70]);
    expect(v1.brightness(140)[10]).toBe(100);
    expect([...v1.clearAll().subarray(8, 12)]).toEqual([0, 0, 0, 0xff]);
    expect(text(v1.detach(), 12)).toBe("CRT..CLE..DC");
  });
});

describe("imageReports", () => {
  it("sends BAT with the length and key id, then the JPEG in packet-size chunks", () => {
    const jpeg = Uint8Array.from({ length: 1100 }, (_, i) => i & 0xff);
    const [head, ...chunks] = v1.image(0, jpeg);
    expect(text(head!, 8)).toBe("CRT..BAT");
    expect([...head!.subarray(8, 13)]).toEqual([0, 0, 0x04, 0x4c, 13]); // 1100 bytes, key id 13 (top left)
    expect(chunks.map((c) => c.length)).toEqual([512, 512, 512]);
    expect(chunks[2]![75]).toBe(1099 & 0xff);
    expect(chunks[2]![76]).toBe(0); // padding
  });
});

describe("keyEvent", () => {
  const ack = (id: number, state: number) => {
    const r = new Uint8Array(512);
    r.set([0x41, 0x43, 0x4b]);
    r[9] = id;
    r[10] = state;
    return r;
  };

  it("reads a press and a release", () => {
    expect(keyEvent(ack(13, 1))).toEqual({ index: 0, pressed: true });
    expect(keyEvent(ack(3, 0))).toEqual({ index: 14, pressed: false });
  });

  it("ignores reports that aren't key events", () => {
    expect(keyEvent(ack(0, 1))).toBeUndefined();
    expect(keyEvent(ack(17, 1))).toBeUndefined();
    expect(keyEvent(new Uint8Array(512))).toBeUndefined();
  });
});

it("knows both AKP153E revisions", () => {
  expect(deckInfo({ vendorId: 0x0300, productId: 0x1010 })).toMatchObject({ packet: 512, keyPx: 85, releases: false });
  expect(deckInfo({ vendorId: 0x0300, productId: 0x3010 })).toMatchObject({ packet: 1024, keyPx: 95, releases: true });
  expect(deckInfo({ vendorId: 0x0300, productId: 0x9999 })).toBeUndefined();
});
