import { describe, expect, it } from "vitest";
import { demoPatch } from "../editor/demoPatch";
import { patchToDt1s, setPatchName } from "./patch";
import { parseDt1 } from "./sysex";
import {
  afterBackup, afterRead, afterWrite, decodeBank, emptyBank, encodeBank, patchDt1sAt, rebase, slotMark, TEMP_PATCH,
  USER_SLOTS, userPatchBase, withSlot,
} from "./userBank";

const named = (name: string) => setPatchName(demoPatch(), name);
const bankOf = (name: (slot: number) => string) => emptyBank().map((_, i) => named(name(i + 1)));

describe("USER patch addresses", () => {
  it("puts slot 1 at 11 00 00 00 and slot 128 at 11 7F 00 00", () => {
    expect(userPatchBase(1)).toEqual([0x11, 0, 0, 0]);
    expect(userPatchBase(128)).toEqual([0x11, 0x7f, 0, 0]);
  });

  it("moves an address from one patch to the same place in another", () => {
    expect(rebase([0x03, 0x00, 0x12, 0x05], TEMP_PATCH, userPatchBase(17))).toEqual([0x11, 0x10, 0x12, 0x05]);
    expect(rebase([0x11, 0x10, 0x17, 0x00], userPatchBase(17), TEMP_PATCH)).toEqual([0x03, 0x00, 0x17, 0x00]);
  });

  it("sends a patch to a slot as the temporary patch's packets at the slot's address", () => {
    const temp = patchToDt1s(named("A")).map((m) => parseDt1(m)!);
    const user = patchDt1sAt(named("A"), userPatchBase(3)).map((m) => parseDt1(m)!);
    expect(user.map((d) => d.data)).toEqual(temp.map((d) => d.data));
    expect(user.every((d) => d.checksumOk)).toBe(true);
    expect(user.map((d) => d.addr)).toEqual(temp.map((d) => [0x11, 2, d.addr[2], d.addr[3]]));
  });
});

describe("bank files", () => {
  it("round-trips 128 patches", () => {
    const bank = bankOf((n) => `PATCH ${n}`);
    expect(decodeBank(encodeBank(bank))).toEqual(bank);
  });

  it("leaves a slot undefined when it's missing or cut short", () => {
    const bank = withSlot(emptyBank(), 5, named("FIVE"));
    const bytes = encodeBank(bank);
    expect(decodeBank(bytes).filter(Boolean)).toHaveLength(1);
    expect(decodeBank(bytes.slice(0, bytes.length - 20)).filter(Boolean)).toHaveLength(0);
  });

  it("drops a packet whose checksum is wrong", () => {
    const bytes = encodeBank(withSlot(emptyBank(), 1, named("ONE")));
    bytes[12] = (bytes[12]! + 1) & 0x7f;
    expect(decodeBank(bytes)[0]).toBeUndefined();
  });
});

describe("slot marks", () => {
  const original = bankOf((n) => `FACTORY ${n}`);
  const start = afterBackup(undefined, original);

  it("has no mark before the backup and 'original' after it", () => {
    expect(slotMark({ original: emptyBank(), record: emptyBank(), written: [] }, 1)).toBeUndefined();
    expect(Array.from({ length: USER_SLOTS }, (_, i) => slotMark(start, i + 1)).every((m) => m === "original")).toBe(true);
  });

  it("marks a slot the editor wrote, and clears the mark when the original goes back", () => {
    const wrote = afterWrite(start, 17, named("MINE"));
    expect(slotMark(wrote, 17)).toBe("written");
    expect(slotMark(wrote, 18)).toBe("original");
    const restored = afterWrite(wrote, 17, original[16]!);
    expect(slotMark(restored, 17)).toBe("original");
    expect(restored.written).toEqual([]);
  });

  it("marks a slot that changed on the JV, even one the editor wrote before", () => {
    const wrote = afterWrite(start, 17, named("MINE"));
    expect(afterRead(wrote, 17, named("MINE"))).toBe(wrote);
    expect(slotMark(afterRead(wrote, 17, named("PANEL")), 17)).toBe("changed");
    expect(slotMark(afterRead(start, 2, named("PANEL")), 2)).toBe("changed");
  });

  it("keeps the original through a later backup", () => {
    const later = afterBackup(afterWrite(start, 17, named("MINE")), withSlot(original, 3, named("PANEL")));
    expect(later.original).toBe(original);
    expect(slotMark(later, 3)).toBe("changed");
    expect(slotMark(later, 17)).toBe("original"); // the JV has the original there again
    expect(later.written).toEqual([]);
  });
});
