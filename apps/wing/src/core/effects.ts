// The effects a Wing's FX rack can load, and each one's parameters (effectsCatalog.json: its notes say where the
// data comes from). Parameters are named and in their own units, at /fx/N/<name> while their model is loaded.

import catalog from "./effectsCatalog.json" with { type: "json" };
import { NO_MODEL, PREMIUM_FX_SLOTS } from "./enums.ts";

export type EffectKind = "reverb" | "delay" | "modulation" | "pitch" | "eq" | "dynamics" | "enhancer" | "bass" | "amp" | "strip" | "utility";
// Premium effects need the memory only FX slots 1-8 have; the others load in any slot.
export type Tier = "premium" | "standard" | "channel";
export type ParamType = "linear" | "log" | "int" | "choice" | "level";

export interface EffectParam {
  name: string; // the last part of its address: "dcy" in /fx/3/dcy
  label?: string; // "decay"
  type: ParamType;
  min?: number;
  max?: number;
  steps?: number;
  unit?: string;
  choices?: string[];
}

export interface Effect {
  code: string; // "HALL": the value of /fx/N/mdl
  name: string; // "Hall Reverb"
  kind: EffectKind;
  tier: Tier;
  description: string;
  tags: string[];
  params: EffectParam[];
}

// In the order of the desk's own list, which is how a desk that answers with a number counts them.
export const EFFECTS = catalog.effects as Effect[];
export const MODEL_CODES: string[] = EFFECTS.map((e) => e.code);

const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

// An effect by its code or its name ("ST-DL", "stereo delay").
export const findEffect = (name: string): Effect | null => EFFECTS.find((e) => same(e.code, name) || same(e.name, name)) ?? null;

// "Stereo Delay (ST-DL)"; an empty slot is "empty", and a code the catalogue doesn't have is shown as it is.
export function modelName(code: string): string {
  if (same(code, NO_MODEL)) return "empty";
  const e = findEffect(code);
  return e ? `${e.name} (${e.code})` : code;
}

export const fitsSlot = (e: Effect, slot: number): boolean => e.tier !== "premium" || slot <= PREMIUM_FX_SLOTS;

const haystack = (e: Effect): string => [e.code, e.name, e.kind, e.description, ...e.tags].join(" ").toLowerCase();

// Effects matching every word of a description ("warm tape delay"), in the desk's order. Empty slots never match.
export function searchEffects(words: string): Effect[] {
  const want = words.toLowerCase().split(/\s+/).filter(Boolean);
  return EFFECTS.filter((e) => e.code !== NO_MODEL && want.every((w) => haystack(e).includes(w)));
}

// A parameter by its name or its label ("dcy", "decay").
export const findParam = (e: Effect, name: string): EffectParam | null =>
  e.params.find((x) => same(x.name, name)) ?? e.params.find((x) => same(x.label ?? "", name)) ?? null;

const withUnit = (x: EffectParam, n: number | undefined): string => (x.unit ? `${n} ${x.unit}` : String(n));

// A whole number that only goes from 0 to 1.
const isSwitch = (x: EffectParam): boolean => x.type === "int" && x.max === 1 && x.min === 0;

// "dcy (decay): 0.2 to 5 s", "mode: ST, X or M".
export function describeParam(x: EffectParam): string {
  const head = x.label ? `${x.name} (${x.label})` : x.name;
  if (x.type === "choice") return `${head}: ${listOf(x.choices ?? [])}`;
  if (isSwitch(x)) return `${head}: off or on`;
  return `${head}: ${x.min} to ${withUnit(x, x.max)}`;
}

const listOf = (items: string[]): string => (items.length < 2 ? items.join("") : `${items.slice(0, -1).join(", ")} or ${items[items.length - 1]}`);

export type Checked = { ok: true; value: number | string } | { ok: false; why: string };

function checkChoice(x: EffectParam, value: number | string): Checked {
  const found = (x.choices ?? []).find((c) => same(c, String(value)));
  return found === undefined ? { ok: false, why: `${x.name} is one of: ${listOf(x.choices ?? [])}` } : { ok: true, value: found };
}

// A number as typed, or null: nothing typed, not a number, or a fraction where the desk takes whole numbers.
function numberFor(x: EffectParam, value: number | string): number | null {
  if (String(value).trim() === "") return null;
  const n = Number(value);
  if (Number.isNaN(n)) return null;
  return x.type === "int" && !Number.isInteger(n) ? null : n;
}

const inRange = (x: EffectParam, n: number): boolean => n >= (x.min ?? -Infinity) && n <= (x.max ?? Infinity);

function checkNumber(x: EffectParam, value: number | string): Checked {
  const n = numberFor(x, value);
  if (n === null) return { ok: false, why: `${x.name} takes a ${x.type === "int" ? "whole " : ""}number` };
  return inRange(x, n) ? { ok: true, value: n } : { ok: false, why: `${x.name} goes from ${x.min} to ${withUnit(x, x.max)}` };
}

// A value as the desk takes it for this parameter (a choice in the desk's own spelling), or why it can't be set.
export const checkValue = (x: EffectParam, value: number | string): Checked => (x.type === "choice" ? checkChoice(x, value) : checkNumber(x, value));

// A slot's own dry/wet mix, which every model has beside its own parameters (/fx/N/fxmix).
export const SLOT_MIX: EffectParam = { name: "fxmix", label: "slot mix", type: "linear", min: 0, max: 100, steps: 101, unit: "%" };

// The loaded model's parameters and the slot's mix, by name or label.
export const findSetting = (e: Effect, name: string): EffectParam | null => findParam(e, name) ?? findParam({ ...e, params: [SLOT_MIX] }, name);

// The OSC type a parameter is written with.
const OSC_TYPE: Record<ParamType, "i" | "f" | "s"> = { linear: "f", log: "f", level: "f", int: "i", choice: "s" };
export const oscType = (x: EffectParam): "i" | "f" | "s" => OSC_TYPE[x.type];

const LEVEL_TOLERANCE_DB = 0.5;
const HALF = 0.51; // a little over half a step: the desk rounds to the nearest
const stepsOf = (x: EffectParam): number => Math.max((x.steps ?? 0) - 1, 0);

// How far from a written value the desk's own steps can put it, per kind of parameter.
const TOLERANCE: Record<ParamType, (x: EffectParam, value: number) => number | undefined> = {
  int: () => undefined,
  choice: () => undefined,
  level: () => LEVEL_TOLERANCE_DB,
  linear: (x) => (stepsOf(x) ? (HALF * ((x.max ?? 0) - (x.min ?? 0))) / stepsOf(x) : undefined),
  log: (x, value) => (stepsOf(x) ? HALF * Math.abs(value) * (((x.max ?? 1) / (x.min ?? 1)) ** (1 / stepsOf(x)) - 1) : undefined),
};

// How close a written value must read back to count as set.
export const tolerance = (x: EffectParam, value: number | string): number | undefined => TOLERANCE[x.type](x, Number(value));
