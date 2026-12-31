import { describe, expect, it, vi } from "vitest";
import { emptyPatch, PATCH_BLOCKS, patchComplete, patchName } from "../core/patch";
import { addrToInt, dt1Packets, type Address } from "../core/sysex";
import { readPatch } from "./readPatch";
import type { SysexListener } from "./useJvLink";

// A fake JV: answers each RQ1 with that block's bytes, split into ≤ 128-byte DT1s, asynchronously.
function fakeJv(blocks: number[][], answer = true) {
  const listeners = new Set<SysexListener>();
  const notes: string[] = [];
  return {
    notes,
    device: 0x10,
    note: (t: string) => void notes.push(t),
    subscribe: (fn: SysexListener) => {
      listeners.add(fn);
      return () => void listeners.delete(fn);
    },
    send: (bytes: number[]) => {
      if (!answer || bytes[4] !== 0x11) return;
      const at = addrToInt(bytes.slice(5, 9));
      const i = PATCH_BLOCKS.findIndex((b) => addrToInt(b.addr) === at);
      for (const p of dt1Packets(bytes.slice(5, 9) as unknown as Address, blocks[i]!)) {
        setTimeout(() => listeners.forEach((fn) => fn(p, 0)), 1);
      }
    },
  };
}

describe("readPatch", () => {
  it("reads all five blocks, tones in two packets each", async () => {
    const blocks = PATCH_BLOCKS.map((b) => new Array<number>(b.size).fill(5));
    [..."Test Patch  "].forEach((c, i) => (blocks[0]![i] = c.charCodeAt(0)));
    const jv = fakeJv(blocks);
    const patch = emptyPatch();
    expect(await readPatch(jv, patch, () => {})).toBe(true);
    expect(patchComplete(patch)).toBe(true);
    expect(patchName(patch.blocks)).toBe("Test Patch");
    expect(jv.notes.filter((n) => n.includes("2 packet(s)"))).toHaveLength(4);
  });

  it("stops at the first block that doesn't arrive", async () => {
    vi.useFakeTimers();
    const jv = fakeJv([], false);
    const read = readPatch(jv, emptyPatch(), () => {});
    await vi.advanceTimersByTimeAsync(5000);
    vi.useRealTimers();
    expect(await read).toBe(false);
    expect(jv.notes).toEqual([expect.stringMatching(/^Common: 0\/74 bytes in 0 packet/)]);
  });
});

describe("readPatch at another address", () => {
  it("reads a USER slot, asking at its address and ignoring the temporary patch's DT1s", async () => {
    const blocks = PATCH_BLOCKS.map((b) => new Array<number>(b.size).fill(7));
    const asked: number[][] = [];
    const listeners = new Set<SysexListener>();
    const base = addrToInt([0x11, 0x10, 0, 0]) - addrToInt([0x03, 0, 0, 0]);
    const jv = {
      device: 0x10,
      note: () => {},
      subscribe: (fn: SysexListener) => {
        listeners.add(fn);
        return () => void listeners.delete(fn);
      },
      send: (bytes: number[]) => {
        const addr = bytes.slice(5, 9) as unknown as Address;
        asked.push([...addr]);
        const i = PATCH_BLOCKS.findIndex((b) => addrToInt(b.addr) + base === addrToInt(addr));
        const stray = dt1Packets(PATCH_BLOCKS[i]!.addr, [1]); // an edit on the JV's panel meanwhile
        for (const p of [...stray, ...dt1Packets(addr, blocks[i]!)]) setTimeout(() => listeners.forEach((fn) => fn(p, 0)), 1);
      },
    };
    const patch = emptyPatch();
    expect(await readPatch(jv, patch, () => {}, [0x11, 0x10, 0, 0])).toBe(true);
    expect(asked.map((a) => a.slice(0, 2))).toEqual(new Array(5).fill([0x11, 0x10]));
    expect(patch.blocks.every((b) => b.every((v) => v === 7))).toBe(true);
  });
});
