import { describe, expect, it } from "vitest";
import { deskKind, requestEntry, rigHash } from "./chatLog";
import { studio } from "./testStudio";
import { runTool, TOOLS, type ToolHost } from "./tools";

function host(): ToolHost & { asked: string[] } {
  const asked: string[] = [];
  return {
    asked,
    state: (names) => `state:${names.join(",")}`,
    effects: (query) => `effects:${query}`,
    check: (req) => ({ text: `checked ${req.source}`, kind: "state" }),
    checkRig: async () => ({ text: "matches", kind: "state" }),
    run: async (make) => {
      try {
        const plan = make(studio());
        asked.push(plan.summary);
        return { text: "ok", kind: "applied" };
      } catch (e) {
        return { text: (e as Error).message, kind: "refused" };
      }
    },
    undo: async () => ({ text: "undone", kind: "applied" }),
  };
}

describe("TOOLS", () => {
  it("are strict, with every property required and nothing else allowed", () => {
    for (const t of TOOLS) {
      const schema = t.input_schema as unknown as { required: string[]; properties: object; additionalProperties: boolean };
      expect(t.strict).toBe(true);
      expect(schema.additionalProperties).toBe(false);
      expect(schema.required.sort()).toEqual(Object.keys(schema.properties).sort());
    }
  });
});

describe("runTool", () => {
  it("reads state and undoes", async () => {
    expect((await runTool(host(), "get_state", { names: ["TB-3"] })).text).toBe("state:TB-3");
    expect(await runTool(host(), "undo", {})).toMatchObject({ text: "undone", isError: false });
    expect((await runTool(host(), "find_effects", { query: "plate" })).text).toBe("effects:plate");
  });

  it("makes each plan from the desk's names", async () => {
    const h = host();
    await runTool(h, "send_to", { source: "S-1", destination: "Reverb", mode: "add", level_db: -6 });
    await runTool(h, "remove_send", { source: "JV-2080", destination: "Delay" });
    await runTool(h, "insert_fx", { source: "TD-3-MO", effect: "Tape Delay", mix_percent: 40 });
    await runTool(h, "set_fx_param", { target: "Reverb", param: "dcy", value: "2.5" });
    await runTool(h, "load_effect", { target: "FX 9", effect: "TAPE" });
    await runTool(h, "set_playback", { source: "S-1", playback: true });
    await runTool(h, "set_playback", { source: "All", playback: false });
    expect(h.asked).toEqual([
      "Send S-1 to Reverb at -6 dB",
      "Stop sending JV-2080 to Delay",
      "Put Tape Delay (TAPE-DL) on TD-3-MO as an insert, in FX 8",
      "Set FX 1 (Hall Reverb) decay to 2.5 s",
      "Load Tape Machine (TAPE) into FX 9",
      "Switch S-1 to its recording (USB 41)",
      "Switch every channel back to its live input",
    ]);
  });

  it("marks refusals and unknown tools as errors, and tells the model a held plan isn't done", async () => {
    const h = host();
    const refused = await runTool(h, "send_to", { source: "X", destination: "Y", mode: "add", level_db: null });
    expect(refused).toMatchObject({ kind: "refused", isError: true });
    expect(refused.text).toMatch(/No source named "X".*Tell the user why/);
    expect(await runTool(h, "fade_out", {})).toMatchObject({ isError: true });
    const waiting = await runTool({ ...h, run: async () => ({ text: "Waiting", kind: "waiting" }) }, "remove_send", { source: "a", destination: "b" });
    expect(waiting.text).toContain("Don't say it's done");
  });
});

describe("chat log", () => {
  it("hashes the rig, tells the fake from the real desk, and keeps tokens and calls", () => {
    expect(rigHash("a")).toMatch(/^[0-9a-f]{8}$/);
    expect(rigHash("a")).not.toBe(rigHash("b"));
    expect([deskKind("127.0.0.1:50123"), deskKind("192.168.1.50:2222")]).toEqual(["fake", "real"]);
    const turn = { reply: "Done.", calls: [{ name: "send_to", input: { source: "S-1" }, result: "ok", kind: "applied" }], usage: { input: 1, output: 2, cacheRead: 3, cacheWrite: 4 }, rounds: 2, error: null };
    const entry = requestEntry({ time: "t", desk: "fake", rig: "abc" }, { typed: "route S-1", model: "m", turn, latencyMs: 900 });
    expect(entry).toMatchObject({ kind: "request", typed: "route S-1", tokens: { cacheRead: 3 }, calls: [{ name: "send_to" }] });
  });
});
