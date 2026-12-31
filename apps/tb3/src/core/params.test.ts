import { describe, expect, it } from "vitest";
import { EFX_BLOCK, efxTypes } from "./efx";
import type { EfxNum } from "./efx";
import { PARAMS, paramById } from "./params";
import { PATCH_BLOCKS, addrKey } from "./sysex";

const sizeOf = new Map(PATCH_BLOCKS.map((b) => [addrKey(b.addr), b.size]));

describe("param table", () => {
  it("has unique ids", () => {
    expect(new Set(PARAMS.map((p) => p.id)).size).toBe(PARAMS.length);
  });

  it("keeps every param inside its block, with no byte used twice", () => {
    const used = new Set<string>();
    for (const p of PARAMS) {
      const size = sizeOf.get(p.block);
      expect(size, p.id).toBeDefined();
      const width = p.encoding === "u16" ? 2 : 1;
      expect(p.offset + width, p.id).toBeLessThanOrEqual(size!);
      for (let i = 0; i < width; i++) {
        const k = `${p.block}:${p.offset + i}`;
        expect(used.has(k), `${p.id} overlaps at ${k}`).toBe(false);
        used.add(k);
      }
    }
  });

  it("uses the spec's example ids", () => {
    for (const id of ["vcf_cutoff", "vco_saw_level", "vco_saw_sw", "lfo_bpm_sync"]) {
      expect(() => paramById(id)).not.toThrow();
    }
  });
});

describe("EFX table", () => {
  it("keeps offsets inside the EFX block and bytes unique within a type", () => {
    for (const n of [1, 2] as EfxNum[]) {
      const size = sizeOf.get(EFX_BLOCK[n])!;
      for (const t of efxTypes(n)) {
        const offsets: number[] = [];
        if (t.swOffset !== undefined) offsets.push(t.swOffset);
        for (const s of t.slots) if (s) offsets.push(s.offset);
        const slotAndSw = new Set(offsets);
        expect(slotAndSw.size, `${n}:${t.name}`).toBe(offsets.length);
        for (const b of t.buttons) if (b) offsets.push(b.offset);
        for (const o of offsets) expect(o, `${n}:${t.name}`).toBeLessThan(size);
        for (const b of t.buttons) if (b) expect(slotAndSw.has(b.offset), `${t.name} ${b.name}`).toBe(false);
      }
    }
  });

  it("keeps slot offsets apart from every type's switch and button bytes", () => {
    // Morph interpolates all slot offsets in a block, so they must never be switch/button bytes.
    for (const n of [1, 2] as EfxNum[]) {
      const slots = new Set<number>();
      const others = new Set<number>([0]);
      for (const t of efxTypes(n)) {
        for (const s of t.slots) if (s) slots.add(s.offset);
        if (t.swOffset !== undefined) others.add(t.swOffset);
        for (const b of t.buttons) if (b) others.add(b.offset);
      }
      for (const o of others) expect(slots.has(o), `EFX${n} offset ${o}`).toBe(false);
    }
  });
});
