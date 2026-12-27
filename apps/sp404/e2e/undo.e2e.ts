// Undo and redo (⌘Z, ⇧⌘Z, and the UNDO and REDO buttons): FX changes go back by sending what differs, mixer changes
// by sending the desk's earlier values to the device.
import { expect, test } from "@playwright/test";
import { control, finish, midiSent, start, type Sp404App } from "./sp404";

let running: Sp404App | undefined;
test.afterEach(async () => finish(running));

const module = (r: Sp404App, bus: number) => r.page.locator(`.bus[data-bus="${bus}"]`);
const strip = (r: Sp404App, label: string) => r.page.locator(`.ws[data-pad="${label}"]`);
const undo = (r: Sp404App) => r.page.getByRole("button", { name: "UNDO", exact: true });
const redo = (r: Sp404App) => r.page.getByRole("button", { name: "REDO", exact: true });
const padLevel = (r: Sp404App, pad: number) => async () => (await control<{ level: number }>(r.page, "pad", pad)).level;

async function chooseEffect(r: Sp404App, label: string, name: string) {
  await r.page.getByRole("button", { name: `${label} effect` }).click();
  await r.page.getByRole("dialog", { name: `Effects for ${label}` }).getByRole("button", { name, exact: true }).click();
}

test("a turned knob is undone and redone, sending its CC each time; then the effect itself", async () => {
  const r = (running = await start());
  await expect(undo(r)).toBeDisabled();
  await chooseEffect(r, "BUS 2", "Filter + Drive");
  const cutoff = module(r, 2).getByRole("slider", { name: "CUTOFF" }).first();
  await expect(cutoff).toHaveAttribute("aria-valuenow", "70");
  await cutoff.hover();
  await r.page.mouse.wheel(0, -80);
  await expect(cutoff).not.toHaveAttribute("aria-valuenow", "70");
  const turned = Number(await cutoff.getAttribute("aria-valuenow"));
  await expect(undo(r)).toHaveAttribute("title", "Undo CUTOFF on BUS 2");

  await r.page.keyboard.press("ControlOrMeta+z");
  await expect(cutoff).toHaveAttribute("aria-valuenow", "70");
  await expect.poll(async () => (await midiSent(r.page)).at(-1)).toEqual([0xb1, 16, 70]);
  await expect(redo(r)).toHaveAttribute("title", "Redo CUTOFF on BUS 2");

  await r.page.keyboard.press("ControlOrMeta+Shift+z");
  await expect(cutoff).toHaveAttribute("aria-valuenow", String(turned));
  await expect.poll(async () => (await midiSent(r.page)).at(-1)).toEqual([0xb1, 16, turned]);

  await undo(r).click();
  await expect(undo(r)).toHaveAttribute("title", "Undo Effect on BUS 2");
  await undo(r).click();
  await expect(module(r, 2).getByRole("slider", { name: "CUTOFF" })).toHaveCount(0);
  await expect(undo(r)).toBeDisabled();
  await redo(r).click();
  await expect(cutoff).toHaveAttribute("aria-valuenow", "70");
});

test("a MUTE is undone by sending the pad's level back, and redone", async () => {
  const r = (running = await start());
  const mute = strip(r, "A1").getByRole("button", { name: "Mute A1" });
  await mute.click();
  await expect.poll(padLevel(r, 0)).toBe(0);
  await expect(undo(r)).toHaveAttribute("title", "Undo MUTE A1");

  await undo(r).click();
  await expect(mute).toHaveAttribute("aria-pressed", "false");
  await expect(strip(r, "A1").locator(".lv")).toHaveText("110");
  await expect.poll(padLevel(r, 0)).toBe(110);

  await redo(r).click();
  await expect(mute).toHaveAttribute("aria-pressed", "true");
  await expect.poll(padLevel(r, 0)).toBe(0);
});

test("a fader drag is one step, and FX and mixer steps undo in the order they were made", async () => {
  const r = (running = await start());
  const fader = r.page.getByRole("slider", { name: "A1 level" });
  const box = (await fader.boundingBox())!;
  await r.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await r.page.mouse.down();
  await r.page.mouse.move(box.x + box.width / 2, box.y + box.height, { steps: 12 });
  await r.page.mouse.up();
  await expect(fader).not.toHaveAttribute("aria-valuenow", "110");
  await chooseEffect(r, "BUS 1", "Filter + Drive");

  await undo(r).click(); // the effect
  await expect(module(r, 1).getByRole("slider", { name: "CUTOFF" })).toHaveCount(0);
  await expect(undo(r)).toHaveAttribute("title", "Undo Level A1");
  await undo(r).click(); // the whole drag
  await expect(fader).toHaveAttribute("aria-valuenow", "110");
  await expect.poll(padLevel(r, 0)).toBe(110);
  await expect(undo(r)).toBeDisabled();
});
