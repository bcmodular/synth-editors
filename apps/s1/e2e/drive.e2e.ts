// The S-1's backup drive: IMPORT copies it into the backups folder and puts it in use; EJECT lets it go.
import { readdir } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { BACKUP_NAME, choosePatternOnS1, cutoffIn, expectKnob, finish, start, writeBackup, type S1App } from "./s1";

let t: S1App | undefined;
test.beforeEach(async () => { t = await start(); });
test.afterEach(async () => { await finish(t); t = undefined; });

test("the backup in use is listed", async () => {
  const { page } = t!;
  await expect(page.locator(".librow.sel")).toContainText(BACKUP_NAME);
  await expect(page.locator(".librow.sel")).toContainText("63 patterns");
});

test("a drive appearing can be imported and ejected", async () => {
  const { page, dirs } = t!;
  const importButton = page.getByRole("button", { name: "IMPORT" });
  await expect(importButton).toBeDisabled();

  const drive = path.join(dirs.volumes, "S-1");
  await writeBackup(path.join(drive, "BACKUP"), { offset: 1 });
  await expect(page.getByText("64 patterns")).toBeVisible();
  await importButton.click();

  await expect(page.locator(".librow")).toHaveCount(2);
  await expect(page.locator(".librow.sel")).not.toContainText(BACKUP_NAME);
  await expect(page.getByTestId("changes")).toContainText("64 patterns' sound");
  const backups = await readdir(path.join(dirs.library, "Backups"));
  const imported = backups.find((b) => b !== BACKUP_NAME)!;
  expect(await readdir(path.join(dirs.library, "Backups", imported))).toHaveLength(64);

  await choosePatternOnS1(page, 3);
  await expectKnob(page, "FREQ", String(cutoffIn(3, 1)), "backup");

  await page.getByRole("button", { name: "EJECT" }).click();
  await expect(page.getByText("not mounted")).toBeVisible();
});
