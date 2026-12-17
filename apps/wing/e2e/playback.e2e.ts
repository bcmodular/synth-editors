// The Playback panel: a recorded channel switched to its recording and back, all of them at once, undo, and the chat
// asking before it takes every channel off its live input. The fake studio has two recordings (JV-2080, S-1).
import { expect, test, type Page } from "@playwright/test";
import { finish, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const panel = (page: Page) => page.locator(".playback");
const outcome = (page: Page) => page.locator(".plan-view .outcome");
const JV = "/ch/3/in/set/altsrc";
const S1 = "/ch/11/in/set/altsrc";

async function ready(protocol: "native" | "osc" = "native"): Promise<WingApp> {
  const r = (running = await start({}, { protocol }));
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await expect(panel(r.page).locator(".tracks li")).toHaveCount(2);
  return r;
}

for (const protocol of ["native", "osc"] as const) {
  test(`switches one channel to its recording, and undoes it (${protocol})`, async () => {
    const r = await ready(protocol);
    await expect(panel(r.page).locator(".tracks")).toContainText("JV-2080 (USB 27: live)");
    await panel(r.page).getByLabel("S-1 plays its recording").click(); // ticked once the desk has it
    await expect(outcome(r.page)).toHaveText("Done: Switch S-1 to its recording (USB 41) (1 value, all read back).");
    expect(r.fake!.get(S1)).toBe(1);
    await expect(panel(r.page).locator(".tracks")).toContainText("S-1 (USB 41: playing the recording)");
    await r.page.getByRole("button", { name: "Undo" }).click();
    await expect(outcome(r.page)).toContainText("Done: Undo: Switch S-1 to its recording");
    expect(r.fake!.get(S1)).toBe(0);
    expect(r.fake!.writes.every((w) => w.address === S1)).toBe(true);
  });
}

test("switches every recording at once, and all back to live", async () => {
  const r = await ready();
  await expect(panel(r.page).getByRole("button", { name: "All live" })).toBeDisabled();
  await panel(r.page).getByRole("button", { name: "All to playback" }).click();
  await expect(outcome(r.page)).toHaveText("Done: Switch every recorded channel to its recording (2 values, all read back).");
  expect([r.fake!.get(JV), r.fake!.get(S1)]).toEqual([1, 1]);
  await expect(panel(r.page).getByRole("button", { name: "All to playback" })).toBeDisabled();
  await panel(r.page).getByRole("button", { name: "All live" }).click();
  await expect(outcome(r.page)).toHaveText("Done: Switch every channel back to its live input (2 values, all read back).");
  expect([r.fake!.get(JV), r.fake!.get(S1)]).toEqual([0, 0]);
});
