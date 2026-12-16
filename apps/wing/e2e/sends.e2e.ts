// The Sends panel: a send made, replaced, stopped and undone by the desk's names, each written and read back, and
// the loop guard refusing a device's return into its own feed. Over both protocols.
import { expect, test, type Page } from "@playwright/test";
import { send, strip } from "../src/core/addresses";
import { finish, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const panel = (page: Page) => page.locator(".sends");
const outcome = (page: Page) => page.locator(".plan-view .outcome");
const button = (page: Page, name: string) => panel(page).getByRole("button", { name, exact: true });

async function choose(page: Page, from: string, to: string, db = "0"): Promise<void> {
  await panel(page).getByLabel("From").selectOption(from);
  await panel(page).getByLabel("To").selectOption(to);
  await panel(page).getByLabel("Level").fill(db);
}

const s1ToReverb = send(strip("ch", 11), 2);
const kickToReverb = send(strip("ch", 1), 2);

for (const protocol of ["native", "osc"] as const) {
  test(`sends a source to a bus, and undoes it (${protocol})`, async () => {
    const r = (running = await start({}, { protocol }));
    await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
    await expect(button(r.page, "Send")).toBeDisabled();
    await choose(r.page, "S-1", "Reverb", "-6");
    await button(r.page, "Send").click();
    await expect(outcome(r.page)).toHaveText("Done: Send S-1 to Reverb at -6 dB (2 values, all read back).");
    expect(r.fake!.get(s1ToReverb.on.address)).toBe(1);
    expect(r.fake!.get(s1ToReverb.level.address)).toBe(-6);
    await r.page.getByRole("button", { name: "Undo" }).click();
    await expect(outcome(r.page)).toContainText("Done: Undo: Send S-1 to Reverb");
    expect(r.fake!.get(s1ToReverb.on.address)).toBe(0);
    expect(r.fake!.get(s1ToReverb.level.address)).toBe(-144);
  });
}

test("Send only this turns the others down; Stop sending turns it down", async () => {
  const r = (running = await start());
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await choose(r.page, "S-1", "Reverb");
  await button(r.page, "Send only this").click();
  await expect(outcome(r.page)).toHaveText("Done: Send S-1 to Reverb at 0 dB; stop sending Volca Kick to it (3 values, all read back).");
  expect(r.fake!.get(kickToReverb.level.address)).toBe(-144);
  expect(r.fake!.get(s1ToReverb.level.address)).toBe(0);
  await button(r.page, "Stop sending").click();
  await expect(outcome(r.page)).toHaveText("Done: Stop sending S-1 to Reverb (1 value, all read back).");
  expect(r.fake!.get(s1ToReverb.level.address)).toBe(-144);
});

test("refuses to send a device's return to its own feed", async () => {
  const r = (running = await start());
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await choose(r.page, "King Rat", "To King Rat");
  await button(r.page, "Send").click();
  await expect(outcome(r.page)).toHaveText("Refused: King Rat (ch 13) would be sent to its own feed, To King Rat, a feedback loop");
  expect(r.fake!.writes).toEqual([]);
});
