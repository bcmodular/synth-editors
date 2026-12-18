// Trace a signal by the desk's settings (docs/wing-spec.md, "Signal check"): follow a source to a destination (a bus,
// or the main mix) and list everything that would stop it, without needing audio. It writes nothing; the chat can
// then offer the fix where it has a tool for it.

import { dca, fader, input, mainSend, mute, muteGroup, send, strip, tags, type Strip } from "./addresses";
import { NO_SOURCE, TAP_MODE } from "./enums";
import { isOff, OFF_DB } from "./levels";
import type { PlanContext } from "./planner";
import { onAlternate } from "./playbackPlanner";
import { deriveRig, stripLabel, type Destination, type Lookup, type Source } from "./rig";
import { findDestination, findSource } from "./sendPlanner";
import { dcasOf, muteGroupsOf } from "./tags";

export interface PathRequest {
  source: string;
  destination: string; // a bus, or "main"
}

export interface PathReport {
  route: string; // "S-1 (ch 11) → Reverb (bus 2) → FX 1, the main mix"
  blocks: string[]; // everything that stops the signal, in path order
}

const MAIN_NAMES = /^(the )?(main|main mix|mains|lr|main lr|master)$/i;
const MAIN = strip("main", 1);

const isOn = (get: Lookup, address: string) => Number(get(address) ?? 0) === 1;
const isDown = (get: Lookup, address: string) => isOff(Number(get(address) ?? OFF_DB));

// A channel with no input source hears nothing. On its alternate input it hears that instead (a recording played
// back from the DAW, in the studio's rig), not its socket.
function inputBlocks(get: Lookup, s: Source): string[] {
  const i = input(s);
  if (!onAlternate(get, s)) return get(i.group.address) === NO_SOURCE ? [`${stripLabel(s)} has no input: no socket is patched to it`] : [];
  const alt = get(i.altGroup.address);
  const via = get(i.followsGlobal.address) === 1 ? " (it follows the desk's global input switch, which is on Alt)" : "";
  if (alt === NO_SOURCE) return [`${stripLabel(s)} is switched to its alternate input, which has none`];
  return [`${stripLabel(s)} is switched to its alternate input (${String(alt)} ${String(get(i.altN.address))}), so it hears that and not its socket${via}`];
}

function muteBlocks(get: Lookup, s: Strip): string[] {
  const muted = isOn(get, mute(s).address) ? [`${stripLabel(s)} is muted`] : [];
  const groups = muteGroupsOf(String(get(tags(s).address) ?? ""));
  const engaged = groups.filter((n) => isOn(get, muteGroup(n).address)).map((n) => `${stripLabel(s)} is in mute group ${n}, which is on`);
  return [...muted, ...engaged];
}

// What only matters after the fader: the fader itself and the DCAs the strip is in.
function faderBlocks(get: Lookup, s: Strip): string[] {
  const down = isDown(get, fader(s).address) ? [`${stripLabel(s)}'s fader is at -∞`] : [];
  const dcas = dcasOf(String(get(tags(s).address) ?? "")).flatMap((n) => {
    if (isOn(get, dca(n).mute.address)) return [`${stripLabel(s)} is in DCA ${n}, which is muted`];
    return isDown(get, dca(n).fader.address) ? [`${stripLabel(s)} is in DCA ${n}, whose fader is at -∞`] : [];
  });
  return [...down, ...dcas];
}

function sendBlocks(get: Lookup, s: Source, d: Destination): string[] {
  const m = send(s, d.n);
  if (!isOn(get, m.on.address)) return [`${s.name}'s send to ${d.name} is off`];
  return isDown(get, m.level.address) ? [`${s.name}'s send to ${d.name} is at -∞`] : [];
}

function busBlocks(get: Lookup, d: Destination): string[] {
  if (isOn(get, mute(d).address)) return [`${d.name} (${stripLabel(d)}) is muted`];
  return isDown(get, fader(d).address) ? [`${d.name}'s master is at -∞`] : [];
}

// Where the bus goes: an output, or through its effect to the main mix.
function whereBlocks(d: Destination): string[] {
  if (d.outputs.length || d.toMain) return [];
  return d.fx.length
    ? [`${d.name} has an effect but isn't on the main mix, so the effect isn't heard`]
    : [`${d.name} goes to no output and isn't on the main mix`];
}

const goesTo = (d: Destination): string => [...d.outputs, ...d.fx.map((slot) => `FX ${slot}`), ...(d.toMain ? ["the main mix"] : [])].join(", ");

function toBus(get: Lookup, s: Source, d: Destination): PathReport {
  const postFader = get(send(s, d.n).mode.address) !== TAP_MODE.pre;
  const blocks = [
    ...inputBlocks(get, s), ...muteBlocks(get, s), ...(postFader ? faderBlocks(get, s) : []), ...sendBlocks(get, s, d), ...busBlocks(get, d),
    ...whereBlocks(d),
  ];
  const where = goesTo(d);
  return { route: `${s.name} (${stripLabel(s)}) → ${d.name} (${stripLabel(d)})${where ? ` → ${where}` : ""}`, blocks };
}

function mainBlocks(get: Lookup): string[] {
  if (isOn(get, mute(MAIN).address)) return ["the main mix is muted"];
  return isDown(get, fader(MAIN).address) ? ["the main fader is at -∞"] : [];
}

function toMain(get: Lookup, s: Source): PathReport {
  const assign = mainSend(s);
  const assigned = isOn(get, assign.on.address) ? [] : [`${stripLabel(s)} isn't assigned to the main mix`];
  const level = isDown(get, assign.level.address) ? [`${stripLabel(s)}'s level to the main mix is at -∞`] : [];
  const blocks = [...inputBlocks(get, s), ...muteBlocks(get, s), ...faderBlocks(get, s), ...assigned, ...level, ...mainBlocks(get)];
  return { route: `${s.name} (${stripLabel(s)}) → the main mix`, blocks };
}

export function checkPath(ctx: PlanContext, req: PathRequest): PathReport {
  const rig = deriveRig(ctx.get);
  const source = findSource(rig, req);
  return MAIN_NAMES.test(req.destination.trim()) ? toMain(ctx.get, source) : toBus(ctx.get, source, findDestination(rig, req));
}

export function pathText(r: PathReport): string {
  const found = r.blocks.length
    ? ` What stops it:\n${r.blocks.map((b) => `- ${b}`).join("\n")}`
    : " Nothing in the desk's settings stops it. If it's still silent, check the cable, the source's own volume, its preamp gain on the desk, and the device it goes to.";
  return `Checked ${r.route}.${found}`;
}

// The check as a tool result: the report, or why it couldn't be made (an unknown name).
export function checkOutcome(ctx: PlanContext, req: PathRequest): { text: string; kind: string } {
  try {
    return { text: pathText(checkPath(ctx, req)), kind: "state" };
  } catch (e) {
    return { text: (e as Error).message, kind: "refused" };
  }
}
