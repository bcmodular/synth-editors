// The routing guard (docs/wing-spec.md): a routing setting changed on the desk shows above the tabs, and can be put
// back or ignored. A desk that was never set up is sent to the Setup tab instead.
import { expect, test, type Page } from "@playwright/test";
import { config, fader, input, output, strip } from "../src/core/addresses";
import { finish, showSetup, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const guard = (page: Page) => page.locator(".panel.guard");
const setup = (page: Page) => page.locator(".panel.setup");
const s1 = input(strip("ch", 8));

// A desk set up from the rig file, so the guard has nothing to say.
async function setUp(): Promise<WingApp> {
  const r = (running = await start());
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await expect(guard(r.page)).toContainText("Too many to put back from here", { timeout: 15_000 });
  await expect(guard(r.page).getByRole("button", { name: /^Put/ })).toHaveCount(0);
  await showSetup(r.page);
  await setup(r.page).getByRole("button", { name: "Check against rig file" }).click();
  await setup(r.page).getByLabel("I've saved a snapshot on the desk").check();
  await setup(r.page).getByRole("button", { name: /^Apply \d+ changes$/ }).click();
  await expect(setup(r.page).locator(".result")).toContainText("all read back", { timeout: 30_000 });
  await expect(guard(r.page)).toHaveCount(0);
  return r;
}

test("shows a channel whose input was moved on the desk, and puts it back", async () => {
  const r = await setUp();
  r.fake!.set(s1.group, "BUS");
  r.fake!.set(s1.n, 30);
  await expect(guard(r.page)).toContainText("2 routing settings have moved from the rig file");
  await expect(guard(r.page)).toContainText("ch 8 input");
  const before = r.fake!.writes.length;
  await guard(r.page).getByRole("button", { name: "Put them back" }).click();
  await expect(guard(r.page)).toHaveCount(0);
  expect([r.fake!.get(s1.group.address), r.fake!.get(s1.n.address)]).toEqual(["LCL", 9]);
  expect(r.fake!.writes.slice(before).map((w) => w.address).sort()).toEqual([s1.group.address, s1.n.address].sort());
});

test("says nothing about a level or a name, and an ignored change stays quiet until something else moves", async () => {
  const r = await setUp();
  r.fake!.set(fader(strip("bus", 16)), -6);
  r.fake!.set(config(strip("ch", 8)).name, "Synth");
  const out7 = output("LCL", 7);
  r.fake!.set(out7.n, 29);
  await expect(guard(r.page)).toContainText("A routing setting has moved from the rig file");
  await guard(r.page).getByRole("button", { name: "Ignore" }).click();
  await expect(guard(r.page)).toHaveCount(0);
  expect(r.fake!.get(out7.n.address)).toBe(29); // left as it is
  r.fake!.set(s1.n, 30);
  await expect(guard(r.page)).toContainText("2 routing settings have moved");
});
