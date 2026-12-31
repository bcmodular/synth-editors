// The OXI's routes against the fake H12, from the OXI tab and from the right deck's Audition drums key: only the
// allowed bits of its two inputs' routing are written, and the app says so while the TR-8S gets nothing from it.
import { expect, test } from "@playwright/test";
import { fakeSetting, finish, openTab, settingWrites, start, type H12App } from "./h12";

let running: H12App | undefined;
test.afterEach(async () => finish(running));

const ONE = 0x07000005; // TB-3, TR-8S, MIDI Out 1–3, as on the real H12
const TWO = 0x10000002;
const AUDITIONING = 0x07020001; // to the Mac's Port 2, without the TR-8S

test("Audition drums from the deck, off from the notice; OXI 2 to the Mac from its tab", async () => {
  const { page } = (running = await start({ settings: { "0:4": [ONE], "0:5": [TWO] } }));
  const right = page.getByRole("group", { name: "Right deck", exact: true });
  const drums = right.getByRole("button", { name: "Audition drums", exact: true });
  await page.locator(".deck.left").getByRole("button", { name: /^TB-3 / }).click();
  await expect(drums).toHaveCount(0);
  await page.locator(".deck.left").getByRole("button", { name: /^TR-8S / }).click();
  await drums.click();
  await expect(drums).toHaveAttribute("aria-pressed", "true");
  expect(await fakeSetting(page, "0:4")).toEqual([AUDITIONING]);
  await expect(right.getByRole("img", { name: "OXI drums To Mac not TR-8S" })).toBeVisible();

  await openTab(page, "OXI");
  await expect(page.getByRole("button", { name: "OXI 1 to the Mac on" })).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("button", { name: "OXI 2 to the Mac on" }).click();
  await expect(page.getByRole("button", { name: "OXI 2 to the Mac on" })).toHaveAttribute("aria-pressed", "true");
  expect(await fakeSetting(page, "0:5")).toEqual([TWO | (1 << 18)]);

  await page.getByRole("button", { name: "Turn off" }).click();
  await expect(page.locator(".notice")).toHaveCount(0);
  expect(await fakeSetting(page, "0:4")).toEqual([ONE]);
  expect(await settingWrites(page)).toEqual(["0:4", "0:5", "0:4"]);
});
