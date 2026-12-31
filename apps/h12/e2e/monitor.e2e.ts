// The MIDI monitor and the copy to the Mac, against the fake H12.
import { expect, test } from "@playwright/test";
import { deckResult, fakeSetting, finish, openTab, settingWrites, start, type H12App } from "./h12";
import { keysTo } from "./keysTo";

let running: H12App | undefined;
test.afterEach(async () => finish(running));

// The monitor is listening once every source shows as connected.

test("the copy to the Mac adds cable 8 to the routing, and switching keeps it", async () => {
  const r = (running = await start());
  await keysTo(r.page, "TB-3");
  await openTab(r.page, "MIDI monitor");
  const copy = r.page.getByLabel("Enable");
  await copy.click(); // ticked once the H12 has been written and read back
  await expect(copy).toBeChecked();
  await expect(deckResult(r.page)).toHaveText("Turned the copy to the Mac on: wrote 3 settings, 6 already matched.");
  await openTab(r.page, "Deck");
  expect(await fakeSetting(r.page, "0:26")).toEqual([(1 | (1 << 23)) >>> 0]);
  expect(await fakeSetting(r.page, "0:25")).toEqual([(1 | (1 << 23)) >>> 0]); // the pedal follows the keys
  await keysTo(r.page, "S-1");
  await openTab(r.page, "MIDI monitor");
  await expect(copy).toBeChecked();
  expect(await fakeSetting(r.page, "0:26")).toEqual([((1 << 26) | (1 << 23)) >>> 0]);
  await copy.click();
  await expect(copy).not.toBeChecked();
  expect(await fakeSetting(r.page, "0:26")).toEqual([1 << 26]);
  expect((await settingWrites(r.page)).every((k) => ["0:25", "0:26", "0:3"].includes(k) || k.startsWith("3:"))).toBe(true);
});

