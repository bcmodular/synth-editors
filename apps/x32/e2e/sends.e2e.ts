// Phase 3 (docs/x32-spec.md): sends without chat, from the Sends panel, against a fake desk set up from the rig file.
import { expect, test, type Page } from "@playwright/test";
import { studioDesk } from "./studio";
import { finish, start, status, type X32App } from "./x32";

let running: X32App | undefined;
test.afterEach(async () => finish(running));

const panel = (page: Page) => page.locator(".panel.sends");
const outcome = (page: Page) => panel(page).locator(".outcome");

async function ready(): Promise<X32App> {
  const r = (running = await start({ values: studioDesk() }));
  await expect(status(r.page)).toHaveText("Connected");
  await expect(r.page.locator(".rig table.sources")).toContainText("S-1");
  return r;
}

async function pick(page: Page, from: string, to: string, db = "0") {
  await panel(page).getByLabel("From").selectOption(from);
  await panel(page).getByLabel("To").selectOption(to);
  await panel(page).getByLabel("Level").fill(db);
}

test("a send that adds is applied straight away, read back, and undone", async () => {
  const r = await ready();
  await pick(r.page, "S-1", "Reverb 2", "-6");
  await panel(r.page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(outcome(r.page)).toContainText("Done: Send S-1 to Reverb 2 at -6 dB");
  expect(r.fake!.get("/ch/17/mix/03/level")).toBeCloseTo(0.6, 2);
  await expect(r.page.locator(".rig table.sources")).toContainText("Reverb 2 -6 dB");

  await panel(r.page).getByRole("button", { name: "Undo" }).click();
  await expect(outcome(r.page)).toContainText("Done: Undo: Send S-1 to Reverb 2");
  expect(r.fake!.get("/ch/17/mix/03/level")).toBe(0);
});

test("each sampler has its own feed, pre-fader", async () => {
  const r = await ready();
  await pick(r.page, "S-1", "To iPad");
  await panel(r.page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(outcome(r.page)).toContainText("Done: Send S-1 to iPad at 0 dB");
  expect(r.fake!.get("/ch/17/mix/13/level")).toBeCloseTo(0.75, 2);
  expect(r.fake!.get("/outputs/main/05/src")).toBe(16); // bus 13 on XLR out 5, into the Scarlett
  expect(r.fake!.get("/outputs/main/07/src")).toBe(14); // and the SP-404's feed, bus 11, stays on XLR out 7
});

test("send only this turns the others down, without asking", async () => {
  const r = await ready();
  await pick(r.page, "TR-8S", "To SP-404");
  await panel(r.page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(outcome(r.page)).toContainText("Done:");
  await pick(r.page, "S-1", "To SP-404");
  await panel(r.page).getByRole("button", { name: "Send only this" }).click();
  await expect(outcome(r.page)).toContainText("Done: Send S-1 to SP-404 at 0 dB; stop sending TR-8S to it");
  await expect(panel(r.page).getByRole("alertdialog")).toHaveCount(0);
  expect(r.fake!.get("/ch/09/mix/11/level")).toBe(0);
  expect(r.fake!.get("/ch/09/mix/11/on")).toBe(1); // turned down, not switched off
  expect(r.fake!.get("/ch/17/mix/11/level")).toBeCloseTo(0.75, 2);
});

test("stop sending turns the send down to -inf, without asking, and can be undone", async () => {
  const r = await ready();
  await pick(r.page, "TR-8S", "To SP-404", "-6");
  await panel(r.page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(outcome(r.page)).toContainText("Done:");
  await panel(r.page).getByRole("button", { name: "Stop sending" }).click();
  await expect(outcome(r.page)).toContainText("Done: Stop sending TR-8S to SP-404");
  expect(r.fake!.get("/ch/09/mix/11/level")).toBe(0);
  expect(r.fake!.get("/ch/09/mix/11/on")).toBe(1);
  await panel(r.page).getByRole("button", { name: "Undo" }).click();
  await expect(outcome(r.page)).toContainText("Done: Undo: Stop sending TR-8S");
  expect(r.fake!.get("/ch/09/mix/11/level")).toBeCloseTo(0.6, 2);
});

test("a device's return to its own feed is refused (acceptance 4)", async () => {
  const r = await ready();
  await pick(r.page, "King Rat", "To King Rat");
  await panel(r.page).getByRole("button", { name: "Send", exact: true }).click();
  await expect(outcome(r.page)).toContainText("Refused: King Rat (ch 20) would be sent to its own feed");
  expect(r.fake!.received.filter((m) => m.args.length && m.address.includes("/mix/09/"))).toEqual([]);
});
