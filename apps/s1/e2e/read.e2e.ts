// Reading the S-1 (build step 1): the backup in use, CCs and program changes heard from the S-1, and choosing a
// pattern from the app.
import { expect, test } from "@playwright/test";
import { choosePatternOnS1, count, cutoffIn, expectKnob, finish, patternShown, sentToS1, start, turnKnob, type S1App } from "./s1";

let t: S1App | undefined;
test.beforeEach(async () => { t = await start(); });
test.afterEach(async () => { await finish(t); t = undefined; });

test("a pattern chosen on the S-1 shows its backup", async () => {
  const { page } = t!;
  await expect(patternShown(page)).toHaveText("?");
  await choosePatternOnS1(page, 3);
  await expect(patternShown(page)).toHaveText("1-04");
  await expectKnob(page, "FREQ", String(cutoffIn(3)), "backup");
  await expect(page.locator('[data-param="REVERB_TYPE"]')).toHaveAttribute("data-source", "readonly");
  await expect(count(page, "live")).toHaveText("0");
});

test("a pattern missing from the backup is unknown", async () => {
  const { page } = t!;
  await choosePatternOnS1(page, 5);
  await expect(patternShown(page)).toHaveText("1-06");
  await expectKnob(page, "FREQ", "unknown", "unknown");
  await expect(count(page, "backup")).toHaveText("0");
});

test("a CC from the S-1 makes a value live, and it stays with its pattern", async () => {
  const { page } = t!;
  await choosePatternOnS1(page, 3);
  await turnKnob(page, 74, 64);
  await expectKnob(page, "FREQ", "129", "live");
  await expect(count(page, "live")).toHaveText("1");
  await expect(page.locator(".slot").nth(3)).toHaveClass(/modified/);

  await choosePatternOnS1(page, 4);
  await expectKnob(page, "FREQ", String(cutoffIn(4)), "backup");
  await choosePatternOnS1(page, 3);
  await expectKnob(page, "FREQ", "129", "live");
});

test("CCs heard before the pattern is known are kept apart", async () => {
  const { page } = t!;
  await turnKnob(page, 74, 127);
  await expectKnob(page, "FREQ", "255", "live");
  await choosePatternOnS1(page, 2);
  await expectKnob(page, "FREQ", String(cutoffIn(2)), "backup");
});

test("clicking a pattern sends a program change on the PC channel", async () => {
  const { page } = t!;
  await sentToS1(page);
  await page.locator(".slot").nth(17).click();
  await expect(patternShown(page)).toHaveText("2-02");
  await expect.poll(() => sentToS1(page)).toContainEqual([0xcf, 17]);
  await expectKnob(page, "FREQ", String(cutoffIn(17)), "backup");
});

test("the S-1 switched off and on loses what was heard", async () => {
  const { page } = t!;
  await choosePatternOnS1(page, 3);
  await turnKnob(page, 74, 64);
  await expectKnob(page, "FREQ", "129", "live");
  await page.evaluate(() => (window as unknown as { __fakeS1: { unplug(): void } }).__fakeS1.unplug());
  await page.evaluate(() => (window as unknown as { __fakeS1: { plug(): void } }).__fakeS1.plug());
  await expect(patternShown(page)).toHaveText("?");
  await choosePatternOnS1(page, 3);
  await expectKnob(page, "FREQ", String(cutoffIn(3)), "backup");
});
