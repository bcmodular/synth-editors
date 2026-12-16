// The app finds the fake desk, notices when it goes away and comes back, and never reaches anything but this machine
// in tests. Reading the desk and the rig are in rig.e2e.ts.
import { expect, test } from "@playwright/test";
import { facts, finish, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

test("connects and shows what the desk is", async () => {
  const r = (running = await start());
  await expect(status(r.page)).toHaveText("Connected");
  expect(await facts(r.page)).toMatchObject({ Address: r.fake!.host, Desk: "wing-rack", Name: "FAKE-WING", Firmware: "3.0.5" });
  await expect(r.page.locator(".problems")).toHaveCount(0);
  expect(r.fake!.sent("/*S").length).toBeGreaterThan(0);
});

test("warns about older firmware", async () => {
  const r = (running = await start({ firmware: "2.1" }));
  await expect(r.page.locator(".problems")).toContainText("Firmware 2.1");
});

test("says when the desk is unreachable, and reconnects", async () => {
  test.setTimeout(40_000);
  const r = (running = await start());
  await expect(status(r.page)).toHaveText("Connected");
  r.fake!.offline = true;
  await expect(status(r.page)).toHaveText("Desk not reachable", { timeout: 12_000 });
  r.fake!.offline = false;
  await expect(status(r.page)).toHaveText("Connected", { timeout: 12_000 });
});

test("won't talk to a desk on the network during tests", async () => {
  const r = (running = await start());
  await r.page.getByLabel("Desk address").fill("192.168.1.50");
  await r.page.getByRole("button", { name: "Connect" }).click();
  await expect(r.page.getByText("isn't an address the app can use")).toBeVisible();
  expect((await facts(r.page)).Address).toBe(r.fake!.host);
});

test("finds the desk by itself on first run", async () => {
  const r = (running = await start({}, { noHost: true }));
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  expect((await facts(r.page)).Address).toBe(r.fake!.host);
  await expect(r.page.locator(".found")).toContainText("FAKE-WING");
  expect(r.fake!.discoveries).toBe(1);
});

test("Find desk lists what answered", async () => {
  const r = (running = await start({}, { noHost: true }));
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await r.page.getByRole("button", { name: "Find desk" }).click();
  await expect(r.page.getByRole("button", { name: /FAKE-WING/ })).toBeDisabled({ timeout: 5_000 });
  expect(r.fake!.discoveries).toBe(2);
});
