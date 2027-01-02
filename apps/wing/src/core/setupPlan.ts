// The rig file turned into desk values, and the difference between them and the desk (docs/wing-spec.md, "Set up from
// the rig file"): every setting the file asks for, grouped by area, with what the desk has now. Pure: the desk's
// values come in through a lookup. Never phantom power or preamp gain.

import { BOTH_MONITOR_PATHS, config, fader, fx, input, inputSocket, insert, insertPoints, mainSend, MONITOR_PATHS, output, send, SPEAKER_LEVEL, strip, STRIP_COUNT, type InputKind, type Param, type Strip } from "./addresses";
import { sameValue, showValue, type Write } from "./applier";
import { busSide, EXTERNAL_MODEL, fxSendSide, insertName, MONITOR_FIRST, NO_SOURCE, OUTPUT_FROM_BUS, OUTPUT_FROM_FX_SEND, OUTPUT_FROM_MAIN, OUTPUT_FROM_MONITOR, TAP_MODE } from "./enums";
import { formatDb, LEVEL_TOLERANCE_DB } from "./levels";
import { stripLabel, type Lookup } from "./rig";
import type { RigBus, RigExternal, RigFile, RigFx, RigMonitor, RigSource, RigUsbMix } from "./rigFile";
import type { DeskValue } from "./value";

export type Area = "inputs" | "channels" | "buses" | "outputs" | "recording" | "fx";
export const AREAS: Area[] = ["inputs", "channels", "buses", "outputs", "recording", "fx"];

// Written in this order: inputs, bus settings, outputs, recording, effects, then names and colours.
const STEP: Record<Area, number> = { inputs: 1, buses: 2, outputs: 3, recording: 4, fx: 5, channels: 6 };
const NAMES = STEP.channels;
const FX_SETTINGS = STEP.fx + 0.5; // an effect's own settings exist only once its model is loaded

export interface Target extends Write {
  area: Area;
}

export interface Change extends Target {
  from: DeskValue | undefined; // undefined: the desk didn't answer
}

export interface SetupPlan {
  changes: Change[];
  byArea: Record<Area, Change[]>;
  unchanged: number;
  manual: string[];
}

// Everything setup may write, and nothing else: an input socket's width, where a channel takes its input, names and
// colours, a send's tap point and switch (never its level), a bus's master, main assignment and insert, what an XLR, phones or USB out carries, the
// level the desk sends the speakers at, and a
// channel's alternate input (never the switch to it: that is for whoever is listening), and the External effect in a
// slot with the socket it returns from, which takes the gear's name. Never a channel's icon: those are chosen on the desk.
export const SETUP_ALLOWED: RegExp[] = [
  /^\/io\/in\/[A-Z]+\/\d+\/(mode|name)$/,
  /^\/(ch|aux)\/\d+\/in\/conn\/(grp|in|altgrp|altin)$/,
  /^\/(ch|aux|bus)\/\d+\/(name|col)$/,
  /^\/(ch|aux)\/\d+\/clink$/,
  /^\/(ch|aux)\/\d+\/send\/\d+\/(mode|on)$/,
  /^\/bus\/\d+\/fdr$/,
  /^\/bus\/\d+\/main\/1\/on$/,
  /^\/bus\/\d+\/(pre|post)ins\/(on|ins)$/,
  /^\/io\/out\/(LCL|AUX|USB)\/\d+\/(grp|in)$/,
  /^\/cfg\/mon\/2\/lvl$/,
  /^\/cfg\/solo\/mon$/,
  /^\/fx\/\d+\/(mdl|egrp|ein|emode)$/,
];

const at = (area: Area, step = STEP[area]) => (param: Param, value: DeskValue, what: string): Target => ({ area, step, param, value, what });

function socketTargets(s: RigSource): Target[] {
  if (!s.socket) return [];
  const { group, n, stereo } = s.socket;
  const where = `${group} ${n}${stereo ? `-${n + 1}` : ""}`;
  const conn = input(s.strip);
  return [
    at("inputs")(inputSocket(s.socket).mode, stereo ? "ST" : "M", `${where} ${stereo ? "stereo" : "mono"}`),
    at("inputs")(conn.group, group, `${stripLabel(s.strip)} input ← ${where}`),
    at("inputs")(conn.n, n, `${stripLabel(s.strip)} input socket ${n}`),
  ];
}

function looks(area: Area, s: Strip, item: { name: string; colour: number | null }): Target[] {
  const c = config(s);
  const named = at(area, NAMES)(c.name, item.name, item.name ? `${stripLabel(s)} named "${item.name}"` : `${stripLabel(s)} unnamed`);
  return item.colour === null ? [named] : [named, at(area, NAMES)(c.color, item.colour, `${stripLabel(s)} colour`)];
}

function channelTargets(rig: RigFile): Target[] {
  const spare = rig.spareChannels.flatMap((s) => looks("channels", s, { name: "", colour: null }));
  // A channel shows its source's name and colour unless told to show its own (seen on the Rack: named, yet blank).
  const own = rig.sources.map((s) => at("channels", NAMES)(input(s.strip).looksFromSource, 0, `${stripLabel(s.strip)} shows its own name and colour`));
  return [...rig.sources.flatMap((s) => looks("channels", s.strip, s)), ...own, ...spare];
}

// A spare channel listens to nothing: left on the socket of the source that used to be there, it would double the
// channel that source has moved to, and on its old track it would double the recording.
function spareInputTargets(s: Strip): Target[] {
  const conn = input(s);
  return [
    at("inputs")(conn.group, NO_SOURCE, `${stripLabel(s)} input off (spare)`),
    at("recording")(conn.altGroup, NO_SOURCE, `${stripLabel(s)} alternate input off (spare)`),
  ];
}

const INPUT_KINDS: InputKind[] = ["ch", "aux"];
const everyInput = (): Strip[] => INPUT_KINDS.flatMap((kind) => Array.from({ length: STRIP_COUNT[kind] }, (_, i) => strip(kind, i + 1)));

// The tap point is on every input's send to the bus.
function tapTargets(b: RigBus): Target[] {
  if (!b.tap) return [];
  return everyInput().map((from) => at("buses")(send(from, b.bus).mode, TAP_MODE[b.tap!], `${stripLabel(from)} → ${b.name} taken ${b.tap}-fader`));
}

// Every input's send to the bus is switched on, so that its level alone brings it in (a custom encoder sets a send's
// level, and no custom button switches one). Off from the inputs the file names: the device the bus feeds.
function switchTargets(b: RigBus): Target[] {
  const kept = new Set(b.notFrom.map(stripLabel));
  return everyInput().map((from) => {
    const off = kept.has(stripLabel(from));
    return at("buses")(send(from, b.bus).on, off ? 0 : 1, `${stripLabel(from)} → ${b.name} send switched ${off ? "off (it would loop)" : "on"}`);
  });
}

function busTargets(b: RigBus): Target[] {
  const s = strip("bus", b.bus);
  const master: Target[] = b.levelDb === null ? [] : [{
    ...at("buses")(fader(s), b.levelDb, `${b.name} master at ${formatDb(b.levelDb)}`), tolerance: LEVEL_TOLERANCE_DB, unit: "dB",
  }];
  const main = at("buses")(mainSend(s).on, b.main ? 1 : 0, b.main ? `${b.name} to the main mix` : `${b.name} kept out of the main mix`);
  return [...tapTargets(b), ...switchTargets(b), ...master, main, ...looks("buses", s, b)];
}

// One XLR out takes the bus's left side; a pair takes both.
const outputTargets = (b: RigBus): Target[] =>
  b.outputs.flatMap((n, i) => {
    const o = output("LCL", n);
    const side = busSide(b.bus, i === 0 ? 0 : 1);
    return [at("outputs")(o.group, OUTPUT_FROM_BUS, `XLR out ${n} ← ${b.name}`), at("outputs")(o.n, side, `XLR out ${n} from bus side ${side}`)];
  });

// The speakers on the monitor path are silent unless the desk's Phones / Speaker / Both switch has their path on, so
// Setup keeps it on Both (the phones stay on too), and the speakers' level where the file puts it.
function speakerTargets(m: RigMonitor): Target[] {
  const paths = at("outputs")(MONITOR_PATHS, BOTH_MONITOR_PATHS, "monitor switch on Both (on Phones the speakers are silent)");
  if (m.levelDb === null) return [paths];
  return [paths, { ...at("outputs")(SPEAKER_LEVEL, m.levelDb, `speaker level at ${formatDb(m.levelDb)}`), tolerance: LEVEL_TOLERANCE_DB, unit: "dB" }];
}

// The speakers or the phones on a pair of sockets, from the monitor path (so a soloed channel is heard there).
function monitorTargets(m: RigMonitor): Target[] {
  const outs = ([0, 1] as const).flatMap((i) => {
    const o = output(m.group, m.first + i);
    const from = MONITOR_FIRST[m.kind] + i;
    return [at("outputs")(o.group, OUTPUT_FROM_MONITOR, `${m.label} ← the monitor ${m.kind}`), at("outputs")(o.n, from, `${m.label} from monitor side ${from}`)];
  });
  return m.kind === "speakers" ? [...outs, ...speakerTargets(m)] : outs;
}

// The main mix straight to XLR outs, left then right, at the level the main fader gives it.
const mainOutTargets = (outs: number[]): Target[] =>
  outs.flatMap((n, i) => {
    const o = output("LCL", n);
    return [at("outputs")(o.group, OUTPUT_FROM_MAIN, `XLR out ${n} ← the main mix`), at("outputs")(o.n, 1 + i, `XLR out ${n} from main side ${1 + i}`)];
  });

const sides = (stereo: boolean): (0 | 1)[] => (stereo ? [0, 1] : [0]);
const usbOut = (n: number, from: { group: string; n: number }, what: string): Target[] => {
  const o = output("USB", n);
  return [at("recording")(o.group, from.group, `USB out ${n} ← ${what}`), at("recording")(o.n, from.n, `USB out ${n} from ${from.group} ${from.n}`)];
};

// A source's track: its socket straight to the DAW, and the same USB inputs back as the channel's alternate input.
function trackTargets(s: RigSource): Target[] {
  if (!s.track || !s.socket) return [];
  const { socket, track } = s;
  const where = `USB ${track.n}${track.stereo ? `-${track.n + 1}` : ""}`;
  const conn = input(s.strip);
  return [
    ...sides(track.stereo).flatMap((i) => usbOut(track.n + i, { group: socket.group, n: socket.n + i }, `${s.name}'s socket`)),
    at("recording")(inputSocket(track).mode, track.stereo ? "ST" : "M", `${where} ${track.stereo ? "stereo" : "mono"}`),
    at("recording")(conn.altGroup, track.group, `${stripLabel(s.strip)} alternate input ← ${where}`),
    at("recording")(conn.altN, track.n, `${stripLabel(s.strip)} alternate input socket ${track.n}`),
  ];
}

const mixTargets = (m: RigUsbMix): Target[] =>
  sides(true).flatMap((i) =>
    m.bus === null
      ? usbOut(m.first + i, { group: OUTPUT_FROM_MAIN, n: 1 + i }, "the main mix")
      : usbOut(m.first + i, { group: OUTPUT_FROM_BUS, n: busSide(m.bus, i) }, `bus ${m.bus}`));

// The slot goes on the bus where it already is, else at the first insert point: never at both.
function fxTargets(f: RigFx, get: Lookup): Target[] {
  const bus = strip("bus", f.bus);
  const points = insertPoints("bus");
  const point = points.find((x) => get(insert(bus, x).slot.address) === insertName(f.slot)) ?? points[0]!;
  const ins = insert(bus, point);
  return [at("fx")(ins.slot, insertName(f.slot), `FX ${f.slot} inserted on bus ${f.bus}`), at("fx")(ins.on, 1, `bus ${f.bus} insert on`)];
}

// Outboard gear in a slot: the External effect, returning from its socket, with the slot's send on its XLR outs.
// Which strip the slot is inserted on is left to whoever is mixing.
function externalTargets(e: RigExternal): Target[] {
  const slot = fx(e.slot);
  const { group, n, stereo } = e.back;
  const sends = e.send.flatMap((out, i) => {
    const o = output("LCL", out);
    const side = fxSendSide(e.slot, i === 0 ? 0 : 1);
    return [at("outputs")(o.group, OUTPUT_FROM_FX_SEND, `XLR out ${out} ← FX ${e.slot}'s send (${e.name})`), at("outputs")(o.n, side, `XLR out ${out} from FX send side ${side}`)];
  });
  return [
    ...sends,
    at("fx")(slot.model, EXTERNAL_MODEL, `FX ${e.slot} is the External effect (${e.name})`),
    at("fx", FX_SETTINGS)(slot.external.group, group, `${e.name} returns on ${group} ${n}`),
    at("fx", FX_SETTINGS)(slot.external.n, n, `${e.name} return socket ${n}`),
    at("fx", FX_SETTINGS)(slot.external.mode, stereo ? "ST" : "M", `${e.name} return ${stereo ? "stereo" : "mono"}`),
    ...sides(stereo).map((i) => at("fx", NAMES)(inputSocket({ group, n: n + i }).name, e.name, `${group} ${n + i} named "${e.name}"`)),
  ];
}

export function desiredTargets(rig: RigFile, get: Lookup): Target[] {
  const spareBuses = rig.spareBuses.flatMap((n) => looks("buses", strip("bus", n), { name: "", colour: null }));
  return [
    ...rig.sources.flatMap(socketTargets), ...rig.spareChannels.flatMap(spareInputTargets), ...channelTargets(rig), ...rig.buses.flatMap(busTargets), ...spareBuses,
    ...rig.buses.flatMap(outputTargets), ...rig.monitors.flatMap(monitorTargets), ...mainOutTargets(rig.mainOutputs),
    ...rig.sources.flatMap(trackTargets), ...rig.usbMixes.flatMap(mixTargets),
    ...rig.fx.flatMap((f) => fxTargets(f, get)), ...rig.externals.flatMap(externalTargets),
  ];
}

export function planSetup(targets: Target[], get: Lookup, manual: string[] = []): SetupPlan {
  const all = targets.map((t) => ({ ...t, from: get(t.param.address) }));
  const changes = all.filter((c) => !sameValue(c.from, c.value, c.tolerance));
  const byArea = Object.fromEntries(AREAS.map((a) => [a, changes.filter((c) => c.area === a)])) as Record<Area, Change[]>;
  return { changes, byArea, unchanged: targets.length - changes.length, manual };
}

// How a value of a change reads in the plan.
export const showOf = (c: Write, v: DeskValue | undefined): string => {
  if (v === undefined) return "(no answer)";
  return typeof v === "string" && !c.unit ? `"${v}"` : showValue(c, v);
};

const AREA_NAME: Record<Area, string> = { inputs: "inputs", channels: "channels", buses: "buses", outputs: "outputs", recording: "recording", fx: "FX" };
const EXAMPLES = 3;

// The plan in a few lines, for the chat: what differs by area, with a few examples each.
export function driftText(plan: SetupPlan): string {
  if (!plan.changes.length) return `The desk matches the rig file (${plan.unchanged} settings checked).`;
  const areas = AREAS.filter((a) => plan.byArea[a].length).map((a) => {
    const c = plan.byArea[a];
    const shown = c.slice(0, EXAMPLES).map((x) => `${x.what} (now ${showOf(x, x.from)})`).join("; ");
    return `- ${AREA_NAME[a]}: ${c.length} ${c.length === 1 ? "setting" : "settings"}, e.g. ${shown}`;
  });
  const n = plan.changes.length;
  return `${n} ${n === 1 ? "setting differs" : "settings differ"} from the rig file; ${plan.unchanged} match.\n${areas.join("\n")}\nThe Setup panel's Apply sets them; the chat doesn't.`;
}
