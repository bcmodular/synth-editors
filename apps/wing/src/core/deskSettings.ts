// Desk settings that can be changed one at a time, by name (`npm run wing:set`): the monitor section's, which Setup
// leaves alone. Each has its own choices or range, the write goes through the applier with only that setting's address
// allowed, and it is read back. What the rig file holds (routing, names, the speakers' level, the monitor switch) isn't
// here: that changes in the rig file and goes to the desk through Setup. Never a preamp's gain or phantom power.

import { p, type Param } from "./addresses";
import { applyChanges, sameValue, type DeskIO, type Write } from "./applier";
import type { DeskValue } from "./value";

interface Choice {
  choices: string[];
}

interface Range {
  min: number;
  max: number;
  unit: string;
}

export interface DeskSetting {
  name: string; // what it is asked for by: "speakers-pfl-dim"
  what: string; // for people
  param: Param;
  takes: Choice | Range;
}

const LEVEL_TOLERANCE = 0.05;
const DIM: Range = { min: 0, max: 40, unit: "dB" };
const TAP: Choice = { choices: ["PFL", "AFL"] };

const monitor = ({ n, who }: { n: 1 | 2; who: string }): DeskSetting[] => [
  { name: `${who}-pfl-dim`, what: `how far a pre-fader solo is turned down on the ${who}`, param: p(`/cfg/mon/${n}/pfldim`, "f"), takes: DIM },
  { name: `${who}-dim`, what: `how far the DIM button turns the ${who} down`, param: p(`/cfg/mon/${n}/dim`, "f"), takes: DIM },
];

const tap = ({ of, leaf }: { of: string; leaf: string }): DeskSetting => ({
  name: `${of}-solo-tap`, what: `where a ${of}'s solo listens: before the fader (PFL) or after it and the pan (AFL)`, param: p(`/cfg/solo/${leaf}`, "s"), takes: TAP,
});

export const DESK_SETTINGS: DeskSetting[] = [
  ...monitor({ n: 1, who: "phones" }), ...monitor({ n: 2, who: "speakers" }),
  tap({ of: "channel", leaf: "chtap" }), tap({ of: "bus", leaf: "bustap" }), tap({ of: "main", leaf: "maintap" }),
];

// What is asked for, as typed: a setting's name and the value it should take.
export interface Asked {
  name: string;
  value: string;
}

const isChoice = (t: Choice | Range): t is Choice => "choices" in t;

// "PFL or AFL", "0 to 40 dB".
export const takes = (s: DeskSetting): string => (isChoice(s.takes) ? s.takes.choices.join(" or ") : `${s.takes.min} to ${s.takes.max} ${s.takes.unit}`);

export function findSetting(name: string): DeskSetting {
  const found = DESK_SETTINGS.find((s) => s.name === name.trim().toLowerCase());
  if (!found) throw new Error(`No setting "${name}". There are: ${DESK_SETTINGS.map((s) => s.name).join(", ")}`);
  return found;
}

const refuse = (s: DeskSetting, asked: Asked): never => {
  throw new Error(`${s.name} takes ${takes(s)}, not "${asked.value}"`);
};

const choiceFor = (t: Choice, asked: Asked): string | undefined => t.choices.find((c) => c.toLowerCase() === asked.value.trim().toLowerCase());

function numberFor(t: Range, asked: Asked): number | undefined {
  const n = asked.value.trim() === "" ? NaN : Number(asked.value);
  return Number.isFinite(n) && Math.min(Math.max(n, t.min), t.max) === n ? n : undefined;
}

// The value to write, as the desk spells it, or a refusal.
export const valueFor = (s: DeskSetting, asked: Asked): DeskValue => (isChoice(s.takes) ? choiceFor(s.takes, asked) : numberFor(s.takes, asked)) ?? refuse(s, asked);

const writeFor = (s: DeskSetting, value: DeskValue): Write => ({ param: s.param, value, what: s.name, ...(isChoice(s.takes) ? {} : { tolerance: LEVEL_TOLERANCE }) });

// "12 dB" (an amount, not a level: no sign), "AFL", or "?" for a value that wasn't read.
export function showSetting(s: DeskSetting, value: DeskValue | undefined): string {
  if (typeof value !== "number" || isChoice(s.takes)) return value === undefined ? "?" : String(value);
  return `${Math.round(value * 10) / 10} ${s.takes.unit}`;
}

export interface SettingChange {
  setting: DeskSetting;
  from: DeskValue;
  to: DeskValue;
  outcome: "unchanged" | "changed" | "mismatch";
  got: DeskValue | undefined; // what the desk read back, when it isn't what was written
}

const exactly = (address: string): RegExp => new RegExp(`^${address.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`);

// Changes one setting and reads it back. Nothing is written when the desk already has the value.
export async function changeSetting(desk: DeskIO, asked: Asked): Promise<SettingChange> {
  const setting = findSetting(asked.name);
  const to = valueFor(setting, asked);
  const write = writeFor(setting, to);
  const from = await desk.read(setting.param);
  if (sameValue(from, to, write.tolerance)) return { setting, from, to, outcome: "unchanged", got: undefined };
  const { mismatches } = await applyChanges(desk, [write], [exactly(setting.param.address)]);
  return { setting, from, to, outcome: mismatches.length ? "mismatch" : "changed", got: mismatches[0]?.got };
}

const SAID: Record<SettingChange["outcome"], (c: SettingChange, show: (v: DeskValue | undefined) => string) => string> = {
  unchanged: (c, show) => `${c.setting.name} is already ${show(c.to)}; nothing written`,
  changed: (c, show) => `${c.setting.name}: ${show(c.from)} → ${show(c.to)}, read back`,
  mismatch: (c, show) => `${c.setting.name}: wrote ${show(c.to)} but the desk reads ${show(c.got)}`,
};

export const describeChange = (c: SettingChange): string => SAID[c.outcome](c, (v) => showSetting(c.setting, v));

// Every setting with what the desk has now: "speakers-pfl-dim  12 dB  (0 to 40 dB)  how far …".
export async function listSettings(desk: DeskIO): Promise<string[]> {
  const values = await Promise.all(DESK_SETTINGS.map((s) => desk.read(s.param).catch(() => undefined)));
  return DESK_SETTINGS.map((s, i) => `${s.name.padEnd(18)} ${showSetting(s, values[i]).padEnd(7)} (${takes(s)})  ${s.what}`);
}
