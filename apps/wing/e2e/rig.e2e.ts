// The app reads the whole desk on connect and shows the rig it works out, kept current by the desk's notifications
// and re-read after the desk comes back.
import { expect, test, type Page } from "@playwright/test";
import { config, output, send, strip } from "../src/core/addresses";
import { defaultDesk } from "./rig";
import { finish, showSetup, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const row = (page: Page, table: string, name: string) =>
  page.locator(`.rig table.${table} tbody tr`).filter({ has: page.locator("td:first-child", { hasText: new RegExp(`^${name}$`) }) });

async function ready(r: WingApp): Promise<void> {
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await showSetup(r.page);
}

test("reads the desk and shows the rig", async () => {
  const r = (running = await start());
  await ready(r);
  await expect(row(r.page, "sources", "TR-8S")).toContainText("ch 6");
  await expect(row(r.page, "sources", "TR-8S")).toContainText("P-6 0 dB (pre)");
  await expect(row(r.page, "sources", "Volca Kick")).toContainText("Reverb -10 dB (post)");
  await expect(row(r.page, "destinations", "P-6")).toContainText("Aux out 1-2");
  await expect(row(r.page, "destinations", "P-6").locator("td").nth(3)).toHaveText("ch 10");
  await expect(row(r.page, "destinations", "Reverb")).toContainText("FX 1, main mix");
  await expect(row(r.page, "fx-slots", "FX 1")).toContainText("HALL");
  await expect(row(r.page, "fx-slots", "FX 1")).toContainText("send effect, on Reverb");
  await expect(row(r.page, "fx-slots", "FX 4")).toContainText("free");
  await expect(r.page.locator(".rig .spare")).toHaveText("Spare channels: ch 14-40");
  await expect(r.page.locator(".oddities")).toHaveCount(0);
});

test("lists addresses the desk doesn't answer", async () => {
  const values = defaultDesk();
  values.delete("/fx/3/mdl");
  const r = (running = await start({ values }));
  await ready(r);
  await expect(r.page.locator(".missing summary")).toHaveText("1 addresses didn't answer");
  await r.page.locator(".missing summary").click();
  await expect(r.page.locator(".missing p")).toHaveText("/fx/3/mdl");
});

test("reads the whole desk with nothing missing", async () => {
  const r = (running = await start());
  await ready(r);
  await expect.poll(async () => r.page.locator(".desk .facts dd").last().innerText().then(Number), { timeout: 15_000 }).toBeGreaterThan(3000);
  await expect(r.page.locator(".missing")).toHaveCount(0);
});

test("a send changed on the desk shows up without a re-read", async () => {
  const r = (running = await start());
  await ready(r);
  const sendReads = () => r.fake!.reads("/send/");
  // "Connected" can show before the full read has started: wait until reads stop.
  await expect.poll(async () => {
    const was = sendReads();
    await r.page.waitForTimeout(300);
    return was > 0 && sendReads() === was;
  }).toBe(true);
  const before = sendReads();
  const m = send(strip("ch", 11), 6);
  r.fake!.setAll([[m.on, 1], [m.level, -10]]);
  await expect(row(r.page, "sources", "S-1")).toContainText("P-6 -10 dB");
  expect(sendReads()).toBe(before);
});

test("reads the same rig over OSC", async () => {
  const r = (running = await start({}, { protocol: "osc" }));
  await ready(r);
  await expect(row(r.page, "sources", "TR-8S")).toContainText("P-6 0 dB (pre)");
  await expect(row(r.page, "destinations", "Reverb")).toContainText("FX 1, main mix");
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

test("a rename on the desk changes the rig without a restart", async () => {
  const r = (running = await start());
  await ready(r);
  r.fake!.set(config(strip("bus", 6)).name, "P-6 Mix");
  await expect(row(r.page, "destinations", "P-6 Mix")).toBeVisible();
  await expect(row(r.page, "sources", "TR-8S")).toContainText("P-6 Mix 0 dB");
  r.fake!.setAll([1, 2].map((n) => [output("AUX", n).group, "OFF"]));
  await expect(r.page.locator(".oddities")).toContainText('bus 6 "P-6 Mix" has no channel named for it');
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
