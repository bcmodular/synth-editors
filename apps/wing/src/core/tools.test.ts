import { describe, expect, it } from "vitest";
import { studio } from "./testStudio";
import { runTool, type ToolHost } from "./tools";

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

describe("runTool", () => {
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

