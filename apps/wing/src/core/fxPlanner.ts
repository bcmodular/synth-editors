// Effects (docs/wing-spec.md, "Still to port", step 5): load an effect into an FX slot, and set a parameter of the
// effect a slot holds. Worked out from the desk as it is now; nothing is written here. A load is confirmed first and
// can't be undone (the slot's settings are replaced); a slot serving a bus named for a kind of effect keeps that kind.

import { fx, FX_SLOTS, p } from "./addresses";
import { checkValue, findEffect, findSetting, fitsSlot, modelName, oscType, tolerance, type Effect, type EffectKind, type EffectParam } from "./effects";
import { NO_MODEL, PREMIUM_FX_SLOTS } from "./enums";
import { change, Refused, type Plan, type PlanContext } from "./planner";
import { deriveRig, type FxSlot, type Rig } from "./rig";

export interface LoadRequest {
  target: string; // "FX 3", "3", a bus with one effect on it ("Reverb"), or a source with an insert
  effect: string; // "ST-DL", "Stereo Delay"
}

export interface ParamRequest {
  target: string;
  param: string; // "dcy", "decay", "fxmix"
  value: number | string;
}

const sameName = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();

function numbered(target: string): number | null {
  const m = /^(?:fx\s*)?(\d{1,2})$/i.exec(target.trim());
  const n = m ? Number(m[1]) : 0;
  return n >= 1 && n <= FX_SLOTS ? n : null;
}

// A slot by the one strip it is on: a bus or a source, by name.
const onStrip = (rig: Rig, name: string): FxSlot[] => rig.fx.filter((f) => f.on.some((x) => sameName(x, name)));

// The slot a request names: by number, or by the bus or source whose only effect it is.
export function findSlot(rig: Rig, target: string): FxSlot {
  const n = numbered(target);
  const found = n ? rig.fx.filter((f) => f.slot === n) : onStrip(rig, target);
  if (found.length === 1) return found[0]!;
  if (found.length > 1) throw new Refused(`"${target}" has FX ${found.map((f) => f.slot).join(" and ")} on it; name the slot`);
  throw new Refused(`No effect at "${target}". Name an FX slot (FX 1-${FX_SLOTS}), or a bus or source with an effect on it`);
}

// A bus named for a kind of effect: its slot stays that kind (the X32 app's guard 3).
const NAMED_KINDS: [RegExp, EffectKind][] = [[/verb/i, "reverb"], [/delay|echo/i, "delay"]];
const kindNamed = (name: string): EffectKind | null => NAMED_KINDS.find(([r]) => r.test(name))?.[1] ?? null;

function checkKind(slot: FxSlot, e: Effect): void {
  if (slot.role !== "send") return;
  const bus = slot.on.find((name) => kindNamed(name));
  const kind = bus ? kindNamed(bus) : null;
  if (kind && e.kind !== kind) throw new Refused(`FX ${slot.slot} is the effect on the ${bus} bus, so it stays a ${kind}; ${e.name} isn't one`);
}

export function effectNamed(name: string): Effect {
  const e = findEffect(name);
  if (!e || e.code === NO_MODEL) throw new Refused(`The Wing has no effect called "${name}"`);
  return e;
}

const replaces = (slot: FxSlot): string =>
  slot.model === NO_MODEL ? "It loads an effect into an empty slot" : `It replaces ${modelName(slot.model)} and its settings, and can't be undone from here`;

export function loadEffect(ctx: PlanContext, req: LoadRequest): Plan {
  const slot = findSlot(deriveRig(ctx.get), req.target);
  const e = effectNamed(req.effect);
  if (!fitsSlot(e, slot.slot)) throw new Refused(`${e.name} only loads in FX 1-${PREMIUM_FX_SLOTS}; FX ${slot.slot} takes the standard effects and channel strips`);
  checkKind(slot, e);
  const changes = change(ctx.get, { param: fx(slot.slot).model, value: e.code, what: `FX ${slot.slot} → ${modelName(e.code)}` });
  return { summary: `Load ${modelName(e.code)} into FX ${slot.slot}`, changes, confirm: replaces(slot), permanent: true };
}

// Where a parameter of a slot's effect lives.
export const fxParam = (slot: number, x: EffectParam) => p(`/fx/${slot}/${x.name}`, oscType(x));

function loadedEffect(slot: FxSlot): Effect {
  const e = findEffect(slot.model);
  if (slot.model === NO_MODEL) throw new Refused(`FX ${slot.slot} is empty; load an effect first`);
  if (!e) throw new Refused(`The app doesn't know the parameters of ${slot.model}, the effect in FX ${slot.slot}`);
  return e;
}

function settingNamed(e: Effect, name: string): EffectParam {
  const x = findSetting(e, name);
  if (!x) throw new Refused(`${e.name} has no "${name}". It has: ${e.params.map((y) => y.name).join(", ")}, and the slot's fxmix`);
  return x;
}

// One setting of a slot's effect, by name.
export interface Setting {
  slot: number;
  effect: Effect;
  name: string;
  value: number | string;
  step?: number;
}

// A setting as a write, checked against its range.
export function settingWrite(s: Setting) {
  const x = settingNamed(s.effect, s.name);
  const checked = checkValue(x, s.value);
  if (!checked.ok) throw new Refused(checked.why);
  const shown = x.unit ? `${checked.value} ${x.unit}` : String(checked.value);
  const write = { param: fxParam(s.slot, x), value: checked.value, what: `FX ${s.slot} ${x.name} ${shown}`, tolerance: tolerance(x, checked.value), unit: x.unit, step: s.step };
  return { x, shown, write };
}

export function setEffectParam(ctx: PlanContext, req: ParamRequest): Plan {
  const slot = findSlot(deriveRig(ctx.get), req.target);
  const effect = loadedEffect(slot);
  const { x, shown, write } = settingWrite({ slot: slot.slot, effect, name: req.param, value: req.value });
  return { summary: `Set FX ${slot.slot} (${effect.name}) ${x.label ?? x.name} to ${shown}`, changes: change(ctx.get, write), confirm: null };
}
