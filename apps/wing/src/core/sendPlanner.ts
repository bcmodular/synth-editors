// Sends (docs/wing-spec.md, "Still to port", step 1): what to write for "send the S-1 to the Reverb", worked out from
// the desk as it is now, by the desk's names. Levels are in dB, and a stereo source is one strip, so there is one
// send to write. Nothing is written here; every plan passes the loop guard.

import { send, strip } from "./addresses";
import { clampDb, formatDb, LEVEL_TOLERANCE_DB, OFF_DB } from "./levels";
import { deviceFed, feeds, sameName } from "./names";
import { change, guarded, Refused, type Plan, type PlanChange, type PlanContext } from "./planner";
import { deriveRig, type Destination, type Lookup, type Rig, type Source } from "./rig";

export type SendMode = "add" | "replace";

// What the user asked for, by the desk's names.
export interface SendRequest {
  source: string;
  destination: string;
  mode?: SendMode; // default "add"
  levelDb?: number; // default 0 dB
}

// Steps: sends down first, then sends up.
const DOWN = 1;
const UP = 2;

const names = (items: { name: string }[]) => items.map((i) => i.name).join(", ");

export function findSource(rig: Rig, req: Pick<SendRequest, "source">): Source {
  const found = rig.sources.find((s) => sameName(s.name, req.source));
  if (!found) throw new Refused(`No source named "${req.source}". Sources: ${names(rig.sources)}`);
  return found;
}

// A destination by its bus's name, or by the device the bus feeds ("King Rat" for the "To King Rat" bus).
export function findDestination(rig: Rig, req: Pick<SendRequest, "destination">): Destination {
  const found = rig.destinations.find((d) => sameName(d.name, req.destination)) ?? rig.destinations.find((d) => feeds(d.name, req.destination));
  if (!found) throw new Refused(`No destination named "${req.destination}". Destinations: ${names(rig.destinations)}`);
  return found;
}

const sendOf = (s: Source, d: Destination) => send(strip(s.kind, s.n), d.n);
const path = (s: Source, d: Destination) => `${s.name} → ${d.name}`;
const level = (db: number) => ({ tolerance: LEVEL_TOLERANCE_DB, unit: "dB", value: db });

function sendUp(get: Lookup, s: Source, d: Destination, db: number): PlanChange[] {
  const m = sendOf(s, d);
  return [
    ...change(get, { param: m.on, value: 1, what: `${path(s, d)} on`, step: UP }),
    ...change(get, { param: m.level, ...level(db), what: `${path(s, d)} at ${formatDb(db)}`, step: UP }),
  ];
}

// Down to -∞, left switched on: a send carries nothing at -∞, and the level is all sendUp has to set.
const sendDown = (get: Lookup, s: Source, d: Destination): PlanChange[] =>
  change(get, { param: sendOf(s, d).level, ...level(OFF_DB), what: `${path(s, d)} at ${formatDb(OFF_DB)}`, step: DOWN });

const sendsTo = (s: Source, d: Destination) => s.sends.some((x) => x.bus === d.n);

function resolve(ctx: PlanContext, req: SendRequest) {
  const rig = deriveRig(ctx.get);
  return { rig, source: findSource(rig, req), dest: findDestination(rig, req) };
}

export function sendTo(ctx: PlanContext, req: SendRequest): Plan {
  const { rig, source, dest } = resolve(ctx, req);
  const db = clampDb(req.levelDb ?? 0);
  const others = req.mode === "replace" ? rig.sources.filter((s) => s !== source && sendsTo(s, dest)) : [];
  const changes = [...others.flatMap((s) => sendDown(ctx.get, s, dest)), ...sendUp(ctx.get, source, dest, db)];
  const to = deviceFed(dest.name);
  const summary = `Send ${source.name} to ${to} at ${formatDb(db)}${others.length ? `; stop sending ${names(others)} to it` : ""}`;
  const confirm = others.length ? `Asks first because it turns ${names(others)}'s send to it down to -∞` : null;
  return guarded(ctx, { summary, changes, confirm });
}

export function removeSend(ctx: PlanContext, req: SendRequest): Plan {
  const { source, dest } = resolve(ctx, req);
  return guarded(ctx, { summary: `Stop sending ${source.name} to ${deviceFed(dest.name)}`, changes: sendDown(ctx.get, source, dest), confirm: "It turns a send down to -∞" });
}
