// The rig as text for the model (docs/wing-spec.md, "Chat"): sources and their sends, destinations and where they go,
// and the FX slots with their settings. It goes in the first message of a conversation, and get_state refreshes it,
// so the cached system prompt never changes when the desk does. Also the effects catalogue as text, for find_effects.

import { describeParam, EFFECTS, findEffect, modelName, searchEffects, SLOT_MIX, type Effect, type EffectParam } from "./effects";
import { NO_MODEL, PREMIUM_FX_SLOTS } from "./enums";
import { fxParam } from "./fxPlanner";
import { formatDb } from "./levels";
import { sameName } from "./names";
import { recorded } from "./playbackPlanner";
import { busName, deriveRig, stripLabel, type Destination, type FxSlot, type Lookup, type Rig, type Source } from "./rig";

export interface SummaryRequest {
  get: Lookup;
  names?: string[]; // only these sources and destinations; all when empty
}

const sendText = (rig: Rig, s: Source) => s.sends.map((x) => `${busName(rig, x.bus)} ${formatDb(x.level)} (${x.tap}-fader)`).join(", ") || "none";
const sourceLine = (rig: Rig, s: Source) => `- ${s.name}: ${stripLabel(s)}; sends to: ${sendText(rig, s)}`;

function goesTo(d: Destination): string {
  const places = [...d.outputs, ...d.fx.map((slot) => `FX ${slot}`), ...(d.toMain ? ["the main mix"] : [])];
  return places.join(", ") || "nowhere";
}

function destinationLine(d: Destination): string {
  const back = d.deviceReturn ? `; the device returns on ${stripLabel(d.deviceReturn)}` : "";
  return `- ${d.name}: ${stripLabel(d)} → ${goesTo(d)}${back}`;
}

const ROLE: Record<FxSlot["role"], (f: FxSlot) => string> = {
  send: (f) => `the effect on the ${f.on.join(", ")} bus (sources are sent to it)`,
  insert: (f) => `insert on ${f.on.join(", ")}`,
  free: () => "free",
};

// A setting's value as the desk has it, "?" until it has been read.
function valueText(get: Lookup, slot: number, x: EffectParam): string {
  const v = get(fxParam(slot, x).address);
  if (v === undefined) return `${x.name} ?`;
  const shown = typeof v === "number" ? Math.round(v * 100) / 100 : v;
  return `${x.name} ${shown}${x.unit ? ` ${x.unit}` : ""}`;
}

function settingsText(get: Lookup, f: FxSlot): string {
  const e = findEffect(f.model);
  if (!e || f.model === NO_MODEL) return "";
  return `; ${[SLOT_MIX, ...e.params].map((x) => valueText(get, f.slot, x)).join(", ")}`;
}

const fxLine = (get: Lookup, f: FxSlot) => `- FX ${f.slot}: ${modelName(f.model)}, ${ROLE[f.role](f)}${settingsText(get, f)}`;

// The empty slots in one line, so sixteen slots don't take sixteen.
function freeLine(rig: Rig): string[] {
  const empty = rig.fx.filter((f) => f.role === "free" && f.model === NO_MODEL).map((f) => f.slot);
  return empty.length ? [`- Empty and free: FX ${empty.join(", ")} (reverbs, delays, modulation and pitch only load in FX 1-${PREMIUM_FX_SLOTS})`] : [];
}

function fxText(rig: Rig, get: Lookup): string {
  const used = rig.fx.filter((f) => f.role !== "free" || f.model !== NO_MODEL).map((f) => fxLine(get, f));
  return `FX slots:\n${[...used, ...freeLine(rig)].join("\n")}`;
}

// The sources with a recording coming back from the DAW, and which the desk is playing now.
function playbackText(get: Lookup): string[] {
  const tracks = recorded(get);
  if (!tracks.length) return [];
  return [`Recordings (set_playback switches a source to its own):\n${tracks.map((t) => `- ${t.source.name}: ${t.from}, ${t.playing ? "playing the recording" : "live"}`).join("\n")}`];
}

const wanted = (req: SummaryRequest, d: { name: string }): boolean => !req.names?.length || req.names.some((n) => sameName(d.name, n));
const listed = (lines: string[]) => lines.join("\n") || "- (none matched)";

export function rigSummary(req: SummaryRequest): string {
  const rig = deriveRig(req.get);
  const sources = rig.sources.filter((s) => wanted(req, s)).map((s) => sourceLine(rig, s));
  const destinations = rig.destinations.filter((d) => wanted(req, d)).map(destinationLine);
  const parts = [`Sources:\n${listed(sources)}`, `Destinations:\n${listed(destinations)}`];
  if (!req.names?.length) parts.push(fxText(rig, req.get), ...playbackText(req.get));
  if (rig.oddities.length) parts.push(`Oddities:\n${rig.oddities.map((o) => `- ${o}`).join("\n")}`);
  return parts.join("\n\n");
}

const FITS: Record<Effect["tier"], string> = { premium: `FX 1-${PREMIUM_FX_SLOTS} only`, standard: "any slot", channel: "any slot" };
const MAX_MATCHES = 8;

const brief = (e: Effect) => `- ${e.code}: ${e.name} (${e.kind}; ${FITS[e.tier]})`;
const full = (e: Effect) => `${brief(e)}. ${e.description}\n  Settings: ${e.params.map(describeParam).join("; ") || "none"}`;

// The catalogue for the model: every effect in a line each, or the best matches with their settings.
export function effectsText(query: string): string {
  if (!query.trim()) return EFFECTS.filter((e) => e.code !== NO_MODEL).map(brief).join("\n");
  const found = searchEffects(query).slice(0, MAX_MATCHES);
  return found.length ? found.map(full).join("\n") : `No effect matches "${query}". Ask with an empty query for the whole list.`;
}
