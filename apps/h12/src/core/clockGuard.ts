// Clock only from the Nome II (docs/h12-spec.md › Clock guard): blocks Timing Clock in the message filter of every
// other input, so a second clock (the OXI's clock out, Ableton's Sync) can't reach the synths. Notes and everything
// else still pass. Pure: the allowed list (only the clock bit, never on MIDI In 1) and the plan.

import { portName } from "./ports";
import { Setting } from "./sysex";
import { CLOCK, NOME_IN, planned, type MaskedSetting, type Plan, type SyncValue } from "./sync";
import { settingKey } from "./targets";

const INPUTS = 30; // USB host 1–16, USB-C cables 1–8, MIDI In 1–6

const label = (input: number) => `Message filter of ${portName(input, "In")}`;

// Every input but the Nome II's: only its clock bit may change.
export const CLOCK_GUARD_SETTINGS: readonly MaskedSetting[] = Array.from({ length: INPUTS }, (_, i) => i)
  .filter((i) => i !== NOME_IN)
  .map((index) => ({ label: label(index), setting: Setting.messageFilter, index, words: 1, mask: CLOCK }));

type Current = ReadonlyMap<string, number[]>;

const wordOf = (current: Current, s: MaskedSetting) => current.get(settingKey(s))?.[0];

// The inputs other than the Nome II's that let clock through now, or undefined if their filters weren't read.
export function clockOpen(current: Current | undefined): number[] | undefined {
  if (!current) return undefined;
  const words = CLOCK_GUARD_SETTINGS.map((s) => wordOf(current, s));
  if (words.some((w) => w === undefined)) return undefined;
  return CLOCK_GUARD_SETTINGS.filter((_, i) => !(words[i]! & CLOCK)).map((s) => s.index);
}

// Sets the clock bit on every input that lets clock through, keeping its other bits.
export function blockClock(current: Current): Plan {
  const open = clockOpen(current);
  if (!open) return { problem: "The inputs' message filters weren't read" };
  const ok = CLOCK_GUARD_SETTINGS.filter((s) => open.includes(s.index)).map((s): SyncValue =>
    ({ label: s.label, setting: s.setting, index: s.index, words: [(wordOf(current, s)! | CLOCK) >>> 0] }));
  return { ok };
}

export const blockClockPlan = (current: Current): SyncValue[] | string => planned(blockClock(current));
