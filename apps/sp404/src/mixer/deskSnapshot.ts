// The desk as undo keeps it: every loaded pad's values (the level it goes back to while silent) with the MUTE and
// SOLO buttons, and the same for the banks. Restoring one works out what the device needs, as an edit does. Pure.

import type { PadMix } from "../core/mixer";
import type { PadBlock } from "../core/serialMessages";
import {
  editPad, isSilent, setButtons, setFields, type BankEdit, type BankView, type Buttons, type ButtonsEdit, type DeskPad,
  type MixMemory,
} from "./mixerState";

export interface PadsSnapshot extends Buttons {
  mixes: Readonly<Record<number, PadMix>>; // by pad number
}

export interface BanksSnapshot extends Buttons {
  volumes: readonly number[]; // as the desk shows them
}

export interface DeskSnapshot {
  pads: PadsSnapshot;
  banks: BanksSnapshot;
}

export const snapshotPads = (pads: readonly DeskPad[], buttons: Buttons): PadsSnapshot => ({
  mixes: Object.fromEntries(pads.map((p) => [p.pad, { ...p.mix }])), mutes: buttons.mutes, solos: buttons.solos,
});

export const snapshotBanks = (banks: readonly BankView[], buttons: Buttons): BanksSnapshot => ({
  volumes: banks.map((b) => b.volume), mutes: buttons.mutes, solos: buttons.solos,
});

// The pads back as they were: the values first (each pad an edit, as a fader move is), then the buttons. A pad loaded
// since the snapshot keeps its values.
export function restorePads(blocks: readonly PadBlock[], memory: MixMemory, snap: PadsSnapshot): ButtonsEdit {
  let mem = memory;
  const values: ButtonsEdit = { blocks: [], memory, changes: [] };
  for (const block of blocks) {
    const mix = snap.mixes[block.pad];
    const e = mix ? editPad(block, mem, setFields(mix)) : { block, memory: mem, changes: [] };
    mem = e.memory;
    values.blocks.push(e.block);
    values.changes.push(...e.changes);
  }
  const buttons = setButtons(values.blocks, mem, { mutes: snap.mutes, solos: snap.solos });
  return { blocks: buttons.blocks, memory: buttons.memory, changes: [...values.changes, ...buttons.changes] };
}

// The banks back as they were, given the volumes the device has: a silent bank at 0 with its volume remembered.
export function restoreBanks(deviceVolumes: readonly number[], snap: BanksSnapshot): BankEdit {
  const levels: Record<number, number> = {};
  const sends: BankEdit["sends"] = [];
  deviceVolumes.forEach((onDevice, bank) => {
    const shown = snap.volumes[bank] ?? onDevice;
    const silent = isSilent(bank, snap);
    if (silent) levels[bank] = shown;
    const volume = silent ? 0 : shown;
    if (volume !== onDevice) sends.push({ bank, volume });
  });
  return { memory: { mutes: snap.mutes, solos: snap.solos, levels }, sends };
}
