// A send effect's default in the rig file: its type and a few parameters, in the units people use
// ({"effect": "Rich Plate", "params": {"Pre Delay": 50, "Decay": 1.8}}). Setup sets the type, then the parameters.

import { BadValue, EFFECTS, findParam, toDesk, typeCode, typeName, typeValue, type ParamDef } from "./effects";
import { families, kindNamed } from "./presets";
import { RigFileError } from "./rigFile";

export interface RigParam {
  def: ParamDef;
  value: number; // as the desk stores it, 0-1 or a choice's index
  shown: string; // as the rig file gives it: "1.8 s"
}

export interface RigEffect {
  value: number; // the type, as the slot numbers it
  name: string; // "Rich Plate (RPLT)"
  params: RigParam[];
}

type Json = Record<string, unknown>;

function parseParam(where: string, def: (typeof EFFECTS)[string], [name, v]: [string, unknown]): RigParam {
  const d = findParam(def, name);
  if (!d) throw new RigFileError(where, `${name} isn't a parameter of this effect; it has ${def.params.map((x) => x.name).join(", ")}`);
  try {
    return { def: d, value: toDesk({ def: d, value: v as number | string }), shown: `${v}${d.unit ? ` ${d.unit}` : ""}` };
  } catch (e) {
    throw e instanceof BadValue ? new RigFileError(where, e.message) : e;
  }
}

function typeOrFail(effect: unknown, slot: number, where: string): number {
  const value = typeValue({ slot }, String(effect));
  if (value === null) throw new RigFileError(where, `FX ${slot} can't hold "${String(effect)}"`);
  return value;
}

function paramsOf(params: [string, unknown][], t: { slot: number; value: number }, where: string): RigParam[] {
  if (!params.length) return [];
  const def = EFFECTS[typeCode(t)];
  if (!def) throw new RigFileError(where, `the app doesn't know ${typeName(t)}'s parameters`);
  return params.map((p) => parseParam(where, def, p));
}

export function parseEffect(j: Json, slot: number, where: string): RigEffect | null {
  const params = Object.entries((j.params ?? {}) as Json);
  if (j.effect === undefined) {
    if (params.length) throw new RigFileError(where, "params need an effect");
    return null;
  }
  const value = typeOrFail(j.effect, slot, where);
  return { value, name: typeName({ slot, value }), params: paramsOf(params, { slot, value }, where) };
}

// A slot fed by a bus named for a kind ("Reverb 2", "Delay") gets that kind of effect, as the chat keeps it.
export function checkEffectKind(e: RigEffect, slot: number, feedName: string | undefined, where: string): void {
  const kind = feedName ? kindNamed({ name: feedName }) : null;
  if (kind && !families({ code: typeCode({ slot, value: e.value }) }).includes(kind)) {
    throw new RigFileError(where, `FX ${slot} is fed by the ${feedName} bus, so it needs a ${kind}; ${e.name} isn't one`);
  }
}
