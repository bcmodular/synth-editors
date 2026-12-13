// The rig as text for the model (docs/x32-spec.md, "Agent loop"): sources and their sends, destinations and where they
// go, the shared bus and its targets, and the FX slots. It goes in the first message of a conversation, and get_state
// refreshes it, so the cached system prompt never changes when the desk does.

import { effectAt, fromDesk, fxParam, typeName } from "./effects";
import { iconName } from "./enums";
import { formatDb } from "./faderLaw";
import { sameName } from "./names";
import { busName, deriveRig, stripLabel, type Destination, type FxSlot, type Lookup, type Rig, type Source } from "./rig";
import { liveTarget, type SharedBus } from "./shared";
import type { RigSource } from "./rigFile";
import { showSlots } from "./show";
import { isTakenOver, takeovers } from "./takeover";

export interface SummaryRequest {
  get: Lookup;
  shared: SharedBus[];
  names?: string[]; // only these sources and destinations; all when empty
  takeovers?: RigSource[]; // the rig file's sources an extra input can take over
}

// Which extra input can take which channels, and which is on now.
function takeoverText(req: SummaryRequest): string {
  const lines = takeovers({ sources: req.takeovers ?? [] } as Parameters<typeof takeovers>[0]).map((s) => {
    const on = isTakenOver(req.get, s);
    return `- ${s.takeover.name} can take ${s.strips.map((x) => `ch ${x.n}`).join("-")} from ${s.name}: ${on ? `${s.takeover.name} is on` : `${s.name} is on`}`;
  });
  return lines.length ? `Extra inputs:\n${lines.join("\n")}` : "";
}

// One entry per destination: a send to a stereo bus is one send.
const sendText = (rig: Rig, s: Source) =>
  [...new Set(s.sends.map((x) => `${busName(rig, x.bus)} ${formatDb(x.level)} (${x.tap}-fader)`))].join(", ") || "none";

const sourceLine = (rig: Rig, s: Source) =>
  `- ${s.name}: ${stripLabel(s)}${s.numbers.length > 1 ? " (stereo)" : ""}, icon ${iconName(s.icon)}; sends to: ${sendText(rig, s)}`;

function goesTo(d: Destination): string {
  return [...d.outputs, ...(d.fxSlot ? [`FX ${d.fxSlot}`] : [])].join(", ") || "nowhere";
}

function destinationLine(d: Destination, req: SummaryRequest): string {
  const back = d.deviceReturn ? `; the device returns on ${stripLabel(d.deviceReturn)}` : "";
  const sb = req.shared.find((s) => s.buses[0] === d.numbers[0]);
  const shared = sb
    ? `; this is the shared ${sb.name} bus, named after the device it feeds: it goes to the ${liveTarget(req.get, sb) ?? "(no target)"} now, and can go to ${sb.targets.map((t) => t.name).join(", ")} (send to a target's name to switch it)`
    : "";
  return `- ${d.name}: ${stripLabel(d)} → ${goesTo(d)}${back}${shared}`;
}

const fedBy = (rig: Rig, f: FxSlot) => [...new Set(f.sourceBuses.map((b) => busName(rig, b)))].join("/");
const ROLE: Record<FxSlot["role"], (rig: Rig, f: FxSlot) => string> = {
  send: (rig, f) => `send effect fed by ${fedBy(rig, f)} (protected: its type stays)`,
  insert: (_rig, f) => `insert on ${f.insertedOn.join(", ")}`,
  free: (rig, f) => (f.sourceBuses.length ? `free (fed by ${fedBy(rig, f)}, but nothing is sent there)` : "free"),
};

// The parameters of a type the app knows, in people's units.
function paramText(get: Lookup, f: FxSlot): string {
  const def = effectAt({ slot: f.slot, value: f.type });
  if (!def) return "";
  const values = def.params.map((d) => `${d.name} ${fromDesk(d, Number(get(fxParam(f, d).address) ?? 0))}`);
  return `; ${values.join(", ")}`;
}

const fxLine = (rig: Rig, f: FxSlot, get: Lookup) => `- FX ${f.slot}: ${typeName({ slot: f.slot, value: f.type })}, ${ROLE[f.role](rig, f)}${paramText(get, f)}`;

// The scenes and snippets on the desk, by number and name.
function showText(req: SummaryRequest): string {
  const list = (kind: "scene" | "snippet") =>
    showSlots(req.get, kind).filter((s) => s.used && s.name).map((s) => `${s.index} "${s.name}"`).join(", ") || "none";
  return `Scenes: ${list("scene")}\nSnippets: ${list("snippet")}`;
}

const wanted = (req: SummaryRequest, d: { name: string }, extra: string[] = []): boolean =>
  !req.names?.length || req.names.some((n) => [d.name, ...extra].some((x) => sameName(x, n)));

// What only the whole-desk summary has: the FX slots, scenes and snippets, and the extra inputs.
function wholeDesk(rig: Rig, req: SummaryRequest): string[] {
  const fx = `FX slots:\n${rig.fx.map((f) => fxLine(rig, f, req.get)).join("\n")}`;
  return [fx, showText(req), takeoverText(req)].filter(Boolean);
}

export function rigSummary(req: SummaryRequest): string {
  const rig = deriveRig(req.get);
  const sharedOf = (d: Destination) => req.shared.find((s) => s.buses[0] === d.numbers[0]);
  const targetsOf = (d: Destination) => [sharedOf(d)?.name ?? "", ...(sharedOf(d)?.targets.map((t) => t.name) ?? [])];
  const sources = rig.sources.filter((s) => wanted(req, s)).map((s) => sourceLine(rig, s));
  const destinations = rig.destinations.filter((d) => wanted(req, d, targetsOf(d))).map((d) => destinationLine(d, req));
  const parts = [`Sources:\n${sources.join("\n") || "- (none matched)"}`, `Destinations:\n${destinations.join("\n") || "- (none matched)"}`];
  if (!req.names?.length) parts.push(...wholeDesk(rig, req));
  if (rig.oddities.length) parts.push(`Oddities:\n${rig.oddities.map((o) => `- ${o}`).join("\n")}`);
  return parts.join("\n\n");
}
