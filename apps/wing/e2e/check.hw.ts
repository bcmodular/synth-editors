// Against the real Wing Rack (npm run test:wing with WING_HOST set). Read-only: over the native protocol the app asks
// for definitions and values; with WING_PROTOCOL=osc it sends /*S, /? and reads with no arguments (/*S takes the
// desk's one OSC subscription, so another OSC client's updates stop while that runs).
// With WING_CAPTURE set to a folder, the traffic is kept there, for checking the fake against it.
import { expect, test } from "@playwright/test";
import { facts, finish, showSetup, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

test("the desk answers and says what it is", async () => {
  const r = (running = await start("real"));
  await expect(r.page.locator(".desk .facts dt", { hasText: "Firmware" })).toBeVisible();
  const f = await facts(r.page);
  console.log(`Desk: ${f.Desk} "${f.Name}", firmware ${f.Firmware}`);
  await expect(r.page.locator(".problems")).toHaveCount(0);
});

test("finds the desk on the network with no address set", async () => {
  const r = (running = await start("real", { noHost: true }));
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  const f = await facts(r.page);
  console.log(`Found: ${f.Address}, ${await r.page.locator(".found").textContent()}`);
  expect(f.Address).toBe(`${process.env.WING_HOST}:2222`);
});

test("reads every address the app uses", async () => {
  test.setTimeout(120_000);
  const r = (running = await start("real"));
  await expect.poll(async () => Number((await facts(r.page))["Values known"]), { timeout: 90_000 }).toBeGreaterThan(2000);
  await expect(status(r.page)).toHaveText("Connected", { timeout: 90_000 });
  const f = await facts(r.page);
  const missing = (await r.page.locator(".missing p").count()) ? await r.page.locator(".missing p").textContent() : "";
  console.log(`Values known: ${f["Values known"]}; didn't answer: ${missing || "none"}`);
  const oddities = await r.page.locator(".oddities li").allInnerTexts();
  console.log(`Oddities:\n${oddities.join("\n") || "none"}`);
});

test("checks the desk against the rig file, writing nothing", async () => {
  test.setTimeout(120_000);
  const r = (running = await start("real"));
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await showSetup(r.page);
  const panel = r.page.locator(".panel.setup");
  await panel.getByRole("button", { name: "Check against rig file" }).click();
  await expect(panel.locator(".area, .matches").first()).toBeVisible({ timeout: 60_000 });
  console.log(`Setup:\n${await panel.innerText()}`);
});
