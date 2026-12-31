// Reading the S-1 (build step 1): the backup in use, CCs and program changes heard from the S-1, and choosing a
// pattern from the app.
import { expect, test } from "@playwright/test";
import { cutoffIn, expectKnob, finish, patternShown, sentToS1, start, type S1App } from "./s1";

let t: S1App | undefined;
test.beforeEach(async () => { t = await start(); });
test.afterEach(async () => { await finish(t); t = undefined; });

test("clicking a pattern sends a program change on the PC channel", async () => {
  const { page } = t!;
  await sentToS1(page);
  await page.locator(".slot").nth(17).click();
  await expect(patternShown(page)).toHaveText("2-02");
  await expect.poll(() => sentToS1(page)).toContainEqual([0xcf, 17]);
  await expectKnob(page, "FREQ", String(cutoffIn(17)), "backup");
});

