// The app reads the whole desk on connect and shows the rig it works out, kept current by the desk's notifications
// and re-read after the desk comes back.
import { expect, test, type Page } from "@playwright/test";
import { config, strip } from "../src/core/addresses";
import { finish, showSetup, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const row = (page: Page, table: string, name: string) =>
  page.locator(`.rig table.${table} tbody tr`).filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^${name}$`) }) });

async function ready(r: WingApp): Promise<void> {
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await showSetup(r.page);
}

test("reads the whole desk with nothing missing", async () => {
  const r = (running = await start());
  await ready(r);
  await expect.poll(async () => r.page.locator(".desk .facts dd").last().innerText().then(Number), { timeout: 15_000 }).toBeGreaterThan(3000);
  await expect(r.page.locator(".missing")).toHaveCount(0);
});

test("reads choices the desk sends as numbers, and writes nothing", async () => {
  const r = (running = await start({ native: { enumsAsIndex: true } }));
  await ready(r);
  await expect(row(r.page, "sources", "TR-8S")).toContainText("P-6 0 dB (pre)");
  await expect(row(r.page, "fx-slots", "FX 1")).toContainText("send effect, on Reverb");
  await expect(r.page.locator(".oddities")).toHaveCount(0);
  expect(r.fake!.writes).toEqual([]);
});

test("re-reads the desk when it comes back, catching changes made meanwhile", async () => {
  test.setTimeout(60_000);
  const r = (running = await start());
  await ready(r);
  r.fake!.offline = true;
  await expect(status(r.page)).toHaveText("Desk not reachable", { timeout: 12_000 });
  r.fake!.set(config(strip("ch", 8)).name, "Vocal"); // missed: the network is down
  r.fake!.offline = false;
  await ready(r);
  await expect(row(r.page, "sources", "Vocal")).toContainText("ch 8");
});
