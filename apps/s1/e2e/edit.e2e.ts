// Editing from the app (build step 2): knobs and switches send their CCs on the synth channel, undo and redo send
// the values back, SEND ALL sends a whole tone, paced.
import { expect, test } from "@playwright/test";
import { choosePatternOnS1, count, cutoffIn, expectKnob, finish, knob, sendTimes, sentToS1, start, type S1App } from "./s1";

let t: S1App | undefined;
test.beforeEach(async () => {
  t = await start();
  await choosePatternOnS1(t.page, 3);
  await sentToS1(t.page);
});
test.afterEach(async () => { await finish(t); t = undefined; });

const CC = 0xb2; // channel 3

test("a knob sends its CC and makes the value live", async () => {
  const { page } = t!;
  await knob(page, "FREQ").dblclick(); // back to its default, 0
  await expectKnob(page, "FREQ", "0", "live");
  await expect.poll(() => sentToS1(page)).toContainEqual([CC, 74, 0]);
  await expect(page.locator(".slot").nth(3)).toHaveClass(/modified/);
});

test("dragging a knob sends its CC", async () => {
  const { page } = t!;
  const box = (await knob(page, "RESO").boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 3);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y - 40, { steps: 5 });
  await page.mouse.up();
  await expect(knob(page, "RESO")).toHaveAttribute("data-source", "live");
  const sent = await sentToS1(page);
  expect(sent.length).toBeGreaterThan(0);
  expect(sent.every((m) => m[0] === CC && m[1] === 71)).toBe(true);
});

test("a switch sends its option", async () => {
  const { page } = t!;
  await page.locator('[data-param="LFO_WAVE_FORM"]').getByRole("button", { name: "TRI" }).click();
  await expect(page.locator('[data-param="LFO_WAVE_FORM"]')).toHaveAttribute("data-source", "live");
  await expect.poll(() => sentToS1(page)).toContainEqual([CC, 12, 2]);
});

test("a parameter with no CC can't be changed", async () => {
  const { page } = t!;
  await expect(page.locator('[data-param="REVERB_TYPE"]').getByRole("button")).toHaveCount(0);
});

test("undo and redo send the values back, for the playing pattern only", async () => {
  const { page } = t!;
  await knob(page, "FREQ").dblclick();
  await expect.poll(() => sentToS1(page)).toContainEqual([CC, 74, 0]);

  await page.keyboard.press("Meta+z");
  await expectKnob(page, "FREQ", String(cutoffIn(3)), "live");
  await expect.poll(() => sentToS1(page)).toContainEqual([CC, 74, 4]); // 9 as a CC
  await page.getByRole("button", { name: "REDO" }).click();
  await expectKnob(page, "FREQ", "0", "live");

  await choosePatternOnS1(page, 4);
  await expect(page.getByRole("button", { name: "UNDO" })).toBeDisabled();
  await choosePatternOnS1(page, 3);
  await expect(page.getByRole("button", { name: "UNDO" })).toBeEnabled();
});

test("SEND ALL sends every known value with a CC, paced", async () => {
  const { page } = t!;
  const backup = Number(await count(page, "backup").textContent());
  await page.getByRole("button", { name: "SEND ALL" }).click();
  await expect(count(page, "backup")).toHaveText("0");
  await expect(count(page, "live")).toHaveText(String(backup));
  await expect.poll(async () => (await sendTimes(page)).length).toBe(backup);
  const times = await sendTimes(page);
  expect(times.slice(1).every((at, i) => at - times[i]! >= 2.9)).toBe(true);
});
