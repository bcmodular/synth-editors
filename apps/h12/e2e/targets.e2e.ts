// Target switching against the fake H12: what is written, what is skipped, read-back, the preset guard, and putting
// the H12's previous settings back.
import { expect, test, type Page } from "@playwright/test";
import { deckResult, fakeSetting, finish, openTab, settingWrites, start, type H12App } from "./h12";
import { keysTo, pressKeysTo, synthKey } from "./keysTo";

let running: H12App | undefined;
test.afterEach(async () => finish(running));

// The H12 before the app ever wrote to it: the Launchkey routed everywhere, a manual mapper in slot 18.
const BEFORE = { "0:26": [0x3fffffff], "0:25": [1 << 24], "3:18": [1, 2, 3, 0x5a000000, 5, 6] };

const daw = (page: Page) => page.getByRole("button", { name: /^DAW / });
const switchTo = keysTo;

test("switches to a target, writing only the allowed settings", async () => {
  const r = (running = await start({ settings: BEFORE }));
  await expect(r.page.getByText("don't match any target")).toBeVisible();
  await switchTo(r.page, "JV-2080");
  await expect(r.page.getByRole("status")).toHaveText("Switched to JV-2080 ch 6: wrote 9 settings.");
  expect(await settingWrites(r.page)).toEqual(["0:25", "0:26", "0:3", "3:18", "3:19", "3:20", "3:21", "3:22", "3:23"]);
  expect(await fakeSetting(r.page, "0:26")).toEqual([1 << 1]);
  expect(await fakeSetting(r.page, "0:25")).toEqual([1 << 1]);
});

test("sets one pedal CC for every target on the deck's number pad, and keeps it when switching", async () => {
  const r = (running = await start({ settings: BEFORE }));
  await switchTo(r.page, "TB-3");
  await r.page.getByRole("button", { name: /^Pedal CC 11/ }).click();
  await expect(r.page.getByRole("button", { name: "Digit 8" })).toBeEnabled();
  await r.page.getByRole("button", { name: "Digit 7" }).click();
  await r.page.getByRole("button", { name: "Digit 4" }).click();
  await r.page.getByRole("button", { name: "Set the pedal CC" }).click();
  await expect(deckResult(r.page)).toHaveText("Set the pedal to CC 74: wrote 1 setting, 8 already matched.");
  expect((await fakeSetting(r.page, "3:23"))![1]! >>> 24).toBe(74);
  await switchTo(r.page, "S-1");
  expect((await fakeSetting(r.page, "3:23"))![1]! >>> 24).toBe(74);
  await expect(r.page.getByRole("button", { name: /^Pedal CC 74/ })).toBeVisible();
});

test("the number pad greys digits past 127, and Cancel leaves the CC as it was", async () => {
  const r = (running = await start({ settings: BEFORE }));
  await switchTo(r.page, "TB-3");
  await r.page.getByRole("button", { name: /^Pedal CC 11/ }).click();
  await r.page.getByRole("button", { name: "Digit 1" }).click();
  await r.page.getByRole("button", { name: "Digit 2" }).click();
  await expect(r.page.getByRole("button", { name: "Digit 8" })).toBeDisabled();
  await expect(r.page.getByRole("img", { name: /Pedal CC 12/ })).toBeVisible(); // the strip
  await r.page.getByRole("button", { name: "Cancel the pedal CC" }).click();
  await expect(r.page.getByRole("button", { name: /^Pedal CC 11/ })).toBeVisible();
  expect((await fakeSetting(r.page, "3:23"))![1]! >>> 24).toBe(11);
});

test("turns the keys and the pedal off (DAW), and back on with the same pedal CC", async () => {
  const r = (running = await start({ settings: BEFORE }));
  await switchTo(r.page, "TB-3");
  await r.page.getByRole("button", { name: /^Pedal CC 11/ }).click();
  await r.page.getByRole("button", { name: "Digit 7" }).click();
  await r.page.getByRole("button", { name: "Digit 4" }).click();
  await r.page.getByRole("button", { name: "Set the pedal CC" }).click();
  await expect(deckResult(r.page)).toContainText("Set the pedal to CC 74");
  const before = (await settingWrites(r.page)).length;
  await daw(r.page).click();
  await expect(daw(r.page)).toHaveAttribute("aria-pressed", "true");
  expect((await settingWrites(r.page)).slice(before)).toEqual([]); // only chosen
  await r.page.getByRole("button", { name: "Keys to DAW" }).click();
  await expect(daw(r.page)).toHaveAccessibleName(/the keys play it/); // once it's written and read back
  expect((await settingWrites(r.page)).slice(before)).toEqual(["0:25", "0:26", "0:3"]);
  expect(await fakeSetting(r.page, "0:26")).toEqual([0]);
  await switchTo(r.page, "TB-3");
  await expect(deckResult(r.page)).toHaveText("Switched to TB-3: wrote 3 settings, 6 already matched.");
  await expect(r.page.getByRole("button", { name: /^Pedal CC 74/ })).toBeVisible();
});

test("choosing a synth writes nothing, nor does Keys → here on the one the keys play", async () => {
  const r = (running = await start({ settings: BEFORE }));
  await switchTo(r.page, "TB-3");
  const writes = (await settingWrites(r.page)).length;
  await pressKeysTo(r.page, "TB-3");
  await synthKey(r.page, "S-1").click();
  await expect(synthKey(r.page, "S-1")).toHaveAttribute("aria-pressed", "true");
  await expect(synthKey(r.page, "TB-3")).toHaveAccessibleName(/the keys play it$/);
  expect(await settingWrites(r.page)).toHaveLength(writes);
});

test("switching between targets on one output only rewrites the mappers", async () => {
  const r = (running = await start({ settings: BEFORE }));
  await switchTo(r.page, "TD-3-MO");
  const before = (await settingWrites(r.page)).length;
  await switchTo(r.page, "Volca Bass");
  expect((await settingWrites(r.page)).slice(before)).toEqual(["3:18", "3:19", "3:20", "3:21", "3:22", "3:23"]);
  await expect(r.page.getByRole("status")).toHaveText("Switched to Volca Bass: wrote 6 settings, 3 already matched.");
});

test("refuses to write when the H12 isn't on preset 1", async () => {
  const r = (running = await start({ settings: BEFORE, preset: 1 }));
  await pressKeysTo(r.page, "TB-3");
  await expect(r.page.locator(".targets").getByRole("alert")).toContainText("switch it to preset 1 first");
  expect(await settingWrites(r.page)).toEqual([]);
});

test("stops at an error from the H12 and says so", async () => {
  const r = (running = await start({ settings: BEFORE, failWrite: "3:19" }));
  await pressKeysTo(r.page, "TB-3");
  const alert = r.page.locator(".targets").getByRole("alert");
  await expect(alert).toContainText("Stopped switching to TB-3 (wrote 4 settings)");
  await expect(alert).toContainText("Writing Mapper 19 (Launchkey Note Off): the H12 answered error 0x7C");
  expect(await settingWrites(r.page)).toEqual(["0:25", "0:26", "0:3", "3:18", "3:19"]);
});

test("puts the H12's previous settings back", async () => {
  const r = (running = await start({ settings: BEFORE }));
  await switchTo(r.page, "SP-404"); // its first variant: chromatic
  await switchTo(r.page, "JV-2080");
  await openTab(r.page, "Device status");
  await r.page.getByRole("button", { name: "Restore" }).click();
  await expect(deckResult(r.page)).toContainText("Put back the previous settings: wrote");
  expect(await fakeSetting(r.page, "0:26")).toEqual(BEFORE["0:26"]);
  expect(await fakeSetting(r.page, "3:18")).toEqual(BEFORE["3:18"]);
  expect(await fakeSetting(r.page, "3:23")).toEqual([0x7f007f00, 0x7f007f00, 0x00f00f0f, 0x5a000187, 0, 0]); // factory
  await openTab(r.page, "Deck");
  await expect(r.page.getByText("don't match any target")).toBeVisible();
});

test("plays the JV-2080 on a chosen channel, stepped with ▲", async () => {
  const r = (running = await start({ settings: BEFORE }));
  await switchTo(r.page, "JV-2080");
  await r.page.getByRole("button", { name: "Up to ch 7 for JV-2080" }).click();
  await r.page.getByRole("button", { name: "Up to ch 8 for JV-2080" }).click();
  await expect(synthKey(r.page, "JV-2080")).toHaveAccessibleName(/ch 8, the keys play it$/);
  await expect(r.page.getByRole("img", { name: "ch 8", exact: true })).toBeVisible(); // the strip
  expect(((await fakeSetting(r.page, "3:18"))![2]! >>> 24) & 0x0f).toBe(7);
  await r.page.getByRole("button", { name: "Up to ch 9 for JV-2080" }).click();
  await expect(r.page.getByRole("status")).toHaveText("Switched to JV-2080 ch 9: wrote 6 settings, 3 already matched.");
});

test("won't switch on firmware 5.0, which stores mappers differently", async () => {
  const r = (running = await start({ settings: BEFORE, firmware: 0x50 }));
  await pressKeysTo(r.page, "TB-3");
  await expect(r.page.locator(".targets").getByRole("alert")).toContainText("Firmware 5.0 stores mappers differently");
  expect(await settingWrites(r.page)).toEqual([]);
});

test("warns about mappers without the init byte until a switch rewrites them", async () => {
  const flag5 = [0x7f007f00, 0x7f007f00, 0x01000000, 0x05000006, 0, 1 << 26];
  const r = (running = await start({ settings: { ...BEFORE, "3:18": flag5, "3:19": flag5 } }));
  const warning = r.page.locator(".targets").getByRole("alert");
  await expect(warning).toContainText("Mapper 18 (Launchkey Note On), Mapper 19 (Launchkey Note Off) lack");
  await switchTo(r.page, "TB-3");
  await expect(warning).toHaveCount(0);
});
