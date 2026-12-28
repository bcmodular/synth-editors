// The Performance tab against the fake JV: the JV's mode follows the tab, the performance goes to the temporary
// performance, and each control sends its bytes. Fake only: on the real JV this changes its mode.
import { existsSync } from "node:fs";
import { readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { patchName } from "../src/core/patch";
import { patchToBytes } from "../src/core/patchSet";
import { performanceFromJson } from "../src/core/performanceFile";
import { FAKE_ONLY, HW, finish, PATCHES, patchTitle, readFake, relaunch, start, takeSent, type JvApp } from "./jv";
import { addrToInt } from "../src/core/sysex";

let running: JvApp | undefined;
test.beforeEach(() => test.skip(HW, FAKE_ONLY));
test.afterEach(async () => finish(running));

const tab = (page: Page, name: string) => page.getByRole("tab", { name });
const part = (page: Page, name: string) => page.getByRole("group", { name, exact: true });
const partBlock = (page: Page, n: number) => readFake(page, [1, 0, 0x10 + n - 1, 0], 0x1a);
const patchNameOf = (patch: Parameters<typeof patchName>[0]) => patchName(patch).padEnd(12);
const text = (bytes: number[]) => String.fromCharCode(...bytes);
const soundMode = async (page: Page) => (await readFake(page, [0, 0, 0, 0], 1))[0];

async function openPerformance(page: Page) {
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await tab(page, "PERFORMANCE").click();
  await expect(page.locator(".pf-note")).toContainText("The JV is in Performance mode");
}

test("the tab puts the JV in Performance mode and sends the performance; going back returns it to Patch mode", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  expect(await soundMode(page)).toBe(0);
  expect(text(await readFake(page, [1, 0, 0, 0], 12))).toBe("PERFORM 1   ");
  expect(await readFake(page, [1, 0, 0, 0x42], 2)).toEqual([14, 15]); // EFX B and C from parts 15 and 16
  expect((await partBlock(page, 6)).slice(0, 7)).toEqual([1, 5, 0, 3, 0, 0, 100]); // on, channel 6, PR-A 001
  expect((await partBlock(page, 10)).slice(0, 6)).toEqual([1, 9, 0, 3, 0, 0]);
  for (const other of [1, 5, 11, 16]) expect((await partBlock(page, other))[0]).toBe(0);

  await takeSent(page);
  await tab(page, "PATCH").click();
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await expect.poll(() => soundMode(page)).toBe(1);
  await expect.poll(async () => (await takeSent(page)).some((m) => m[4] === 0x12 && m[5] === 3)).toBe(true);
});

test("a part's level, route, mute and solo go to the JV", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  const p7 = part(page, "PART 7");
  await p7.getByRole("slider", { name: "LEVEL" }).hover();
  await page.mouse.wheel(0, 100); // one notch down
  await expect.poll(async () => (await partBlock(page, 7))[6]).toBe(99);

  await p7.getByRole("group", { name: "Output" }).getByRole("button", { name: "C", exact: true }).click();
  await expect.poll(async () => { const b = await partBlock(page, 7); return [b[0x0a], b[0x19]]; }).toEqual([1, 2]);
  await expect(page.getByRole("group", { name: "EFX C" })).toContainText("1 part");

  await p7.getByRole("button", { name: "MUTE" }).click();
  await expect.poll(async () => (await partBlock(page, 7))[0]).toBe(0);
  await p7.getByRole("button", { name: "MUTE" }).click();

  await part(page, "PART 8").getByRole("button", { name: "SOLO" }).click();
  await expect.poll(async () => Promise.all([6, 7, 8, 9, 10].map(async (n) => (await partBlock(page, n))[0]))).toEqual([0, 0, 1, 0, 0]);
  await part(page, "PART 8").getByRole("button", { name: "SOLO" }).click();
  await expect.poll(async () => Promise.all([6, 7, 8, 9, 10].map(async (n) => (await partBlock(page, n))[0]))).toEqual([1, 1, 1, 1, 1]);
});

test("a part takes a JV patch from the patch library, a rhythm set, or the patch from the editor sent whole", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  await part(page, "PART 6").locator(".pf-sound").click();
  const library = page.getByRole("dialog", { name: "JV PATCHES" });
  await library.getByLabel("Search patches").fill("Temple of JV");
  await library.locator(".wl-wave", { hasText: "PR-E" }).dblclick();
  await expect(part(page, "PART 6").locator(".pf-sound")).toContainText("Temple of JV");
  const number = (await partBlock(page, 6)).slice(2, 6);
  expect(number.slice(0, 2)).toEqual([0, 7]); // PR-E

  await part(page, "DRUMS 10").getByLabel("Rhythm set").selectOption({ label: "PowerRaveSet" });
  await expect.poll(async () => (await partBlock(page, 10)).slice(2, 6)).toEqual([0, 7, 0, 1]);

  await part(page, "PART 9").getByRole("button", { name: "FROM EDITOR" }).click();
  await expect(part(page, "PART 9").locator(".pf-sound")).toContainText("ON THE JV");
  await expect.poll(async () => text(await readFake(page, [2, 8, 0, 0], 12)), { timeout: 5000 }).toBe("ON THE JV   ");
  await expect.poll(() => readFake(page, [2, 8, 0x16, 0], 129), { timeout: 5000 }).toEqual([...PATCHES.jv[4]!]);
  expect(await readFake(page, [2, 8, 0x10, 0], 129)).toEqual([...PATCHES.jv[1]!]);
  expect(text(await readFake(page, [3, 0, 0, 0], 12))).toBe("ON THE JV   "); // the patch editor's patch is untouched
});

test("bus A's effect goes to Performance Common, bus B's to part 15's patch; chorus and reverb to Common", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  const busA = page.getByRole("group", { name: "EFX A" });
  await busA.getByRole("slider", { name: "LEVEL" }).hover();
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await readFake(page, [1, 0, 0, 0x1b], 1))[0]).toBe(126);

  const busB = page.getByRole("group", { name: "EFX B" });
  await busB.getByRole("button", { name: "D2" }).click();
  await expect.poll(async () => (await readFake(page, [2, 14, 0, 0x19], 1))[0]).toBe(2);
  expect((await readFake(page, [1, 0, 0, 0x1a], 1))[0]).toBe(0); // bus A's output is as it was

  await page.locator(".strip.pf-ret").getByRole("slider", { name: "REVERB" }).hover();
  const reverbLevel = (await readFake(page, [1, 0, 0, 0x29], 1))[0]!;
  await page.mouse.wheel(0, 100);
  await expect.poll(async () => (await readFake(page, [1, 0, 0, 0x29], 1))[0]).toBe(reverbLevel - 1);
});

const dialog = (page: Page) => page.locator(".dialog");
const side = (page: Page) => page.locator(".side .pflist");

async function saveAs(page: Page, name: string) {
  await side(page).getByRole("button", { name: "SAVE AS…" }).click();
  await dialog(page).locator("input").fill(name);
  await dialog(page).getByRole("button", { name: "SAVE" }).click();
}

test("a performance is a .jvperf file in the library: save as, edit, save, open another, and it is still the one open after a relaunch", async () => {
  let t = (running = await start());
  let { page } = t;
  await openPerformance(page);
  await expect(side(page).locator(".setline .v")).toHaveText("Unsaved performance");
  await page.locator(".pf-head .name-btn").click();
  await page.getByLabel("Performance name").fill("LIVE SET");
  await page.keyboard.press("Enter");
  await expect.poll(async () => text(await readFake(page, [1, 0, 0, 0], 12))).toBe("LIVE SET    ");
  await expect(side(page).locator(".setline .v")).toHaveText("Unsaved performance ●");

  await saveAs(page, "Gig");
  await expect.poll(() => existsSync(path.join(t.library, "Gig.jvperf"))).toBe(true);
  expect(performanceFromJson(await readFile(path.join(t.library, "Gig.jvperf"), "utf8"))?.name).toBe("LIVE SET");
  await expect(side(page).locator(".setline .v")).toHaveText("Gig");
  await expect(side(page).getByRole("listitem", { name: "Gig" })).toHaveClass(/on/);

  await part(page, "PART 6").getByRole("button", { name: "MUTE" }).click();
  await expect(side(page).locator(".setline .v")).toHaveText("Gig ●");
  await side(page).getByRole("button", { name: "SAVE", exact: true }).click();
  await expect(side(page).locator(".setline .v")).toHaveText("Gig");

  // NEW with nothing unsaved asks nothing; the one just made is the one that is open.
  await side(page).getByRole("button", { name: "NEW" }).click();
  await expect(page.locator(".pf-head .name-btn")).toHaveText("PERFORM 1");
  await expect.poll(async () => text(await readFake(page, [1, 0, 0, 0], 12))).toBe("PERFORM 1   ");
  await side(page).getByRole("listitem", { name: "Gig" }).click();
  await expect(page.locator(".pf-head .name-btn")).toHaveText("LIVE SET");
  await expect.poll(async () => text(await readFake(page, [1, 0, 0, 0], 12))).toBe("LIVE SET    ");
  await page.waitForTimeout(500);

  t = running = await relaunch(t);
  page = t.page;
  await openPerformance(page);
  await expect(page.locator(".pf-head .name-btn")).toHaveText("LIVE SET");
  await expect(side(page).locator(".setline .v")).toHaveText("Gig");
});

test("opening or starting a performance with unsaved changes asks first", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  await saveAs(page, "Kept");
  await part(page, "PART 7").getByRole("button", { name: "MUTE" }).click();
  await expect(side(page).locator(".setline .v")).toHaveText("Kept ●");
  await side(page).getByRole("button", { name: "NEW" }).click();
  await expect(dialog(page)).toContainText("The performance has unsaved changes.");
  await dialog(page).getByRole("button", { name: "CANCEL" }).click();
  await expect(side(page).locator(".setline .v")).toHaveText("Kept ●");
  await side(page).getByRole("button", { name: "NEW" }).click();
  await dialog(page).getByRole("button", { name: "DISCARD" }).click();
  await expect(side(page).locator(".setline .v")).toHaveText("Unsaved performance");
  await side(page).getByRole("listitem", { name: "Kept" }).click();
  expect((await partBlock(page, 7))[0]).toBe(1); // the saved one has part 7 on
});

const libraryRow = (page: Page, name: string) => page.locator(".librow.patch", { hasText: name });

test("a library patch goes to the selected part on a double-click, and to a part it is dragged on; with no part selected it says so", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  await libraryRow(page, "Audition").dblclick();
  await expect(page.locator(".toast")).toContainText("Click a part's name");

  await part(page, "PART 7").getByRole("button", { name: "PART 7" }).click();
  await expect(part(page, "PART 7")).toHaveClass(/selected/);
  await libraryRow(page, "Audition").dblclick();
  await expect(part(page, "PART 7").locator(".pf-sound")).toContainText("Audition");
  await expect.poll(async () => text(await readFake(page, [2, 6, 0, 0], 12)), { timeout: 5000 }).toBe(patchNameOf(PATCHES.file));

  await libraryRow(page, "Audition").dragTo(part(page, "PART 9").locator(".pf-sound"));
  await expect(part(page, "PART 9").locator(".pf-sound")).toContainText("Audition");
});

test("selecting a part opens its patch in the Patch tab for editing", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  await part(page, "PART 7").getByRole("button", { name: "PART 7" }).click();
  await libraryRow(page, "Audition").dblclick();
  await part(page, "PART 9").getByRole("button", { name: "PART 9" }).click();
  await part(page, "PART 7").getByRole("button", { name: "PART 7" }).click();
  await tab(page, "PATCH").click();
  await expect(page.locator("button.name-btn")).toHaveText(patchNameOf(PATCHES.file).trim());
});

test("selecting a part that plays a JV patch reads it from the JV into the Patch tab", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  // what part 6 is playing, as the JV holds it in the part's temporary patch (its name is enough to tell)
  await page.evaluate(([at, bytes]) =>
    (window as unknown as { __fakeJv: { store(at: number, b: number[]): void } }).__fakeJv.store(at, bytes),
  [addrToInt([2, 5, 0, 0]), [...patchNameOf(PATCHES.b)].map((c) => c.charCodeAt(0))] as const);
  await part(page, "PART 6").getByRole("button", { name: "PART 6" }).click();
  await tab(page, "PATCH").click();
  await expect(page.locator("button.name-btn")).toHaveText(patchNameOf(PATCHES.b).trim());
});

test("the patch chooser's SET tab takes a slot of the open set", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  await page.locator(".librow.set", { hasText: "Test set" }).dblclick();
  await part(page, "PART 8").locator(".pf-sound").click();
  await page.getByRole("tab", { name: "SET" }).click();
  const set = page.getByRole("dialog", { name: "PATCH SET" });
  await expect(set.locator(".wl-wave")).toHaveCount(3);
  await set.locator(".wl-wave", { hasText: "B" }).first().dblclick();
  await expect(part(page, "PART 8").locator(".pf-sound")).toContainText("B");
  await expect.poll(async () => text(await readFake(page, [2, 7, 0, 0], 12)), { timeout: 5000 }).toBe(patchNameOf(PATCHES.b));
});

test("a part offers UPDATE when the library's patch it was copied from has changed, and takes the new one", async () => {
  const t = (running = await start());
  const { page } = t;
  await openPerformance(page);
  await part(page, "PART 6").getByRole("button", { name: "PART 6" }).click();
  await libraryRow(page, "Audition").dblclick();
  await expect(part(page, "PART 6").locator(".pf-sound")).toContainText("Audition");
  await expect(part(page, "PART 6").getByRole("button", { name: "UPDATE" })).toHaveCount(0);

  await writeFile(path.join(t.library, "Audition.syx"), patchToBytes(PATCHES.c));
  await part(page, "PART 6").getByRole("button", { name: "UPDATE" }).click();
  await expect.poll(async () => text(await readFake(page, [2, 5, 0, 0], 12)), { timeout: 5000 }).toBe(patchNameOf(PATCHES.c));
  await expect(part(page, "PART 6").getByRole("button", { name: "UPDATE" })).toHaveCount(0);
});

test("the desk's (i) explains the routing with a live drawing that follows the part's output", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  await page.getByRole("button", { name: "About the performance desk" }).click();
  const help = page.getByRole("dialog", { name: "About the performance desk" });
  await expect(help).toContainText("Where the part's sound goes");
  const paths = help.locator("svg.flow .fl-edge");
  const dry = await paths.count();
  // The copy of the desk beside it works: part 7 to EFX A changes the drawing.
  await page.locator(".info-side").getByRole("group", { name: "PART 7" }).getByRole("button", { name: "A", exact: true }).click();
  await expect(help.locator("svg.flow")).toContainText("EFX A");
  expect(await paths.count()).not.toBe(0);
  expect(dry).toBeGreaterThan(0);
  await page.keyboard.press("Escape");
  await expect(help).toHaveCount(0);
  expect((await partBlock(page, 7))[10]).toBe(1); // part 7's Output Assign is EFX
});

test("the buses' and the returns' (i) open their help beside a copy of those strips", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  await page.locator(".pf-fx-bus").getByRole("button", { name: "About the EFX buses" }).click();
  await expect(page.getByRole("dialog", { name: "About the EFX buses" })).toContainText("EFX B and C are carried");
  await expect(page.locator(".info-side").getByRole("group", { name: "EFX B" })).toBeVisible();
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "About the chorus and reverb returns" }).click();
  await expect(page.getByRole("dialog", { name: "About the chorus and reverb" })).toContainText("one chorus and one reverb");
});

// The JV's mode changed on its own panel (the fake sends the change, as for any panel edit).
const panelMode = (page: Page, mode: number) =>
  page.evaluate((m) => (window as unknown as { __fakeJv: { panel(at: number, b: number[]): void } }).__fakeJv.panel(0, [m]), mode);
const modeStrip = (page: Page) => page.locator(".mode-strip");
const undo = (page: Page) => page.locator(".top").getByRole("button", { name: "UNDO" });
const redo = (page: Page) => page.locator(".top").getByRole("button", { name: "REDO" });

test("undo and redo on the Performance tab act on the performance, and the JV follows", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  await expect(undo(page)).toBeDisabled();
  const p7 = part(page, "PART 7");
  await p7.getByRole("group", { name: "Output" }).getByRole("button", { name: "B", exact: true }).click();
  await expect.poll(async () => (await partBlock(page, 7))[0x19]).toBe(1);
  await p7.getByRole("button", { name: "MUTE" }).click();
  await expect.poll(async () => (await partBlock(page, 7))[0]).toBe(0);
  await expect(undo(page)).toHaveAttribute("title", "Undo part 7 (⌘Z)");

  await page.keyboard.press("ControlOrMeta+z"); // the mute
  await expect.poll(async () => (await partBlock(page, 7))[0]).toBe(1);
  expect((await partBlock(page, 7))[0x19]).toBe(1);
  await undo(page).click(); // the route
  await expect(page.getByRole("group", { name: "EFX B" })).toContainText("nothing routed here");
  await expect.poll(async () => (await partBlock(page, 7))[0x19]).toBe(0);
  await expect(undo(page)).toBeDisabled();

  await page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(page.getByRole("group", { name: "EFX B" })).toContainText("1 part");
  await expect.poll(async () => (await partBlock(page, 7))[0x19]).toBe(1);
  await redo(page).click();
  await expect.poll(async () => (await partBlock(page, 7))[0]).toBe(0);
  await expect(redo(page)).toBeDisabled();
});

test("a part's strip takes the colour of the bus or output it feeds", async () => {
  const { page } = (running = await start());
  await openPerformance(page);
  const p6 = part(page, "PART 6");
  const colour = () => p6.evaluate((el) => (el as HTMLElement).style.getPropertyValue("--sc"));
  const busColour = (name: string) =>
    page.getByRole("group", { name, exact: true }).evaluate((el) => (el as HTMLElement).style.getPropertyValue("--sc"));
  const dry = await colour();
  await p6.getByRole("group", { name: "Output" }).getByRole("button", { name: "C", exact: true }).click();
  expect(await colour()).toBe(await busColour("EFX C"));
  expect(await colour()).not.toBe(dry);
});

test("the JV's mode changed on its panel shows a strip; performance edits wait until it is switched back", async () => {
  const { page } = (running = await start());
  await expect(modeStrip(page)).toHaveCount(0);
  await openPerformance(page);
  await expect(modeStrip(page)).toHaveCount(0);

  await panelMode(page, 1);
  await expect(modeStrip(page)).toContainText("The JV is in Patch mode");
  await part(page, "PART 7").getByRole("button", { name: "MUTE" }).click();
  await page.waitForTimeout(300);
  expect((await partBlock(page, 7))[0]).toBe(1); // not sent

  await modeStrip(page).getByRole("button", { name: "SWITCH TO PERFORMANCE MODE" }).click();
  await expect(modeStrip(page)).toHaveCount(0);
  expect(await soundMode(page)).toBe(0);
  await expect.poll(async () => (await partBlock(page, 7))[0]).toBe(0); // the whole performance went, with the mute
});

test("the JV found in Performance mode on the Patch tab shows a strip that puts it back in Patch mode", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await panelMode(page, 0);
  await expect(modeStrip(page)).toContainText("The JV is in Performance mode");
  await takeSent(page);
  await modeStrip(page).getByRole("button", { name: "SWITCH TO PATCH MODE" }).click();
  await expect(modeStrip(page)).toHaveCount(0);
  expect(await soundMode(page)).toBe(1);
  await expect.poll(async () => (await takeSent(page)).some((m) => m[4] === 0x12 && m[5] === 3)).toBe(true); // the patch again
});
