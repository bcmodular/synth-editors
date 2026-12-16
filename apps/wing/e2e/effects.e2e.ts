// The Effects panel: a slot's effect and its settings as the desk has them, a setting written and read back, and a
// different effect loaded after Apply. Over both protocols.
import { expect, test, type Page } from "@playwright/test";
import { fx } from "../src/core/addresses";
import { finish, start, status, type StartOptions, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const ready = (r: WingApp) => expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
const panel = (page: Page) => page.locator(".effects");
const setting = (page: Page, name: string) => panel(page).locator(".settings").getByLabel(name, { exact: true });
const outcome = (page: Page) => page.locator(".plan-view .outcome");
const slot = (page: Page) => panel(page).getByLabel("FX slot");

async function open(options: StartOptions = {}): Promise<WingApp> {
  const r = (running = await start({}, options));
  await ready(r);
  return r;
}

for (const protocol of ["native", "osc"] as const) {
  test(`shows a slot's effect and its settings (${protocol})`, async () => {
    const r = await open({ protocol });
    await expect(slot(r.page)).toHaveValue("1");
    await expect(slot(r.page).locator("option").first()).toHaveText("FX 1: Hall Reverb (HALL), send effect on Reverb");
    await expect(panel(r.page).locator(".about")).toContainText("concert hall");
    await expect(setting(r.page, "dcy")).toHaveValue("0.2");
    await expect(setting(r.page, "fxmix")).toHaveValue("100");
    await slot(r.page).selectOption("2");
    await expect(setting(r.page, "time")).toHaveValue("1");
    await expect(setting(r.page, "mode")).toHaveValue("ST");
  });

  test(`sets a setting and reads it back, and undoes it (${protocol})`, async () => {
    const r = await open({ protocol });
    await slot(r.page).selectOption("2");
    await expect(setting(r.page, "time")).toHaveValue("1");
    await setting(r.page, "time").fill("375");
    await setting(r.page, "time").press("Enter");
    await expect(outcome(r.page)).toHaveText("Done: Set FX 2 (Stereo Delay) time to 375 ms (1 value, all read back).");
    expect(r.fake!.get("/fx/2/time")).toBe(375);
    await expect(setting(r.page, "time")).toHaveValue("375");
    await setting(r.page, "mode").selectOption("X");
    await expect(outcome(r.page)).toContainText("mode to X");
    expect(r.fake!.get("/fx/2/mode")).toBe("X");
    await r.page.getByRole("button", { name: "Undo" }).click();
    await expect(outcome(r.page)).toContainText("Done: Undo: Set FX 2 (Stereo Delay) mode to X");
    expect(r.fake!.get("/fx/2/mode")).toBe("ST");
    await expect(setting(r.page, "mode")).toHaveValue("ST");
  });

  test(`loads an effect after Apply, and shows its settings (${protocol})`, async () => {
    const r = await open({ protocol });
    await slot(r.page).selectOption("4");
    await expect(panel(r.page).locator(".settings")).toHaveCount(0);
    await panel(r.page).getByLabel("Effect to load").selectOption("TAPE-DL");
    await panel(r.page).getByRole("button", { name: "Load" }).click();
    const confirm = r.page.getByRole("alertdialog");
    await expect(confirm).toContainText("Load Tape Delay (TAPE-DL) into FX 4. It loads an effect into an empty slot.");
    expect(r.fake!.get(fx(4).model.address)).toBe("NONE");
    await confirm.getByRole("button", { name: "Apply" }).click();
    await expect(outcome(r.page)).toHaveText("Done: Load Tape Delay (TAPE-DL) into FX 4 (1 value, all read back).");
    expect(r.fake!.get(fx(4).model.address)).toBe("TAPE-DL");
    await expect(setting(r.page, "sust")).toBeVisible();
    await expect(r.page.getByRole("button", { name: "Undo" })).toHaveCount(0);
    await setting(r.page, "time").fill("250");
    await setting(r.page, "time").press("Enter");
    await expect(outcome(r.page)).toContainText("Done: Set FX 4 (Tape Delay) time to 250 ms");
    expect(r.fake!.get("/fx/4/time")).toBe(250);
  });
}

test("refuses a value outside the range, and writes nothing", async () => {
  const r = await open();
  await slot(r.page).selectOption("2");
  await expect(setting(r.page, "time")).toHaveValue("1");
  await setting(r.page, "time").fill("9000");
  await setting(r.page, "time").press("Enter");
  await expect(outcome(r.page)).toHaveText("time goes from 1 to 3000 ms");
  expect(r.fake!.writes).toEqual([]);
});

test("keeps the reverb bus's slot a reverb, and offers only what fits a slot", async () => {
  const r = await open();
  await panel(r.page).getByLabel("Effect to load").selectOption("ST-DL");
  await panel(r.page).getByRole("button", { name: "Load" }).click();
  await expect(outcome(r.page)).toHaveText("FX 1 is the effect on the Reverb bus, so it stays a reverb; Stereo Delay isn't one");
  await slot(r.page).selectOption("9");
  await expect(panel(r.page).getByLabel("Effect to load").locator("option[value='HALL']")).toBeDisabled();
  await expect(panel(r.page).getByLabel("Effect to load").locator("option[value='TAPE']")).toBeEnabled();
  expect(r.fake!.writes).toEqual([]);
});

test("follows a model changed on the desk", async () => {
  const r = await open();
  await slot(r.page).selectOption("2");
  await expect(setting(r.page, "time")).toHaveValue("1");
  r.fake!.set(fx(2).model, "BBD-DL");
  await expect(setting(r.page, "feed")).toBeVisible();
  await expect(setting(r.page, "time")).toHaveCount(0);
  await expect(panel(r.page).locator(".about")).toContainText("bucket-brigade");
});

test("inserts an effect on a source in a free slot, and takes it off", async () => {
  const r = await open();
  await panel(r.page).getByLabel("Insert on").selectOption("TD-3-MO");
  await panel(r.page).getByLabel("Effect to insert").selectOption("TAPE-DL");
  await panel(r.page).getByRole("button", { name: "Insert", exact: true }).click();
  const confirm = r.page.getByRole("alertdialog");
  await expect(confirm).toContainText("Put Tape Delay (TAPE-DL) on TD-3-MO as an insert, in FX 8");
  await confirm.getByRole("button", { name: "Apply" }).click();
  await expect(outcome(r.page)).toHaveText("Done: Put Tape Delay (TAPE-DL) on TD-3-MO as an insert, in FX 8 (4 values, all read back).");
  expect(r.fake!.get("/fx/8/mdl")).toBe("TAPE-DL");
  expect(r.fake!.get("/fx/8/fxmix")).toBe(30);
  expect(r.fake!.get("/ch/12/postins/ins")).toBe("FX8");
  expect(r.fake!.get("/ch/12/postins/on")).toBe(1);
  await expect(slot(r.page).locator("option").nth(7)).toHaveText("FX 8: Tape Delay (TAPE-DL), insert on TD-3-MO");
  await panel(r.page).getByRole("button", { name: "Take off" }).click();
  await r.page.getByRole("alertdialog").getByRole("button", { name: "Apply" }).click();
  await expect(outcome(r.page)).toHaveText("Done: Take FX 8 off TD-3-MO (2 values, all read back).");
  expect(r.fake!.get("/ch/12/postins/ins")).toBe("NONE");
  expect(r.fake!.get("/fx/8/mdl")).toBe("TAPE-DL");
});
