// Extra inputs taking over a source's channels (docs/x32-spec.md, "Decided 13 Dec"): a TR-8S or JV-2080 output with no
// channel of its own goes onto the channels a DAW return normally uses, and back. Switching rewrites the channels' user-in
// slots, names, colours and icons, so the desk (and the rig the app derives from it) shows which is on.

import { config, strip, type Strip } from "./addresses";
import type { DeskValue } from "./cache";
import { sameName } from "./names";
import { change, guarded, Refused, type Plan, type PlanChange, type PlanContext } from "./planner";
import type { Lookup } from "./rig";
import type { RigFile, RigSource, RigTakeover } from "./rigFile";
import { userIn } from "./routing";
import { label } from "./targets";

export interface TakeoverRequest {
  input: string; // the extra input's name ("TR-8S Out 3"), or the channel's own source's ("DAW 9")
  on: boolean; // true puts the extra input on, false puts the source back
}

type Taken = RigSource & { takeover: RigTakeover };

export const takeovers = (rig: RigFile): Taken[] => rig.sources.filter((s): s is Taken => s.takeover !== null);

const strips = (s: RigSource): Strip[] => s.strips;
const range = (s: RigSource) => {
  const ns = strips(s).map((x) => x.n);
  return label(strip("ch", ns[0]!)) + (ns.length > 1 ? `-${ns[ns.length - 1]}` : "");
};

// Whether the desk's input routing for these channels has been read yet (until then nothing can be undone to it).
export const routingKnown = (get: Lookup, s: RigSource): boolean => strips(s).every((x) => get(userIn(x.n).address) !== undefined);

// On when every one of the channels reads the extra input's socket.
export const isTakenOver = (get: Lookup, s: Taken): boolean =>
  strips(s).every((x, i) => Number(get(userIn(x.n).address)) === s.takeover.sockets[i]);

// The rig file as the desk should be now: a source taken over wants its takeover's socket, name, colour and icon, so the
// Setup check doesn't report a takeover as drift.
export function liveRig(rig: RigFile, get: Lookup): RigFile {
  const swap = (s: RigSource): RigSource => {
    if (!s.takeover || !isTakenOver(get, s as Taken)) return s;
    const t = s.takeover;
    return { ...s, name: t.name, colour: t.colour, icon: t.icon, sockets: t.sockets, notes: t.notes };
  };
  return { ...rig, sources: rig.sources.map(swap) };
}

// Every address a takeover writes, for the chat's allowed list.
export const takeoverAddresses = (list: RigSource[]): string[] =>
  list.flatMap((s) => strips(s).flatMap((x) => {
    const c = config(strip("ch", x.n));
    return [userIn(x.n).address, c.name.address, c.color.address, c.icon.address];
  }));

function find(list: Taken[], input: string): Taken {
  const s = list.find((x) => sameName(x.takeover.name, input) || sameName(x.name, input));
  if (s) return s;
  const names = list.map((x) => `${x.takeover.name} (instead of ${x.name})`).join(", ");
  throw new Refused(`No extra input named "${input}". Extra inputs: ${names || "none in the rig file"}`);
}

interface Look {
  name: string;
  colour: number | null;
  icon: number | null;
  sockets: number[];
}

function lookChanges(get: Lookup, s: RigSource, look: Look): PlanChange[] {
  return strips(s).flatMap((x, i) => {
    const c = config(strip("ch", x.n));
    const where = label(strip("ch", x.n));
    const set = (param: typeof c.name, value: DeskValue | null, what: string) =>
      value === null ? [] : change(get, { param, value, what: `${where} ${what}`, step: 2 });
    return [
      ...set(userIn(x.n), look.sockets[i]!, `input ← ${look.name}`),
      ...set(c.name, look.name, `named "${look.name}"`),
      ...set(c.color, look.colour, "colour"),
      ...set(c.icon, look.icon, "icon"),
    ];
  });
}

export function takeoverPlan(ctx: PlanContext, req: TakeoverRequest): Plan {
  const s = find(takeovers({ sources: ctx.takeovers ?? [] } as RigFile), req.input);
  const t = s.takeover;
  const look = req.on ? t : s;
  const summary = req.on ? `Put ${t.name} on ${range(s)} instead of ${s.name}` : `Put ${s.name} back on ${range(s)} instead of ${t.name}`;
  return guarded(ctx, { summary, changes: lookChanges(ctx.get, s, look), confirm: "It moves a channel's input" });
}
