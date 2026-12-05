// The read-only dump against the fake H12: it reads every setting, writes none, and shows the rule check.
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { fakeSetting, finish, openTab, sent, settingWrites, start, type H12App } from "./h12";

let running: H12App | undefined;
test.afterEach(async () => finish(running));

test("reads the whole preset without writing, and checks the rules", async () => {
  const r = (running = await start({ settings: { "0:24": [1], "1:34": [0xdfff], "1:30": [0x3000] } }));
  await openTab(r.page, "Device status");
  const panel = r.page.locator(".panel.dump");
  await panel.getByRole("button", { name: "Read all" }).click();
  await expect(panel.getByRole("button", { name: "Save JSON" })).toBeEnabled({ timeout: 15_000 });
  await expect(panel.locator(".rules li")).toHaveCount(3);
  await expect(panel.locator(".rules li").nth(0)).toContainText("✓ Clock comes only from MIDI In 1");
  await expect(panel.locator(".rules li").nth(1)).toContainText("Not blocked on: JV-2080");
  await expect(panel.locator(".rules li").nth(2)).toContainText("✓ Only channel 14 reaches the OXI");
  expect(await settingWrites(r.page)).toEqual([]);
  const reads = (await sent(r.page)).filter((m) => m.data[6] === 0x02);
  expect(reads.length).toBeGreaterThanOrEqual(174);

  await panel.getByRole("button", { name: "Save JSON" }).click();
  const dir = path.join(r.profile, "downloads");
  // Read once the file is complete: it appears before the download has finished writing it.
  const read = async () => {
    const [name] = await readdir(dir);
    try { return JSON.parse(await readFile(path.join(dir, name!), "utf8")) as { routing: string[]; channelFilters: string[] }; }
    catch { return undefined; }
  };
  await expect.poll(read).toBeDefined();
  const saved = (await read())!;
  expect(saved.routing[24]).toBe("00000001");
  expect(saved.channelFilters[34]).toBe("DFFF"); // the OXI, on USB host 5
});

test("blocks clock on the inputs besides the Nome II's that let it through, changing only that bit", async () => {
  const CLOCK = 1 << 12;
  // Every input blocks clock but USB host 4 (index 3, with another bit set) and MIDI In 4 (27); MIDI In 1 (24, the
  // Nome II) passes clock and must stay so.
  const filters = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`2:${i}`, [CLOCK]]));
  const settings = { ...filters, "2:3": [0x80], "2:27": [0], "2:24": [0] };
  const r = (running = await start({ settings }));
  await openTab(r.page, "Device status");
  const panel = r.page.locator(".panel.dump");
  await expect(panel).toContainText("Clock gets in on 2 inputs besides MIDI In 1: USB host 4, MIDI In 4.");
  await panel.getByRole("button", { name: "Block clock on them" }).click();
  await expect(panel).toContainText("✓ Clock is blocked on every input but MIDI In 1");
  expect(await settingWrites(r.page)).toEqual(["2:3", "2:27"]);
  expect(await fakeSetting(r.page, "2:3")).toEqual([CLOCK | 0x80]);
  expect(await fakeSetting(r.page, "2:27")).toEqual([CLOCK]);
  expect(await fakeSetting(r.page, "2:24")).toEqual([0]);
  await expect(panel.locator(".clock-guard [role='status']")).toHaveText(
    "Blocked clock on every input but the Nome II's: wrote 2 settings.");
});
