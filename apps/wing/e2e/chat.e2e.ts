// The chat (docs/wing-spec.md, "Chat"), against the fake desk and a scripted model (the main process answers from
// global.fakeClaude when WING_FAKE_CLAUDE=1, which the harness always sets).
import { readFile, readdir } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { finish, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const usage = { input_tokens: 1200, output_tokens: 60, cache_read_input_tokens: 0, cache_creation_input_tokens: 0 };
let ids = 0;
const reply = (content: object[], stop_reason: string) => ({
  message: { id: `m${++ids}`, type: "message", role: "assistant", model: "claude-haiku-5-5", content, stop_reason, stop_sequence: null, usage },
});
const tool = (name: string, input: object) => ({ type: "tool_use", id: `t${++ids}`, name, input });
const text = (t: string) => ({ type: "text", text: t });

async function script(r: WingApp, replies: object[]): Promise<void> {
  await r.app.evaluate((_e, rs) => {
    (global as unknown as { fakeClaude: { replies: object[] } }).fakeClaude.replies.push(...rs);
  }, replies);
}

const requests = (r: WingApp) =>
  r.app.evaluate(() => (global as unknown as { fakeClaude: { requests: { messages: { content: unknown }[] }[] } }).fakeClaude.requests);

const panel = (page: Page) => page.locator(".panel.chat");
const transcript = (page: Page) => panel(page).locator(".transcript");

async function ready(protocol: "native" | "osc" = "native"): Promise<WingApp> {
  const r = (running = await start({}, { protocol }));
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await expect(panel(r.page).getByLabel("Message")).toBeVisible(); // the fake Claude is ready
  return r;
}

async function say(page: Page, message: string) {
  await panel(page).getByLabel("Message").fill(message);
  await panel(page).getByRole("button", { name: "Send" }).click();
}

for (const protocol of ["native", "osc"] as const) {
  test(`route the S-1 to the reverb: the plan waits for Apply, then the Volca Kick stops going there (${protocol})`, async () => {
    const r = await ready(protocol);
    await script(r, [
      reply([tool("send_to", { source: "S-1", destination: "Reverb", mode: "replace", level_db: null })], "tool_use"),
      reply([text("That replaces the Volca Kick on the reverb. Press Apply to go ahead.")], "end_turn"),
    ]);
    await say(r.page, "route the S-1 to the reverb");
    await expect(transcript(r.page)).toContainText("Press Apply to go ahead.");
    const pending = panel(r.page).getByRole("alertdialog");
    await expect(pending).toContainText("Send S-1 to Reverb at 0 dB; stop sending Volca Kick to it");
    expect(r.fake!.get("/ch/11/send/2/lvl")).toBe(-144);

    const sent = await requests(r);
    expect(JSON.stringify(sent[0]!.messages[0])).toContain("The desk now");
    expect(JSON.stringify(sent[0]!.messages[0])).toContain("Volca Kick: ch 1; sends to: Reverb -10 dB");
    expect(JSON.stringify(sent[1]!.messages.at(-1))).toContain("Don't say it's done");

    await pending.getByRole("button", { name: "Apply" }).click();
    await expect(transcript(r.page)).toContainText("Done: Send S-1 to Reverb");
    expect(r.fake!.get("/ch/1/send/2/lvl")).toBe(-144);
    expect(r.fake!.get("/ch/11/send/2/lvl")).toBe(0);
    await expect(panel(r.page).locator(".usage")).toContainText("2,520 tokens");

    // The next message tells the model the user pressed Apply.
    await script(r, [reply([text("Done.")], "end_turn")]);
    await say(r.page, "thanks");
    await expect(transcript(r.page)).toContainText("Done.");
    expect(JSON.stringify((await requests(r))[2]!.messages.at(-1))).toContain("the user pressed Apply");

    const logs = path.join(r.profile, "logs");
    const lines = (await readFile(path.join(logs, (await readdir(logs))[0]!), "utf8")).trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.map((l) => l.kind)).toEqual(["request", "apply", "request"]);
    expect(lines[0]).toMatchObject({ typed: "route the S-1 to the reverb", desk: "fake", calls: [{ name: "send_to", kind: "waiting" }] });
    expect(JSON.stringify(lines)).not.toContain("You control the routing"); // no system prompt in the log
  });
}

test("sending the King Rat to itself is refused with a reason", async () => {
  const r = await ready();
  await script(r, [
    reply([tool("send_to", { source: "King Rat", destination: "King Rat", mode: "add", level_db: null })], "tool_use"),
    reply([text("I can't: that would feed the King Rat back into itself.")], "end_turn"),
  ]);
  await say(r.page, "send the king rat to the king rat");
  await expect(transcript(r.page).locator(".tool.bad")).toContainText("King Rat (ch 13) would be sent to its own feed");
  expect(JSON.stringify((await requests(r))[1]!.messages.at(-1))).toContain('"is_error":true');
  expect(r.fake!.writes).toEqual([]);
});

test("also send applies straight away, and undo by chat restores it", async () => {
  const r = await ready();
  await script(r, [
    reply([tool("send_to", { source: "TB-3", destination: "Reverb", mode: "add", level_db: -6 })], "tool_use"),
    reply([text("Sent.")], "end_turn"),
    reply([tool("undo", {})], "tool_use"),
    reply([text("Undone.")], "end_turn"),
  ]);
  await say(r.page, "also send the TB-3 to the reverb at -6");
  await expect(transcript(r.page)).toContainText("Done: Send TB-3 to Reverb at -6 dB");
  expect(r.fake!.get("/ch/7/send/2/lvl")).toBe(-6);
  expect(r.fake!.get("/ch/1/send/2/lvl")).toBe(-10); // the Volca Kick's send is kept
  await say(r.page, "undo that");
  await expect(transcript(r.page)).toContainText("Undone.");
  expect(r.fake!.get("/ch/7/send/2/lvl")).toBe(-144);
});

test("a model error leaves the conversation usable", async () => {
  const r = await ready();
  await script(r, [{ error: "Overloaded" }, reply([text("Hello again.")], "end_turn")]);
  await say(r.page, "hello");
  await expect(transcript(r.page).locator(".note.bad")).toContainText("Overloaded");
  await say(r.page, "hello?");
  await expect(transcript(r.page)).toContainText("Hello again.");
});

test("plays one recording at once, and asks before switching them all", async () => {
  const r = await ready();
  await script(r, [
    reply([tool("set_playback", { source: "S-1", playback: true })], "tool_use"), reply([text("The S-1's take is playing.")], "end_turn"),
    reply([tool("set_playback", { source: "all", playback: true })], "tool_use"), reply([text("Press Apply to switch them all.")], "end_turn"),
  ]);
  await say(r.page, "play back the S-1");
  await expect(transcript(r.page)).toContainText("The S-1's take is playing.");
  expect(r.fake!.get("/ch/11/in/set/altsrc")).toBe(1);
  await say(r.page, "now the whole take");
  await expect(transcript(r.page)).toContainText("Press Apply to switch them all.");
  expect(r.fake!.get("/ch/3/in/set/altsrc")).toBe(0);
  await r.page.getByRole("button", { name: "Apply", exact: true }).click();
  await expect.poll(() => r.fake!.get("/ch/3/in/set/altsrc")).toBe(1);
});

