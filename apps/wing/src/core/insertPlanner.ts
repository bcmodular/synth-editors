// Inserts (docs/wing-spec.md, "Still to port", step 5): an effect on one channel or aux input. The app picks a free
// FX slot, loads the effect, sets how wet it is and puts the slot on the source's insert point; taking it off leaves
// the slot free with its effect still loaded. Nothing is written here.

import { fx, insert, insertPoints, strip, type InsertPoint } from "./addresses";
import { fitsSlot, modelName, type Effect, type EffectKind } from "./effects";
import { insertName, NO_INSERT, PREMIUM_FX_SLOTS } from "./enums";
import { effectNamed, settingWrite } from "./fxPlanner";
import { change, guarded, Refused, type Plan, type PlanChange, type PlanContext } from "./planner";
import { deriveRig, type FxSlot, type Rig, type Source } from "./rig";
import { findSource } from "./sendPlanner";

export interface InsertRequest {
  source: string;
  effect: string;
  params?: Record<string, number | string>; // over the defaults for an insert
}

// Steps: the slot's model, then its settings (which only exist once the model is loaded), then the insert.
const MODEL = 1;
const SETTINGS = 2;
const INSERT = 3;

// How wet an insert starts: a reverb or delay in line with a source is mostly dry; anything else is all effect.
const INSERT_MIX: Partial<Record<EffectKind, number>> = { reverb: 30, delay: 30 };
const insertDefaults = (e: Effect): Record<string, number | string> => ({ fxmix: INSERT_MIX[e.kind] ?? 100 });

// A free slot that can hold the effect: the highest, and a standard slot (9-16) before a premium one, so the slots
// reverbs and delays need are the last taken.
function freeSlotFor(rig: Rig, e: Effect): FxSlot {
  const free = rig.fx.filter((f) => f.role === "free" && fitsSlot(e, f.slot));
  const best = [...free].sort((a, b) => b.slot - a.slot)[0];
  if (!best) throw new Refused(`No free FX slot can hold ${e.name}: ${e.tier === "premium" ? `FX 1-${PREMIUM_FX_SLOTS} are` : "every slot is"} in use`);
  return best;
}

const slotAt = (ctx: PlanContext, s: Source, point: InsertPoint) => ctx.get(insert(strip(s.kind, s.n), point).slot.address);
const isEmpty = (v: unknown): boolean => v === undefined || v === NO_INSERT || v === "";

// The insert point to use: after the strip's processing if it's empty, else before it.
function freePoint(ctx: PlanContext, s: Source): InsertPoint {
  const point = [...insertPoints(s.kind)].reverse().find((x) => isEmpty(slotAt(ctx, s, x)));
  if (!point) throw new Refused(`${s.name} has an insert at ${insertPoints(s.kind).length > 1 ? "both insert points" : "its insert point"} already; take one off first`);
  return point;
}

const POINT_NAME: Record<InsertPoint, string> = { pre: "before", post: "after" };

function insertAt(ctx: PlanContext, s: Source, point: InsertPoint, slot: number): PlanChange[] {
  const at = insert(strip(s.kind, s.n), point);
  return [
    ...change(ctx.get, { param: at.slot, value: insertName(slot), what: `${s.name} insert (${POINT_NAME[point]} its processing) ← FX ${slot}`, step: INSERT }),
    ...change(ctx.get, { param: at.on, value: 1, what: `${s.name} insert on`, step: INSERT }),
  ];
}

export function insertEffect(ctx: PlanContext, req: InsertRequest): Plan {
  const rig = deriveRig(ctx.get);
  const source = findSource(rig, req);
  const e = effectNamed(req.effect);
  const point = freePoint(ctx, source);
  const slot = freeSlotFor(rig, e);
  const settings = Object.entries({ ...insertDefaults(e), ...req.params });
  const changes = [
    ...change(ctx.get, { param: fx(slot.slot).model, value: e.code, what: `FX ${slot.slot} → ${modelName(e.code)}`, step: MODEL }),
    ...settings.map(([name, value]) => ({ ...settingWrite({ slot: slot.slot, effect: e, name, value, step: SETTINGS }).write, from: undefined })),
    ...insertAt(ctx, source, point, slot.slot),
  ];
  const summary = `Put ${modelName(e.code)} on ${source.name} as an insert, in FX ${slot.slot}`;
  return guarded(ctx, { summary, changes, confirm: "It changes an insert and loads an effect, and can't be undone from here", permanent: true });
}

// The insert points of a source that hold a slot, with the slot.
function insertsOn(ctx: PlanContext, s: Source): { point: InsertPoint; slot: string }[] {
  return insertPoints(s.kind).flatMap((point) => {
    const v = slotAt(ctx, s, point);
    return isEmpty(v) ? [] : [{ point, slot: String(v) }];
  });
}

// Take a source's inserts off. The slot keeps its effect, and is free again.
export function removeInsert(ctx: PlanContext, req: { source: string }): Plan {
  const source = findSource(deriveRig(ctx.get), req);
  const found = insertsOn(ctx, source);
  if (!found.length) throw new Refused(`${source.name} has no insert`);
  const changes = found.flatMap(({ point }) => {
    const at = insert(strip(source.kind, source.n), point);
    return [
      ...change(ctx.get, { param: at.on, value: 0, what: `${source.name} insert off`, step: MODEL }),
      ...change(ctx.get, { param: at.slot, value: NO_INSERT, what: `${source.name} insert empty`, step: SETTINGS }),
    ];
  });
  return guarded(ctx, { summary: `Take ${found.map((f) => f.slot.replace("FX", "FX ")).join(" and ")} off ${source.name}`, changes, confirm: "It changes an insert" });
}
