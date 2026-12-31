// The pad mixer against the fake SP-404: what it shows from the device, and what it sends back.
import { expect, test } from "@playwright/test";
import { control, finish, start, writes, type Sp404App } from "./sp404";

let running: Sp404App | undefined;
test.afterEach(async () => finish(running));

const strip = (r: Sp404App, label: string) => r.page.locator(`.ws[data-pad="${label}"]`);

test("dragging a fader sends the level, coalesced, ending on the value shown", async () => {
  const r = (running = await start());
  const fader = r.page.getByRole("slider", { name: "A1 level" });
  const box = (await fader.boundingBox())!;
  await r.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await r.page.mouse.down();
  await r.page.mouse.move(box.x + box.width / 2, box.y + box.height, { steps: 12 });
  await r.page.mouse.up();
  const shown = Number(await fader.getAttribute("aria-valuenow"));
  expect(shown).toBeLessThan(110);
  await expect.poll(async () => (await writes(r.page)).filter((w) => w.id === 0x69 && w.target === 0).at(-1)?.value)
    .toBe(shown);
  expect(await control<{ level: number }>(r.page, "pad", 0)).toMatchObject({ level: shown });
});

test("MUTE sends level 0 and shows the remembered level; a second press restores it", async () => {
  const r = (running = await start());
  const mute = strip(r, "A1").getByRole("button", { name: "Mute A1" });
  await mute.click();
  await expect(strip(r, "A1").locator(".lv")).toHaveText("(110)");
  await expect.poll(async () => (await control<{ level: number }>(r.page, "pad", 0)).level).toBe(0);
  await mute.click();
  await expect(strip(r, "A1").locator(".lv")).toHaveText("110");
  await expect.poll(async () => (await control<{ level: number }>(r.page, "pad", 0)).level).toBe(110);
});

test("SOLO silences every other pad, across banks; releasing it restores them", async () => {
  const r = (running = await start());
  const level = (pad: number) => async () => (await control<{ level: number }>(r.page, "pad", pad)).level;
  await strip(r, "A1").getByRole("button", { name: "Solo A1" }).click();
  await expect.poll(level(1)).toBe(0); // A2
  await expect.poll(level(17)).toBe(0); // B2
  expect(await level(0)()).toBe(110);
  await expect(strip(r, "B2").locator(".lv")).toHaveText("(90)");
  await strip(r, "A1").getByRole("button", { name: "Solo A1" }).click();
  await expect.poll(level(17)).toBe(90);
  await expect(strip(r, "B2").locator(".lv")).toHaveText("90");
});

test("bank SOLO silences the other banks; releasing it restores them", async () => {
  const r = (running = await start());
  const solo = r.page.getByRole("button", { name: "Solo BANK B" });
  await solo.click();
  await expect.poll(() => control<number>(r.page, "bankVolume", 0)).toBe(0);
  expect(await control<number>(r.page, "bankVolume", 1)).toBe(100);
  await solo.click();
  await expect.poll(() => control<number>(r.page, "bankVolume", 0)).toBe(127);
});

test("routing, mute group and bank volume go to the device", async () => {
  const r = (running = await start());
  await strip(r, "A1").getByRole("button", { name: "DRY" }).click();
  await strip(r, "A1").getByLabel("A1 mute group").selectOption("3");
  await expect.poll(async () => control<{ routing: number; muteGroup: number }>(r.page, "pad", 0))
    .toMatchObject({ routing: 0, muteGroup: 3 });
  await r.page.getByRole("slider", { name: "BANK A volume" }).dblclick(); // double-click resets to 127
  const volume = r.page.getByRole("slider", { name: "BANK B volume" });
  await volume.hover();
  await r.page.mouse.wheel(0, 40); // one step down
  await expect.poll(() => control<number>(r.page, "bankVolume", 1)).toBe(99);
});

test("bank MUTE sends volume 0 and shows the remembered volume; a second press restores it", async () => {
  const r = (running = await start());
  const master = r.page.locator('.ws[data-bank-master="B"]');
  await master.getByRole("button", { name: "Mute BANK B" }).click();
  await expect(master.locator(".lv")).toHaveText("(100)");
  await expect.poll(() => control<number>(r.page, "bankVolume", 1)).toBe(0);
  await master.getByRole("button", { name: "Mute BANK B" }).click();
  await expect(master.locator(".lv")).toHaveText("100");
  await expect.poll(() => control<number>(r.page, "bankVolume", 1)).toBe(100);
});

test("the AHR editor edits a pad's envelope by dragging its handles", async () => {
  const r = (running = await start());
  await strip(r, "A1").getByRole("button", { name: "A1 envelope" }).click();
  const editor = r.page.getByRole("dialog", { name: "A1 envelope" });
  await expect(editor).toBeVisible();
  const attack = editor.getByRole("slider", { name: "A1 attack" });
  const box = (await attack.boundingBox())!;
  await r.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await r.page.mouse.down();
  await r.page.mouse.move(box.x + 60, box.y + box.height / 2, { steps: 6 });
  await r.page.mouse.up();
  const value = Number(await attack.getAttribute("aria-valuenow"));
  expect(value).toBeGreaterThan(0);
  await expect.poll(async () => (await control<{ attack: number }>(r.page, "pad", 0)).attack).toBe(value);
  await attack.dblclick(); // reset
  await expect.poll(async () => (await control<{ attack: number }>(r.page, "pad", 0)).attack).toBe(0);
  await r.page.keyboard.press("Escape");
  await expect(editor).toBeHidden();
});

test("clicking a sample or project name renames it on the device", async () => {
  const r = (running = await start());
  await strip(r, "A1").getByRole("button", { name: "Rename A1 sample name" }).click();
  const field = r.page.getByLabel("A1 sample name", { exact: true });
  await field.fill("Kick Two");
  await field.press("Enter");
  await expect(strip(r, "A1").locator(".nm1")).toHaveText("Kick Two");
  expect(await control(r.page, "pad", 0)).toMatchObject({ name: "Kick Two" });
  await r.page.getByRole("button", { name: "Rename project name" }).click();
  const project = r.page.getByLabel("project name", { exact: true });
  await project.fill("Night Set");
  await project.press("Escape");
  await expect(r.page.getByRole("button", { name: "Rename project name" })).toHaveText("LIVE SET");
  await r.page.getByRole("button", { name: "Rename project name" }).click();
  await project.fill("Night Set");
  await project.press("Enter");
  await expect(r.page.getByRole("button", { name: "Rename project name" })).toHaveText("Night Set");
  expect(await control(r.page, "projectName")).toBe("Night Set");
});
