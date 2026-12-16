// The rig, worked out from the desk alone (docs/wing-spec.md, "The rig, derived"): sources, destinations, device
// returns, FX slots and their roles, spare channels, and anything odd. No file: rename something on the desk and the
// next derive picks it up.
//
// Unlike the X32's: a strip is mono or stereo in itself, so there are no linked pairs to merge; an effect is always an
// insert, so a send effect is a slot inserted on a bus (there are no FX returns); and a bus can reach the main mix
// directly.

import {
  config, fx, FX_SLOTS, insert, insertPoints, mainSend, output, send, strip, STRIP_COUNT, type InputKind, type Param, type StripKind,
} from "./addresses";
import { colourName, insertSlot, LOCAL_OUTPUTS, NO_MODEL, OUTPUT_GROUPS, outputBus, tapName, type Tap } from "./enums";
import { isOff, OFF_DB } from "./levels";
import { feeds } from "./names";
import type { DeskValue } from "./value";

export type Lookup = (address: string) => DeskValue | undefined;

export interface RigStrip {
  kind: StripKind;
  n: number;
  name: string; // "" when unnamed
  icon: number;
  colour: string;
}

export interface RigSend {
  bus: number;
  level: number; // dB
  tap: Tap;
}

export interface Source extends RigStrip {
  sends: RigSend[]; // switched on and above −∞
}

export interface Destination extends RigStrip {
  outputs: string[]; // "XLR out 1-2"
  fx: number[]; // the FX slots inserted on this bus
  toMain: boolean; // assigned to the main mix, and raised
  deviceReturn: Source | null; // the channel named for the same device, where it comes back
}

// A slot on a bus is a send effect (sources are sent to the bus); on a channel or aux input it's an insert.
export type FxRole = "send" | "insert" | "free";

export interface FxSlot {
  slot: number;
  model: string; // "HALL", or "NONE" when empty
  role: FxRole;
  on: string[]; // the strips it's inserted on (one, unless the desk is mid-change), by name
}

export interface Rig {
  sources: Source[];
  destinations: Destination[];
  fx: FxSlot[];
  spare: number[]; // unnamed input channels
  oddities: string[];
}

const KIND_LABEL: Record<StripKind, string> = { ch: "ch", aux: "aux", bus: "bus", main: "main" };
const INPUTS: InputKind[] = ["ch", "aux"];

export const stripLabel = (s: Pick<RigStrip, "kind" | "n">) => `${KIND_LABEL[s.kind]} ${s.n}`;
const quoted = (s: RigStrip) => `${stripLabel(s)} "${s.name}"`;

function reader(get: Lookup) {
  return {
    num: (p: Param, fallback = 0) => {
      const v = get(p.address);
      return typeof v === "number" ? v : fallback;
    },
    text: (p: Param) => {
      const v = get(p.address);
      return typeof v === "string" ? v.trim() : "";
    },
  };
}

type Reader = ReturnType<typeof reader>;

function oneStrip(r: Reader, kind: StripKind, n: number): RigStrip {
  const c = config(strip(kind, n));
  return { kind, n, name: r.text(c.name), icon: r.num(c.icon), colour: colourName(r.num(c.color)) };
}

const stripsOf = (r: Reader, kind: StripKind): RigStrip[] =>
  Array.from({ length: STRIP_COUNT[kind] }, (_, i) => oneStrip(r, kind, i + 1));

// A send or main assignment that passes signal: switched on, and raised.
const passes = (r: Reader, m: { on: Param; level: Param }) => r.num(m.on) === 1 && !isOff(r.num(m.level, OFF_DB));

function sendsFrom(r: Reader, s: RigStrip): RigSend[] {
  const from = strip(s.kind, s.n);
  const out: RigSend[] = [];
  for (let bus = 1; bus <= STRIP_COUNT.bus; bus++) {
    const m = send(from, bus);
    if (passes(r, m)) out.push({ bus, level: r.num(m.level), tap: tapName(r.text(m.mode)) });
  }
  return out;
}

// [1, 2, 8] → "1-2, 8"
export function ranges(numbers: number[]): string {
  const runs: number[][] = [];
  for (const n of numbers) {
    const last = runs.at(-1);
    if (last && last.at(-1) === n - 1) last.push(n);
    else runs.push([n]);
  }
  return runs.map((run) => (run.length > 1 ? `${run[0]}-${run.at(-1)}` : `${run[0]}`)).join(", ");
}

function outputsTo(r: Reader, bus: number): string[] {
  return LOCAL_OUTPUTS.flatMap(({ group, label }) => {
    const found: number[] = [];
    for (let n = 1; n <= OUTPUT_GROUPS[group]!; n++) {
      const o = output(group, n);
      if (outputBus(r.text(o.group), r.num(o.n)) === bus) found.push(n);
    }
    return found.length ? [`${label} ${ranges(found)}`] : [];
  });
}

// The FX slots inserted on a strip, at either insert point. A slot counts while it's assigned, switched in or not:
// it's taken either way.
function slotsOn(r: Reader, s: RigStrip): number[] {
  const at = strip(s.kind, s.n);
  return insertPoints(s.kind).flatMap((point) => insertSlot(r.text(insert(at, point).slot)) ?? []);
}

function destinationsOf(r: Reader, sources: Source[]): Destination[] {
  return stripsOf(r, "bus").filter((b) => b.name).map((b) => ({
    ...b,
    outputs: outputsTo(r, b.n),
    fx: slotsOn(r, b),
    toMain: passes(r, mainSend(strip("bus", b.n))),
    deviceReturn: sources.find((s) => feeds(b.name, s.name)) ?? null,
  }));
}

function fxSlots(r: Reader, sources: Source[], destinations: Destination[]): FxSlot[] {
  const onBus = (slot: number) => destinations.filter((d) => d.fx.includes(slot)).map((d) => d.name);
  const onSource = (slot: number) => sources.filter((s) => slotsOn(r, s).includes(slot)).map((s) => s.name);
  return Array.from({ length: FX_SLOTS }, (_, i) => {
    const slot = i + 1;
    const [buses, inputs] = [onBus(slot), onSource(slot)];
    const role: FxRole = inputs.length ? "insert" : buses.length ? "send" : "free";
    return { slot, model: r.text(fx(slot).model) || NO_MODEL, role, on: [...inputs, ...buses] };
  });
}

function duplicateNames(strips: RigStrip[], what: string): string[] {
  const seen = new Map<string, RigStrip>();
  const out: string[] = [];
  for (const s of strips) {
    const key = s.name.toLowerCase();
    const first = seen.get(key);
    if (first) out.push(`${what} name "${s.name}" is used by ${stripLabel(first)} and ${stripLabel(s)}`);
    else seen.set(key, s);
  }
  return out;
}

const goesSomewhere = (d: Destination) => d.deviceReturn !== null || d.fx.length > 0 || d.outputs.length > 0 || d.toMain;

function busesWithoutRole(destinations: Destination[]): string[] {
  return destinations
    .filter((d) => !goesSomewhere(d))
    .map((d) => `${quoted(d)} has no channel named for it, no effect, and goes to no output or the main mix`);
}

// A device's return already sent to its own feed: guard 1 broken on the desk.
function returnsIntoOwnFeed(destinations: Destination[]): string[] {
  return destinations.flatMap((d) => {
    const back = d.deviceReturn;
    const loops = back?.sends.some((x) => x.bus === d.n);
    return back && loops ? [`${quoted(back)} is sent to its own feed, ${stripLabel(d)}: a feedback loop`] : [];
  });
}

export function deriveRig(get: Lookup): Rig {
  const r = reader(get);
  const inputs = INPUTS.flatMap((kind) => stripsOf(r, kind));
  const sources: Source[] = inputs.filter((s) => s.name).map((s) => ({ ...s, sends: sendsFrom(r, s) }));
  const destinations = destinationsOf(r, sources);
  const oddities = [
    ...duplicateNames(sources, "Source"),
    ...duplicateNames(destinations, "Bus"),
    ...busesWithoutRole(destinations),
    ...returnsIntoOwnFeed(destinations),
  ];
  const spare = inputs.filter((s) => s.kind === "ch" && !s.name).map((s) => s.n);
  return { sources, destinations, fx: fxSlots(r, sources, destinations), spare, oddities };
}

// A name for a bus number, for showing sends ("Reverb", or "bus 2" when unnamed).
export function busName(rig: Rig, bus: number): string {
  return rig.destinations.find((d) => d.n === bus)?.name ?? `bus ${bus}`;
}
