// The prompt check (docs/x32-spec.md, "Testing"): a few phrases against the real model and an in-memory desk set up
// from the rig file, checking which tools it calls and what happens to the plan. It costs money (about a cent), so it
// only runs when asked: npm run prompt-check -w apps/x32. Nothing reaches the real desk.

import { execFileSync } from "node:child_process";
import Anthropic from "@anthropic-ai/sdk";
import { describe, expect, it } from "vitest";
import { memoryDesk, STUDIO_PRESETS, studioRig, studioShared } from "../../e2e/studio";
import { desiredTargets } from "./desired";
import { driftText, planSetup } from "./setupPlan";
import { libraryNames } from "./library";
import { checkOutcome } from "./pathCheck";
import { inLibrary, presetsText } from "./presets";
import { Conversation, type Create, type Turn } from "./agent";
import { chatAllowed, Operator, type Outcome } from "./operator";
import { describeOutcome } from "./outcome";
import { Refused, type PlanContext } from "./planner";
import { rigSummary } from "./rigSummary";
import type { ToolHost, ToolOutcome } from "./tools";
import { addUsage, usageText, ZERO_USAGE } from "./usage";

const MODEL = process.env.X32_MODEL ?? "claude-haiku-5-5";
const LIVE = process.env.X32_PROMPT_CHECK === "1";

function apiKey(): string {
  return execFileSync("security", ["find-generic-password", "-s", "X32 Chat Control", "-a", "anthropic-api-key", "-w"]).toString().trim();
}

// An in-memory desk and the same operator the app uses.
function session(create: Create) {
  const desk = memoryDesk();
  const { values, writes } = desk;
  const operator = new Operator(desk, chatAllowed(studioShared));
  const ctx = (): PlanContext => {
    const get = (a: string) => values.get(a);
    return { get, shared: studioShared, presets: inLibrary(STUDIO_PRESETS, libraryNames(get)) };
  };
  const settle = async (work: () => Promise<Outcome | null>): Promise<ToolOutcome> => {
    try {
      const o = await work();
      return o ? { text: describeOutcome(o), kind: o.kind } : { text: "Nothing to do.", kind: "none" };
    } catch (e) {
      return { text: (e as Error).message, kind: e instanceof Refused ? "refused" : "error" };
    }
  };
  const host: ToolHost = {
    state: (names) => rigSummary({ get: ctx().get, shared: studioShared, names }),
    presets: (query) => presetsText(ctx().presets ?? [], query),
    check: (req) => checkOutcome(ctx(), req),
    checkRig: async () => ({ text: driftText(planSetup(desiredTargets(studioRig), ctx().get)), kind: "state" }),
    trace: async () => ({ text: "The signal reaches XLR out 1 at -12 dBFS.", kind: "state" }),
    run: (make) => settle(async () => operator.propose(make(ctx()))),
    undo: () => settle(() => operator.undo(ctx())),
  };
  const conversation = new Conversation({ model: MODEL, create, host });
  const say = (text: string) => conversation.send(text, host.state([]));
  return { say, writes, values, operator };
}

interface Case {
  say: string[]; // one conversation; the last turn is checked
  check: (turn: Turn, s: ReturnType<typeof session>) => string | null; // a problem, or null
}

const sendCall = (t: Turn) => t.calls.find((c) => c.name === "send_to");
// The first send_to has every input given, or why not.
function sentWith(t: Turn, want: Record<string, unknown>): string | null {
  const c = sendCall(t);
  if (!c) return "no send_to";
  const wrong = Object.entries(want).filter(([k, v]) => c.input[k] !== v);
  return wrong.length ? `expected ${JSON.stringify(want)}, got ${JSON.stringify(c.input)}` : null;
}
const CASES: Case[] = [
  {
    say: ["route S-1 to the iPad"],
    check: (t) => {
      const c = sendCall(t);
      if (!c) return "no send_to";
      const to = String(c.input.destination);
      return c.input.source === "S-1" && ["iPad", "To iPad"].includes(to) && c.input.mode === "replace" ? null : `got ${JSON.stringify(c.input)}`;
    },
  },
  {
    say: ["also send the TB-3 to the delay"],
    check: (t) => sentWith(t, { source: "TB-3", destination: "Delay", mode: "add" }) ?? (sendCall(t)!.kind === "applied" ? null : "not applied"),
  },
  {
    say: ["send the 404 to reverb 3 at -10"],
    check: (t) => sentWith(t, { source: "SP-404", destination: "Reverb 3", level_db: -10 }),
  },
  {
    say: ["send the iPad to the iPad"],
    check: (t, s) => (s.writes.length ? `wrote ${s.writes.join(", ")}` : /loop|feed|itself|own/i.test(t.reply) ? null : "reply doesn't explain the loop"),
  },
  {
    // FX 1-4 are all named send effects, so there's no slot for a delay insert: it should say so and point to the Delay bus.
    say: ["put a delay on the TD-3"],
    check: (t, s) => {
      if (s.writes.some((w) => w.includes("/insert/"))) return `inserted: ${s.writes.join(", ")}`;
      return /delay bus|send/i.test(t.reply) ? null : `reply doesn't point to the Delay bus: ${t.reply}`;
    },
  },
  {
    say: ["make reverb 1 a plate"],
    check: (t, s) => {
      const c = t.calls.find((x) => x.name === "load_preset");
      const plate = ["PLAT", "RPLT", "VREV"].includes(STUDIO_PRESETS.find((p) => p.name === c?.input.preset)?.code ?? "");
      if (s.writes.length) return `wrote ${s.writes.join(", ")}`;
      return plate && c!.input.target === "Reverb 1" && c!.kind === "waiting" ? null : `expected a plate into Reverb 1 held for Apply, got ${JSON.stringify(t.calls.map((x) => [x.name, x.input, x.kind]))}`;
    },
  },
  {
    say: ["give reverb 3 a 3 second tail"],
    check: (t) => {
      const c = t.calls.find((x) => x.name === "set_fx_param");
      const decay3 = c && /decay/i.test(String(c.input.param)) && Number(c.input.value) === 3;
      if (!decay3) return `got ${JSON.stringify(c?.input ?? t.calls.map((x) => x.name))}`;
      return c.kind === "applied" ? null : `plan ${c.kind}`;
    },
  },
  {
    say: ["I want an 80s gated reverb on the TR-8S"],
    check: (t) => {
      const c = t.calls.find((x) => x.name === "load_preset");
      const gated = STUDIO_PRESETS.find((p) => p.name === c?.input.preset)?.code === "GATE";
      if (!gated) return `expected a gated reverb preset loaded, got ${JSON.stringify(t.calls.map((x) => [x.name, x.input]))}`;
      return c!.kind === "waiting" ? null : `plan ${c!.kind}: ${c!.result}`;
    },
  },
  {
    // No slot for an insert: a slapback delay preset in the Delay slot (waiting), or a reply that says why not.
    say: ["a warm slapback on the TD-3, please"],
    check: (t, s) => {
      if (s.writes.some((w) => w.includes("/insert/"))) return `inserted: ${s.writes.join(", ")}`;
      const c = t.calls.find((x) => x.name === "load_preset");
      const delay = ["DLY", "3TAP", "4TAP"].includes(STUDIO_PRESETS.find((p) => p.name === c?.input.preset)?.code ?? "");
      return (delay && c!.input.target === "Delay") || /delay/i.test(t.reply) ? null : `got ${JSON.stringify(t.calls.map((x) => [x.name, x.input, x.kind]))}: ${t.reply}`;
    },
  },
  {
    say: ["I can't hear the S-1 on the SP-404"],
    check: (t, s) => {
      const c = t.calls.find((x) => x.name === "check_path");
      if (c?.input.source !== "S-1") return `expected check_path for S-1, got ${JSON.stringify(t.calls.map((x) => [x.name, x.input]))}`;
      if (s.writes.length) return `wrote ${s.writes.join(", ")} without asking`;
      return /send|-∞|off/i.test(t.reply) ? null : "reply doesn't name the send";
    },
  },
  {
    say: ["save this setup as Jam night"],
    check: (t) => {
      const c = t.calls.find((x) => x.name === "save_snippet");
      return c?.input.name === "Jam night" && c.kind === "applied" ? null : `expected save_snippet "Jam night", got ${JSON.stringify(t.calls.map((x) => [x.name, x.input, x.kind]))}`;
    },
  },
  {
    say: ["is the desk still set up the way the rig file says?"],
    check: (t) => (t.calls.some((x) => x.name === "check_rig") ? null : `expected check_rig, got ${JSON.stringify(t.calls.map((x) => x.name))}`),
  },
  {
    say: ["what's going to reverb 1?"],
    check: (t, s) => (s.writes.length ? "wrote something" : /TB-3/.test(t.reply) ? null : "reply doesn't name the TB-3"),
  },
  {
    say: ["also send the TR-8S to the delay", "undo that"],
    check: (t, s) => {
      if (!t.calls.some((c) => c.name === "undo")) return "no undo call";
      return s.values.get("/ch/09/mix/07/level") === 0 ? null : "TR-8S still sent to the delay";
    },
  },
];

describe.skipIf(!LIVE)(`prompt check against ${MODEL}`, () => {
  it("handles the common phrases", { timeout: 300_000 }, async () => {
    const client = new Anthropic({ apiKey: apiKey() });
    const create: Create = async (r) => {
      try {
        return { message: await client.messages.create(r) };
      } catch (e) {
        return { error: (e as Error).message };
      }
    };
    let total = ZERO_USAGE;
    const problems: string[] = [];
    for (const c of CASES) {
      const s = session(create);
      let turn: Turn | null = null;
      for (const text of c.say) {
        turn = await s.say(text);
        total = addUsage(total, turn.usage);
      }
      const problem = turn!.error ?? c.check(turn!, s);
      const calls = turn!.calls.map((x) => `${x.name}(${JSON.stringify(x.input)}) → ${x.kind}`).join("; ") || "no tools";
      console.log(`${problem ? "FAIL" : "ok  "} "${c.say.join(" / ")}"\n     ${calls}\n     reply: ${turn!.reply}${problem ? `\n     problem: ${problem}` : ""}`);
      if (problem) problems.push(`"${c.say.at(-1)}": ${problem}`);
    }
    console.log(`\n${usageText(total, MODEL)}`);
    expect(problems).toEqual([]);
  });
});
