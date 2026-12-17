// The tools the model can call (docs/wing-spec.md, "Chat"), with strict schemas, and running them. Every tool takes
// names as the desk shows them and goes through the same planners, guard and operator as the panels.

import type Anthropic from "@anthropic-ai/sdk";
import { loadEffect, setEffectParam } from "./fxPlanner";
import { insertEffect, removeInsert } from "./insertPlanner";
import type { Plan, PlanContext } from "./planner";
import { setPlayback } from "./playbackPlanner";
import { removeSend, sendTo, type SendMode } from "./sendPlanner";

export interface ToolOutcome {
  text: string;
  kind: string; // the operator's outcome ("applied", "waiting", …), "refused" or "error"
}

export interface PathRequest {
  source: string;
  destination: string;
}

// What the tools need from the app.
export interface ToolHost {
  state(names: string[]): string;
  effects(query: string): string;
  check(req: PathRequest): ToolOutcome;
  checkRig(): Promise<ToolOutcome>;
  run(make: (ctx: PlanContext) => Plan): Promise<ToolOutcome>;
  undo(): Promise<ToolOutcome>;
}

const object = (properties: Record<string, unknown>) => ({
  type: "object" as const,
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

const name = (description: string) => ({ type: "string", description });

export const TOOLS: Anthropic.Tool[] = [
  {
    name: "get_state",
    description: "Read the desk now: sources and their sends, destinations (what each bus feeds, and the channel a device returns on) and the FX slots with their settings. Pass names to narrow it, or an empty list for everything.",
    input_schema: object({ names: { type: "array", items: { type: "string" }, description: "Source or destination names as the desk shows them" } }),
  },
  {
    name: "send_to",
    description: "Send a source to a destination. mode replace also turns every other source sending to that destination down to -inf; add keeps them. A device's name finds the bus that feeds it (King Rat is the To King Rat bus).",
    input_schema: object({
      source: name("Source name, as the desk shows it"),
      destination: name("Destination name: a bus, or the device it feeds"),
      mode: { type: "string", enum: ["add", "replace"] },
      level_db: { type: ["number", "null"], description: "Send level in dB, -90 to +10; null for 0 dB" },
    }),
  },
  {
    name: "remove_send",
    description: "Stop sending a source to a destination: the send's level goes down to -inf.",
    input_schema: object({ source: name("Source name"), destination: name("Destination name") }),
  },
  {
    name: "find_effects",
    description: "Search the desk's 65 effects by sound or use (\"plate\", \"tape delay\", \"guitar amp\", \"de-esser\"). Returns each match's code, name, kind, which slots it fits, what it does and its parameters. An empty query lists them all, without parameters.",
    input_schema: object({ query: name("Words describing the sound or what it's for") }),
  },
  {
    name: "insert_fx",
    description: "Put an effect on one source as an insert: the app picks a free FX slot, loads the effect and puts it on the source's insert point. A reverb or delay goes in at 30% mix, anything else fully wet. Always waits for Apply.",
    input_schema: object({
      source: name("Source name"),
      effect: name("Effect code or name, as find_effects shows it: TAPE-DL, Tape Delay"),
      mix_percent: { type: ["number", "null"], description: "The slot's dry/wet mix in percent; null for the default" },
    }),
  },
  {
    name: "remove_insert",
    description: "Take the insert off a source. The slot keeps its effect and is free again.",
    input_schema: object({ source: name("Source name") }),
  },
  {
    name: "set_fx_param",
    description: "Change one setting of the effect in a slot, in its own units (seconds, ms, Hz, %, or a choice like 3/4). get_state lists each slot's settings and values; find_effects gives their ranges. fxmix is the slot's dry/wet mix. A delay's time follows the tempo, so change its factor for the note value.",
    input_schema: object({
      target: name("FX slot (FX 1-16), the bus an effect is on (Reverb, Delay), or a source with an insert"),
      param: name("Setting name as get_state shows it: dcy, time, fxmix"),
      value: { type: "string", description: "The new value: a number in the setting's units, or a choice" },
    }),
  },
  {
    name: "load_effect",
    description: "Load an effect into an FX slot, replacing what is there and its settings. The slot on a bus named for a kind of effect keeps that kind (the Reverb bus's slot takes reverbs only). Reverbs, delays, chorus/flanger and pitch effects only load in FX 1-8. Always waits for Apply; it can't be undone from here.",
    input_schema: object({ target: name("FX slot (FX 1-16) or the bus an effect is on (Reverb, Delay)"), effect: name("Effect code or name, as find_effects shows it") }),
  },
  {
    name: "set_playback",
    description: "Switch a source between its live input and its recording. A recorded source's track comes back from the DAW as its channel's alternate input, so the recording plays through the channel's own EQ, effects, sends and fader; while switched, the live instrument isn't heard. get_state lists which sources have a recording and which are playing. source \"all\" switches every recorded source (to playback, that waits for Apply).",
    input_schema: object({
      source: name("Source name, or \"all\""),
      playback: { type: "boolean", description: "true: play the recording; false: back to the live input" },
    }),
  },
  {
    name: "check_path",
    description: "Find why a source isn't reaching a destination, from the desk's settings: mutes and mute groups, the fader and DCAs (for post-fader sends), the send, the bus, and where the bus goes (or, for \"main\", the main assign and main fader). Writes nothing.",
    input_schema: object({
      source: name("Source name"),
      destination: name("A destination (a bus, or the device it feeds), or \"main\" for the main mix"),
    }),
  },
  {
    name: "check_rig",
    description: "Compare the desk with the rig file (the studio's intended setup): what differs, by area. Writes nothing; the Setup panel's Apply puts it right.",
    input_schema: object({}),
  },
  {
    name: "undo",
    description: "Undo the last plan that was applied.",
    input_schema: object({}),
  },
].map((t) => ({ ...t, strict: true }));

type Input = Record<string, unknown>;
const str = (v: unknown) => String(v ?? "");
const route = (input: Input) => ({ source: str(input.source), destination: str(input.destination) });

const RUNNERS: Record<string, (host: ToolHost, input: Input) => Promise<ToolOutcome>> = {
  get_state: async (host, input) => ({ text: host.state(((input.names as string[]) ?? []).map(String)), kind: "state" }),
  send_to: (host, input) =>
    host.run((ctx) => sendTo(ctx, { ...route(input), mode: input.mode as SendMode, levelDb: typeof input.level_db === "number" ? input.level_db : 0 })),
  remove_send: (host, input) => host.run((ctx) => removeSend(ctx, route(input))),
  find_effects: async (host, input) => ({ text: host.effects(str(input.query)), kind: "state" }),
  insert_fx: (host, input) =>
    host.run((ctx) => insertEffect(ctx, {
      source: str(input.source), effect: str(input.effect),
      ...(typeof input.mix_percent === "number" ? { params: { fxmix: input.mix_percent } } : {}),
    })),
  remove_insert: (host, input) => host.run((ctx) => removeInsert(ctx, { source: str(input.source) })),
  set_fx_param: (host, input) => host.run((ctx) => setEffectParam(ctx, { target: str(input.target), param: str(input.param), value: str(input.value) })),
  load_effect: (host, input) => host.run((ctx) => loadEffect(ctx, { target: str(input.target), effect: str(input.effect) })),
  set_playback: (host, input) =>
    host.run((ctx) => setPlayback(ctx, { source: /^all$/i.test(str(input.source).trim()) ? null : str(input.source), playback: input.playback === true })),
  check_path: async (host, input) => host.check(route(input)),
  check_rig: (host) => host.checkRig(),
  undo: (host) => host.undo(),
};

// What the model is told, beyond the outcome itself.
const FOR_THE_MODEL: Record<string, string> = {
  waiting: " Nothing is written yet: the user sees the plan with Apply and Cancel buttons. Don't say it's done.",
  refused: " Nothing was written. Tell the user why.",
};

const BAD = new Set(["refused", "error", "mismatch", "offline"]);

export async function runTool(host: ToolHost, tool: string, input: Input): Promise<ToolOutcome & { isError: boolean }> {
  const runner = RUNNERS[tool];
  if (!runner) return { text: `No tool named ${tool}`, kind: "error", isError: true };
  const out = await runner(host, input);
  return { ...out, text: out.text + (FOR_THE_MODEL[out.kind] ?? ""), isError: BAD.has(out.kind) };
}
