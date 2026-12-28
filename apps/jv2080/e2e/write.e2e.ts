// Writing to the JV's USER memory, against the fake JV only: these never run on the real one. The backup before the
// first write, a write and its read-back, the marks, the original put back, and a slot that changed on the JV.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { getParam, patchName, setPatchName } from "../src/core/patch";
import { PATCH_CATEGORIES } from "../src/core/paramsMore";
import { param } from "../src/core/paramValue";
import { decodeBank } from "../src/core/userBank";
import {
  FAKE_ONLY, HW, finish, openPatchLibrary, PATCHES, patchTitle, protectUser, readUserSlot, relaunch, start, storeOnJv,
  takeSent, type JvApp,
} from "./jv";

let running: JvApp | undefined;
test.beforeEach(() => test.skip(HW, FAKE_ONLY));
test.afterEach(async () => finish(running));

const backups = (t: JvApp) => path.join(t.profile, "USER backups");
const dialog = (page: Page) => page.locator(".dialog");
const toast = (page: Page) => page.locator(".toast");
const writePanel = (page: Page) => page.getByRole("dialog", { name: "WRITE TO USER" });
const slotButton = (page: Page, name: string) => writePanel(page).locator(".wl-wave", { hasText: name });

// WRITE, with the backup the first time.
async function openWrite(page: Page, first = true) {
  await page.locator(".top").getByRole("button", { name: "WRITE", exact: true }).click();
  if (first) {
    await expect(dialog(page)).toContainText("Back up the USER bank first");
    await dialog(page).getByRole("button", { name: "BACK UP" }).click();
  }
  await expect(writePanel(page)).toBeVisible({ timeout: 20_000 });
}

async function writeTo(page: Page, slotName: string, name?: string) {
  if (name !== undefined) await writePanel(page).getByLabel("Name to write").fill(name);
  await slotButton(page, slotName).click();
  await dialog(page).getByRole("button", { name: "WRITE" }).click();
}

test("the first WRITE backs up all 128 USER patches without writing anything, and keeps them as the original", async () => {
  const t = (running = await start());
  const { page } = t;
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await takeSent(page);
  await openWrite(page);
  const sent = await takeSent(page);
  expect(sent.filter((m) => m[4] === 0x11 && m[5] === 0x11)).toHaveLength(128 * 5);
  expect(sent.filter((m) => m[4] === 0x12)).toHaveLength(0);
  const original = decodeBank(await readFile(path.join(backups(t), "USER original.syx")));
  const names = Array.from({ length: 128 }, (_, i) => `USER ${String(i + 1).padStart(3, "0")}`);
  expect(original.map((p) => p && patchName(p))).toEqual(names);
  await expect(slotButton(page, "USER 017").first()).toContainText("ORIGINAL");
});

test("cancelling the backup writes nothing and opens nothing", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await page.locator(".top").getByRole("button", { name: "WRITE", exact: true }).click();
  await dialog(page).getByRole("button", { name: "CANCEL" }).click();
  await expect(writePanel(page)).toHaveCount(0);
});

test("a write asks first, lands in the slot under the name given, renames the patch and marks the slot; the mark survives a relaunch", async () => {
  let t = (running = await start());
  let { page } = t;
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await openWrite(page);
  await writePanel(page).getByLabel("Name to write").fill("MY PATCH");
  await slotButton(page, "USER 017").first().click();
  await expect(dialog(page)).toContainText("Replace USER 017 USER 017?");
  await dialog(page).getByRole("button", { name: "CANCEL" }).click();
  expect(patchName(await readUserSlot(page, 17))).toBe("USER 017");

  await writeTo(page, "USER 017", "MY PATCH");
  await expect(toast(page)).toHaveText("Written to USER 017.");
  expect(await readUserSlot(page, 17)).toEqual(setPatchName(PATCHES.jv, "MY PATCH"));
  expect(patchName(await readUserSlot(page, 16))).toBe("USER 016");
  expect(patchName(await readUserSlot(page, 18))).toBe("USER 018");
  await expect(slotButton(page, "MY PATCH")).toContainText("WRITTEN");
  await page.keyboard.press("Escape");
  await expect(patchTitle(page)).toHaveText("MY PATCH");

  t = running = await relaunch(t);
  page = t.page;
  const library = await openPatchLibrary(page);
  await library.getByRole("group", { name: "Bank" }).getByRole("button", { name: "USER" }).click();
  await expect(library.locator(".wl-wave", { hasText: "MY PATCH" })).toContainText("WRITTEN");
  await page.keyboard.press("Escape");
  await openWrite(page, false); // the backup is there: no question, no second read
});

test("Restore original puts the first backup's patch back in the slot", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await openWrite(page);
  await writeTo(page, "USER 003", "TEMPORARY");
  await expect(toast(page)).toHaveText("Written to USER 003.");
  await slotButton(page, "TEMPORARY").click({ button: "right" });
  await page.locator(".ctxmenu").getByRole("button", { name: "Restore original…" }).click();
  await dialog(page).getByRole("button", { name: "RESTORE" }).click();
  await expect(toast(page)).toHaveText("USER 003 is the original again.");
  expect(patchName(await readUserSlot(page, 3))).toBe("USER 003");
  await expect(slotButton(page, "USER 003").first()).toContainText("ORIGINAL");
});

test("a slot stored from the JV's panel since the backup is kept as a file before it is replaced", async () => {
  const t = (running = await start());
  const { page } = t;
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await openWrite(page);
  await storeOnJv(page, 9, setPatchName(PATCHES.b, "PANEL STORE"));
  await writeTo(page, "USER 009", "OVER IT");
  await expect(toast(page)).toContainText("had changed on the JV");
  expect(patchName(await readUserSlot(page, 9))).toBe("OVER IT");
  const kept = (await readdir(backups(t))).find((f) => f.startsWith("USER 009 before"));
  expect(kept).toBeTruthy();
  expect(patchName(decodeBank(await readFile(path.join(backups(t), kept!)))[8]!)).toBe("PANEL STORE");
});

test("a write that doesn't read back is reported, and the slot isn't marked written", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await openWrite(page);
  await protectUser(page, true);
  await writeTo(page, "USER 020", "NOT STORED");
  await expect(toast(page)).toContainText("didn't read back as written");
  await expect(slotButton(page, "USER 020").first()).toContainText("ORIGINAL");
});

test("the category chosen is written with the patch and files the slot under it", async () => {
  const { page } = (running = await start());
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await openWrite(page);
  const chosen = PATCH_CATEGORIES.indexOf("EL.PIANO");
  await writePanel(page).getByLabel("Category to write").selectOption({ label: "EL.PIANO" });
  await writeTo(page, "USER 030", "KEYS");
  await expect(toast(page)).toHaveText("Written to USER 030.");
  const written = await readUserSlot(page, 30);
  expect(patchName(written)).toBe("KEYS");
  expect(getParam(written, param("patchCategory"))).toBe(chosen);
  await writePanel(page).getByRole("button", { name: /EL\.PIANO/ }).first().click();
  await expect(slotButton(page, "KEYS")).toBeVisible();
});

test("BACK UP AGAIN reads the bank once more: a slot stored on the JV's panel shows its new name, and a dated copy is kept", async () => {
  const t = (running = await start());
  const { page } = t;
  await expect(patchTitle(page)).toHaveText("ON THE JV");
  await openWrite(page);
  await storeOnJv(page, 9, setPatchName(PATCHES.b, "PANEL STORE"));
  await expect(slotButton(page, "PANEL STORE")).toHaveCount(0);
  await writePanel(page).getByRole("button", { name: "BACK UP AGAIN" }).click();
  await expect(toast(page)).toContainText("backed up again", { timeout: 20_000 });
  await expect(slotButton(page, "PANEL STORE")).toHaveCount(1);
  const files = await readdir(backups(t));
  expect(files).toContain("USER original.syx");
  expect(files.some((f) => /^USER \d/.test(f))).toBe(true); // the dated copy
});
