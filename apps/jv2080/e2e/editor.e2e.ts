// The editor against the fake JV: reading its patch, edits and undo, the bank browser, a new EFX type's start values,
// and a JV that doesn't answer.
import { expect, test } from "@playwright/test";
import { getParam, setParam } from "../src/core/patch";
import { EFX_TYPES, efxParamOffset, efxStartValue } from "../src/core/efx";
import { param } from "../src/core/paramValue";
import { FAKE_ONLY, HW, cutoffOf, expectJv, finish, knob, PATCHES, patchTitle, PATCH_CHANNEL, PRESET_PROGRAM, openPatchLibrary, programsChosen, readJv, start, type JvApp } from "./jv";

let running: JvApp | undefined;
test.afterEach(async () => finish(running));

test("reads the JV's patch on start", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await expect(knob(page, "CUTOFF")).toHaveAttribute("aria-valuenow", String(cutoffOf(PATCHES.jv)));
});

test("an edit goes to the JV, and undo and redo put it back", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  const cutoff = knob(page, "CUTOFF");
  await cutoff.hover();
  await page.mouse.wheel(0, -100); // one notch up
  const edited = setParam(PATCHES.jv, param("cutoff"), cutoffOf(PATCHES.jv) + 1);
  await expectJv(page, edited, "the edited cutoff");
  await expect(page.getByRole("button", { name: "UNDO" })).toHaveAttribute("title", /Cutoff \(tone 1\)/);
  await page.keyboard.press("ControlOrMeta+z");
  await expectJv(page, PATCHES.jv, "the patch from before the edit");
  await expect(cutoff).toHaveAttribute("aria-valuenow", String(cutoffOf(PATCHES.jv)));
  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expectJv(page, edited, "the edit again");
});

test("the patch library chooses on the JV's own patch channel, whatever the editor's was, and MIDI ▾ follows it", async () => {
  test.skip(HW, FAKE_ONLY);
  const { page } = (running = await start({ channel: 0 }));
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  const lib = await openPatchLibrary(page);
  await lib.getByRole("textbox", { name: "Search patches" }).fill("piano thang");
  await lib.locator(".wl-wave", { hasText: "PR-A 005" }).click();
  await expect(patchTitle(page)).toHaveText("A PRESET");
  expect(await programsChosen(page)).toEqual([PRESET_PROGRAM]);
  expect(await page.evaluate(() => localStorage.getItem("jv2080.channel"))).toBe(String(PATCH_CHANNEL));
});

test("a JV that ignores program changes: an error, the patch kept, and nothing learnt about the patch", async () => {
  test.skip(HW, FAKE_ONLY);
  const { page } = (running = await start({ ignoresPrograms: true }));
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  const lib = await openPatchLibrary(page);
  await lib.getByRole("group", { name: "Bank" }).getByRole("button", { name: "USER" }).click();
  await lib.locator(".wl-wave", { hasText: "USER 005" }).click();
  await expect(page.locator(".toast")).toContainText("ignores program changes");
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await expect(lib.locator(".wl-wave", { hasText: "USER 005" })).toContainText("Rich Dynapad");
  expect(await page.evaluate(() => localStorage.getItem("jv2080.learntNames"))).toBeNull();
});

test("a new EFX type goes to the JV with its start values", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  const type = 15; // STEP-FLANGER
  await page.locator(".efx .pick-title").first().click();
  await page.locator(`.ch-fx[data-type="${type}"]`).click();
  await expect(page.locator(".efx .pick-title").first()).toHaveText(/STEP-FLANGER/);
  await expect.poll(async () => getParam(await readJv(page), param("efxType"))).toBe(type);
  const common = (await readJv(page))[0]!;
  for (const p of EFX_TYPES[type]!.params) expect(common[efxParamOffset(p.slot)], p.name).toBe(efxStartValue(p));
  await page.keyboard.press("ControlOrMeta+z"); // the type and its values are one step
  await expect.poll(async () => getParam(await readJv(page), param("efxType"))).toBe(getParam(PATCHES.jv, param("efxType")));
});

test("a JV that doesn't answer is reported", async () => {
  test.skip(HW, FAKE_ONLY);
  const { page } = (running = await start({ silent: true }));
  await expect(page.locator(".read-failed")).toHaveText("NO REPLY FROM THE JV", { timeout: 10_000 });
  await expect(page.locator(".empty")).toContainText("No reply from the JV");
});

test("the controllers: a destination for tone 1 and an EFX source go to the JV", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await page.getByRole("button", { name: "Controllers" }).click();
  const pop = page.locator(".popover");
  await pop.getByRole("button", { name: "CTRL 2" }).click();
  await pop.locator(".ct-col").first().locator("select").first().selectOption({ label: "CUT" });
  await expect.poll(async () => getParam(await readJv(page), param("ctrl2Dest1"), 0)).toBe(2);
  await pop.getByRole("button", { name: "EFX", exact: true }).click();
  await pop.locator(".ct-efx select").first().selectOption({ label: "AFTERTOUCH" });
  await expect.poll(async () => getParam(await readJv(page), param("efxCtrlSource1"))).toBe(10);
});

