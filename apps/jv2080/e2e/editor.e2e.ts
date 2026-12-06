// The editor against the fake JV: reading its patch, edits and undo, the bank browser, a new EFX type's start values,
// and a JV that doesn't answer.
import { expect, test, type Locator } from "@playwright/test";
import { getParam, setParam } from "../src/core/patch";
import { EFX_TYPES, efxParamOffset, efxStartValue } from "../src/core/efx";
import { param } from "../src/core/paramValue";
import {
  FAKE_ONLY, HW, choosePatchOnJv, cutoffOf, expectJv, finish, knob, panelEdit, PATCHES, patchTitle, PATCH_CHANNEL, PRESET_PROGRAM, openPatchLibrary, programsChosen, readJv, relaunch, start,
  type JvApp,
} from "./jv";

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

test("the patch library: a category, a bank and a search narrow the list, a click chooses the patch on the JV and reads it in; undo goes back", async () => {
  test.skip(HW, FAKE_ONLY);
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  const lib = await openPatchLibrary(page);
  await expect(lib.locator(".wl-count")).toHaveText("768 patches");
  await lib.locator(".wl-cat", { hasText: "AC.PIANO" }).click();
  await lib.getByRole("group", { name: "Bank" }).getByRole("button", { name: "PR-A" }).click();
  await lib.getByRole("textbox", { name: "Search patches" }).fill("thang");
  await expect(lib.locator(".wl-wave")).toHaveCount(1);
  await lib.locator(".wl-wave", { hasText: "Piano Thang" }).click();
  await expect(patchTitle(page)).toHaveText("A PRESET");
  expect(await programsChosen(page)).toEqual([PRESET_PROGRAM]);
  const sent = await page.evaluate(() => (window as unknown as { __fakeJv: { sent: number[][] } }).__fakeJv.sent);
  expect(sent.find((m) => (m[0]! & 0xf0) === 0xc0)?.[0]).toBe(0xc0 | PATCH_CHANNEL);
  await expect(lib.locator(".wl-wave.on")).toHaveText(/Piano Thang/);
  await page.keyboard.press("Escape");
  await expect(lib).toHaveCount(0);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await expectJv(page, PATCHES.jv, "the patch from before the load");
});

test("USER patches show their factory names until a load reads back another, kept after a relaunch", async () => {
  test.skip(HW, FAKE_ONLY);
  let t = (running = await start());
  await expect(patchTitle(t.page)).toHaveText("ON THE JV");
  const user5 = (lib: Locator) => lib.locator(".wl-wave", { hasText: "USER 005" });
  let lib = await openPatchLibrary(t.page);
  await lib.getByRole("group", { name: "Bank" }).getByRole("button", { name: "USER" }).click();
  await expect(user5(lib)).toContainText("Rich Dynapad");
  await user5(lib).click(); // the fake ignores the bank: it plays "A PRESET"
  await expect(patchTitle(t.page)).toHaveText("A PRESET");
  await expect(user5(lib)).toContainText("A PRESET");
  t = running = await relaunch(t);
  lib = await openPatchLibrary(t.page);
  await expect(user5(lib)).toContainText("A PRESET");
  await expect(lib.locator(".wl-wave", { hasText: "USER 004" })).toContainText("Adrenaline");
});

test("the patch library keeps a patch in view when a load shows it belongs in another category", async () => {
  test.skip(HW, FAKE_ONLY);
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  const lib = await openPatchLibrary(page);
  await lib.locator(".wl-cat", { hasText: "AC.PIANO" }).click();
  await lib.getByRole("group", { name: "Bank" }).getByRole("button", { name: "PR-A" }).click();
  const thang = lib.locator(".wl-wave", { hasText: "PR-A 005" });
  await thang.click();
  await expect(patchTitle(page)).toHaveText("A PRESET");
  await expect(thang).toContainText("→ EL.PIANO"); // still listed under AC.PIANO, tagged
  await lib.locator(".wl-cat", { hasText: "EL.PIANO" }).click(); // a new filter files it where it belongs
  await expect(thang).toBeVisible();
  await expect(thang).not.toContainText("→");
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

test("an edit on the JV's panel shows in the editor", async () => {
  test.skip(HW, FAKE_ONLY);
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await panelEdit(page, { block: 2, offset: param("cutoff").offset, bytes: [33] }); // tone 2's cutoff
  await expect(knob(page, "CUTOFF", 1)).toHaveAttribute("aria-valuenow", "33");
  await expect(knob(page, "CUTOFF", 0)).toHaveAttribute("aria-valuenow", String(cutoffOf(PATCHES.jv)));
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

test("a patch chosen on the JV's panel is read in; undo goes back", async () => {
  test.skip(HW, FAKE_ONLY);
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await choosePatchOnJv(page, PRESET_PROGRAM);
  await expect(patchTitle(page)).toHaveText("A PRESET");
  await expect(page.getByRole("button", { name: "UNDO" })).toHaveAttribute("title", /Patch chosen on the JV/);
  await page.keyboard.press("ControlOrMeta+z");
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await expectJv(page, PATCHES.jv, "the patch from before");
});
