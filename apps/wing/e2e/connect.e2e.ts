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
  await expect(r.page.getByLabel("Protocol")).toHaveValue("native");
  expect(r.fake!.connections).toBe(1);
  expect(r.fake!.sent("/*S")).toHaveLength(0); // the desk's one OSC subscription is left for other controllers
});

test("keeps its native connection alive past the desk's 10 s limit", async () => {
  test.setTimeout(40_000);
  const r = (running = await start({ idleMs: 6000 }));
  await expect(status(r.page)).toHaveText("Connected");
  await r.page.waitForTimeout(9000);
  await expect(status(r.page)).toHaveText("Connected");
  expect(r.fake!.connections).toBe(1);
  expect(r.fake!.native.requests.filter((x) => x.kind === "list" && x.address === "").length).toBeGreaterThan(2);
});

test("connects over OSC when that protocol is chosen, and switches back", async () => {
  const r = (running = await start());
  await expect(status(r.page)).toHaveText("Connected");
  await r.page.getByLabel("Protocol").selectOption("osc");
  await expect.poll(() => r.fake!.sent("/*S").length).toBeGreaterThan(0);
  await expect(status(r.page)).toHaveText("Connected");
  await expect.poll(() => r.fake!.connections).toBe(0);
  expect(await facts(r.page)).toMatchObject({ Desk: "wing-rack", Name: "FAKE-WING", Firmware: "3.0.5" });
  await r.page.getByLabel("Protocol").selectOption("native");
  await expect.poll(() => r.fake!.connections).toBe(1);
  await expect(status(r.page)).toHaveText("Connected");
});

test("starts in OSC when WING_PROTOCOL says so", async () => {
  const r = (running = await start({}, { protocol: "osc" }));
  await expect(status(r.page)).toHaveText("Connected");
  await expect(r.page.getByLabel("Protocol")).toHaveValue("osc");
  expect(r.fake!.connections).toBe(0);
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
  expect(r.fake!.discoveries).toBeGreaterThan(0);
});

test("Find desk lists what answered", async () => {
  const r = (running = await start({}, { noHost: true }));
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  const before = r.fake!.discoveries;
  await r.page.getByRole("button", { name: "Find desk" }).click();
  await expect(r.page.getByRole("button", { name: /FAKE-WING/ })).toBeDisabled({ timeout: 5_000 });
  expect(r.fake!.discoveries).toBe(before + 1);
});
