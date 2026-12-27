import { describe, expect, it } from "vitest";
import type { PadBlock } from "../core/serialMessages";
import { restoreBanks, restorePads, snapshotBanks, snapshotPads } from "./deskSnapshot";
import {
  editPad, emptyMixMemory, setBankButtons, setBankVolume, setButtons, setField, toggleMute, toggleSolo, viewBank, viewPad,
  type MixMemory,
} from "./mixerState";

const padBlock = (pad: number, level: number): PadBlock => ({
  pad, empty: false, name: `PAD ${pad}`,
  mix: { level, pan: 64, routing: 1, muteGroup: 0, attack: 0, hold: 100, release: 0 }, seconds: 0.5,
});
const BLOCKS = [padBlock(0, 100), padBlock(1, 90)];
const snap = (blocks: PadBlock[], memory: MixMemory) => snapshotPads(blocks.map((b) => viewPad(b, memory)), memory);

describe("pads back as they were", () => {
  it("sends a moved value back", () => {
    const before = snap(BLOCKS, emptyMixMemory);
    const moved = editPad(BLOCKS[0]!, emptyMixMemory, setField("pan", 20));
    const e = restorePads([moved.block, BLOCKS[1]!], moved.memory, before);
    expect(e.changes).toEqual([{ pad: 0, field: "pan", value: 64 }]);
    expect(e.blocks[0]?.mix.pan).toBe(64);
    expect(e.memory).toEqual(emptyMixMemory);
  });

  it("takes a MUTE off again, sending the level the pad had", () => {
    const before = snap(BLOCKS, emptyMixMemory);
    const muted = setButtons(BLOCKS, emptyMixMemory, toggleMute(emptyMixMemory, 1));
    const e = restorePads(muted.blocks, muted.memory, before);
    expect(e.changes).toEqual([{ pad: 1, field: "level", value: 90 }]);
    expect(e.memory).toEqual(emptyMixMemory);
  });

  it("puts a MUTE and SOLO back on, with the levels to go back to", () => {
    const soloed = setButtons(BLOCKS, emptyMixMemory, toggleSolo(emptyMixMemory, 0));
    const before = snap(soloed.blocks, soloed.memory);
    const cleared = setButtons(soloed.blocks, soloed.memory, { mutes: [], solos: [] });
    const e = restorePads(cleared.blocks, cleared.memory, before);
    expect(e.changes).toEqual([{ pad: 1, field: "level", value: 0 }]);
    expect(e.memory).toEqual({ levels: { 1: 90 }, mutes: [], solos: [0] });
  });

  it("leaves a pad loaded since the snapshot alone, and sends nothing when nothing differs", () => {
    const before = snap([BLOCKS[0]!], emptyMixMemory);
    expect(restorePads(BLOCKS, emptyMixMemory, before).changes).toEqual([]);
  });
});

describe("banks back as they were", () => {
  const VOLUMES = [127, 100];
  const view = (volumes: number[], memory: MixMemory) =>
    snapshotBanks(volumes.map((v, bank) => viewBank(v, memory, bank)), memory);

  it("sends a moved volume back", () => {
    const before = view(VOLUMES, emptyMixMemory);
    const moved = setBankVolume(emptyMixMemory, 1, 60);
    expect(restoreBanks([127, 60], before)).toEqual({ memory: moved.memory, sends: [{ bank: 1, volume: 100 }] });
  });

  it("puts a muted bank back at 0 with its volume remembered, and un-mutes one", () => {
    const muted = setBankButtons(VOLUMES, emptyMixMemory, toggleMute(emptyMixMemory, 0));
    const before = view([0, 100], muted.memory);
    expect(restoreBanks(VOLUMES, before)).toEqual({ memory: muted.memory, sends: [{ bank: 0, volume: 0 }] });
    expect(restoreBanks([0, 100], view(VOLUMES, emptyMixMemory))).toEqual({
      memory: emptyMixMemory, sends: [{ bank: 0, volume: 127 }] });
  });
});
