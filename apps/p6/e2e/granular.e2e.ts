// The granular side against the fake P-6: the patch goes out at launch, edits go out as CCs on the granular channel, slots store and recall, SEND
// ALL sends everything, and the session and set files survive.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { expectCc, finish, relaunch, sentToP6, start, type P6App } from "./p6";

let t: P6App | undefined;
test.afterEach(async () => finish(t));

const fader = (t: P6App, label: string) => t.page.getByRole("slider", { name: label, exact: true }).first();

async function wheelUp(t: P6App, label: string, notches: number) {
  await fader(t, label).hover();
  for (let i = 0; i < notches; i++) await t.page.mouse.wheel(0, -40);
}

test("an edit sends its CC on the granular channel", async () => {
  t = await start();
  await wheelUp(t, "GRAINS", 3); // default 64 → 67
  await expect(fader(t, "GRAINS")).toHaveAttribute("aria-valuenow", "67");
  await expectCc(t.page, 4, 21, 67);
  await t.page.getByRole("radiogroup", { name: "TYPE" }).getByRole("radio", { name: "LPF" }).click();
  await expectCc(t.page, 4, 12, 38); // the middle of LPF's band (2nd of 5)
  await t.page.getByLabel("Granular channel").selectOption("15");
  await wheelUp(t, "SPREAD", 2);
  await expectCc(t.page, 15, 25, 2);
});

test("the whole patch goes to the P-6 at launch, as last left", async () => {
  t = await start();
  const ccs = async () => new Set((await sentToP6(t!.page)).filter((m) => m[0] === 0xb3).map((m) => m[1]));
  await expect.poll(async () => (await ccs()).size).toBe(40); // every parameter, on channel 4
  await wheelUp(t, "SPREAD", 7);
  await expectCc(t.page, 4, 25, 7);
  t = await relaunch(t);
  await expectCc(t.page, 4, 25, 7); // sent without touching anything
  await expect.poll(async () => (await ccs()).size).toBe(40);
});

test("slots store and recall, and SEND ALL sends every parameter", async () => {
  t = await start();
  await wheelUp(t, "SPREAD", 10);
  await t.page.getByRole("button", { name: "Slot 1", exact: true }).click(); // store
  await expect(t.page.getByTestId("patch-name")).toHaveValue("Patch 1");
  await wheelUp(t, "SPREAD", 5);
  await expect(t.page.getByTestId("patch-name")).toHaveText("Edited");
  await expectCc(t.page, 4, 25, 15);
  await t.page.getByRole("button", { name: /^Slot 1: / }).click(); // recall
  await expectCc(t.page, 4, 25, 10);
  await expect(fader(t, "SPREAD")).toHaveAttribute("aria-valuenow", "10");

  const before = (await sentToP6(t.page)).length;
  await t.page.getByRole("button", { name: "SEND ALL" }).click();
  await expect.poll(async () => (await sentToP6(t!.page)).length - before).toBe(40);
});

test("the session comes back after a relaunch, and a set saves and opens", async () => {
  t = await start();
  await wheelUp(t, "SPREAD", 7);
  await t.page.getByRole("button", { name: "Slot 3", exact: true }).click();
  await t.page.getByTestId("patch-name").fill("Glass Cloud");
  await t.page.getByTestId("patch-name").press("Enter");
  t = await relaunch(t);
  await expect(t.page.getByRole("button", { name: "Slot 3: Glass Cloud" })).toBeVisible();
  await expect(fader(t, "SPREAD")).toHaveAttribute("aria-valuenow", "7");

  await t.page.getByRole("button", { name: "SAVE", exact: true }).first().click();
  await expect(t.page.getByTestId("set-name")).toHaveText("Untitled set");
  const saved = JSON.parse(await readFile(path.join(t.pick, "Untitled set.p6set"), "utf8"));
  expect(saved.slots[2].name).toBe("Glass Cloud");
  await t.page.getByRole("button", { name: "NEW" }).first().click();
  await expect(t.page.getByRole("button", { name: "Slot 3", exact: true })).toBeVisible();
  await t.page.getByRole("button", { name: "OPEN…" }).first().click();
  await expect(t.page.getByRole("button", { name: "Slot 3: Glass Cloud" })).toBeVisible();
});

test("morph blends towards a target slot", async () => {
  t = await start();
  await wheelUp(t, "SPREAD", 20);
  await t.page.getByRole("button", { name: "Slot 2", exact: true }).click(); // slot 2: spread 20
  await t.page.getByRole("slider", { name: "SPREAD" }).dblclick(); // back to 0
  await t.page.locator(".morph").getByRole("button", { name: "ON" }).click();
  await t.page.getByRole("button", { name: /^Slot 2: / }).click(); // the target
  await wheelUp(t, "AMOUNT", 50);
  await expect(fader(t, "SPREAD")).toHaveAttribute("aria-valuenow", "10");
  await expectCc(t.page, 4, 25, 10);
});
