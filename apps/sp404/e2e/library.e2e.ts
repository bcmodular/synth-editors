// The FX library (Phase 4) against the fake SP-404's MIDI: presets, DEF, DEL, LOCK, AUDITION, the bus's GRAB, morph, FX
// scenes, and the library file in the app's (throwaway) user data folder.
import { readFile } from "node:fs/promises";
import path from "node:path";
import { expect, test } from "@playwright/test";
import { finish, midiSent, start, type Sp404App } from "./sp404";

let running: Sp404App | undefined;
test.afterEach(async () => finish(running));

const module = (r: Sp404App, bus: number) => r.page.locator(`.bus[data-bus="${bus}"]`);
const preset = (r: Sp404App, n: number) => r.page.getByRole("button", { name: `BUS 1 preset ${n}` });
const sentSince = async (r: Sp404App, from: number) => (await midiSent(r.page)).slice(from);
const count = async (r: Sp404App) => (await midiSent(r.page)).length;

// Filter + Drive on BUS 1 (sends 8 messages), with the first knob (CUTOFF, CC 16) at 70.
async function withDrive(r: Sp404App) {
  await r.page.getByRole("button", { name: "BUS 1 effect" }).click();
  const chooser = r.page.getByRole("dialog", { name: "Effects for BUS 1" });
  await chooser.getByRole("button", { name: "Filter + Drive", exact: true }).click();
  await expect.poll(() => count(r)).toBe(8);
}

// Turn CUTOFF by `steps` wheel notches.
async function turnCutoff(r: Sp404App, steps: number) {
  await module(r, 1).getByRole("slider", { name: "CUTOFF" }).first().hover();
  for (let i = 0; i < Math.abs(steps); i++) await r.page.mouse.wheel(0, steps > 0 ? -40 : 40);
}

test("an empty preset stores, a stored one recalls (sending only what changed) and lights while it matches", async () => {
  const r = (running = await start());
  await withDrive(r);
  await preset(r, 1).click();
  await expect(preset(r, 1)).toHaveClass(/stored/);
  await expect(preset(r, 1)).toHaveClass(/\bon\b/);
  await turnCutoff(r, 3);
  await expect(preset(r, 1)).not.toHaveClass(/\bon\b/);
  const before = await count(r);
  await preset(r, 1).click();
  await expect.poll(() => sentSince(r, before)).toEqual([[0xb0, 16, 70]]);
  await expect(preset(r, 1)).toHaveClass(/\bon\b/);
});

test("LOCK keeps presets from being stored and the bus from scene recall; presets still recall", async () => {
  const r = (running = await start());
  await withDrive(r);
  await preset(r, 1).click();
  await r.page.getByRole("button", { name: "FX scene 1", exact: true }).click(); // stores all buses, CUTOFF 70
  await r.page.getByRole("button", { name: "BUS 1 lock" }).click();
  await preset(r, 2).click();
  await expect(preset(r, 2)).not.toHaveClass(/stored/);
  await turnCutoff(r, 4);
  const before = await count(r);
  await r.page.getByRole("button", { name: "FX scene 1", exact: true }).click();
  await r.page.waitForTimeout(200);
  expect(await sentSince(r, before)).toEqual([]); // the locked bus keeps its values
  await preset(r, 1).click();
  await expect.poll(() => sentSince(r, before)).toEqual([[0xb0, 16, 70]]);
});

test("a scene stores all five buses and recalls them; the library is saved to a file", async () => {
  const r = (running = await start());
  await withDrive(r);
  await r.page.getByRole("button", { name: "FX scene 3", exact: true }).click();
  await module(r, 1).getByRole("button", { name: "BUS 1 on" }).click();
  await turnCutoff(r, 2);
  const before = await count(r);
  await r.page.getByRole("button", { name: "FX scene 3", exact: true }).click();
  await expect.poll(() => sentSince(r, before)).toEqual([[0xb0, 19, 127], [0xb0, 16, 70]]);
  await expect(r.page.getByRole("button", { name: "FX scene 3", exact: true })).toHaveClass(/\bon\b/);
  const file = path.join(r.profile, "fx-library.json");
  await expect.poll(async () => JSON.parse(await readFile(file, "utf8").catch(() => "{}")).kind, { timeout: 5000 })
    .toBe("sp404-fx-library");
  const saved = JSON.parse(await readFile(file, "utf8"));
  expect(saved.scenes[2]["1"].fxId).toBe(1);
});
