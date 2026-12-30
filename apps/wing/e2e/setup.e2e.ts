// Set up from the rig file (docs/wing-spec.md): the check reads only, Apply writes the ticked areas and reads them
// back, and the chat can ask what differs.
import { expect, test, type Page } from "@playwright/test";
import { finish, showSetup, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const panel = (page: Page) => page.locator(".panel.setup");

async function checked(protocol: "native" | "osc" = "native"): Promise<WingApp> {
  const r = (running = await start({}, { protocol }));
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  await showSetup(r.page);
  await panel(r.page).getByRole("button", { name: "Check against rig file" }).click();
  await expect(panel(r.page).locator(".area").first()).toBeVisible({ timeout: 15_000 });
  return r;
}

for (const protocol of ["native", "osc"] as const) {
  test(`checks without writing, then applies every area and matches (${protocol})`, async () => {
    const r = await checked(protocol);
    expect(r.fake!.writes).toEqual([]);
    await expect(panel(r.page).locator('.area[data-area="channels"]')).toContainText('ch 15 named "Tablet"');
    await expect(panel(r.page).locator(".manual")).toContainText("Choose each effect by ear");
    const apply = panel(r.page).getByRole("button", { name: /^Apply \d+ changes$/ });
    await expect(apply).toBeDisabled(); // until a snapshot is saved on the desk
    await panel(r.page).getByLabel("I've saved a snapshot on the desk").check();
    await apply.click();
    await expect(panel(r.page).locator(".result")).toContainText("all read back", { timeout: 30_000 });
    expect(r.fake!.get("/ch/9/name")).toBe("TR-8S");
    expect(r.fake!.get("/ch/9/clink")).toBe(0);
    expect(r.fake!.get("/io/in/LCL/1/mode")).toBe("ST");
    expect(r.fake!.get("/ch/7/in/conn/in")).toBe(7);
    expect(r.fake!.get("/ch/1/send/5/mode")).toBe("PRE");
    expect([r.fake!.get("/io/out/LCL/4/grp"), r.fake!.get("/io/out/LCL/4/in")]).toEqual(["SEND", 31]); // the pedal, from FX 16's send
    expect([r.fake!.get("/fx/16/mdl"), r.fake!.get("/fx/16/egrp"), r.fake!.get("/fx/16/ein"), r.fake!.get("/fx/16/emode")]).toEqual(["EXT", "LCL", 23, "M"]);
    expect(r.fake!.get("/io/in/LCL/23/name")).toBe("King Rat");
    expect(r.fake!.writes.filter((w) => w.address.endsWith("/icon"))).toEqual([]);
    expect([r.fake!.get("/io/out/LCL/1/grp"), r.fake!.get("/io/out/LCL/2/in"), r.fake!.get("/cfg/mon/2/lvl"), r.fake!.get("/cfg/solo/mon")]).toEqual(["MON", 4, -20, "PH+SPK"]);
    expect(r.fake!.get("/bus/4/preins/ins")).toBe("FX4");
    expect([r.fake!.get("/io/out/USB/33/grp"), r.fake!.get("/io/out/USB/34/in")]).toEqual(["LCL", 2]);
    expect([r.fake!.get("/ch/9/in/conn/altgrp"), r.fake!.get("/ch/9/in/conn/altin")]).toEqual(["USB", 33]);
    expect(r.fake!.get("/io/out/USB/1/grp")).toBe("MAIN");
    expect(r.fake!.writes.filter((w) => w.address.endsWith("/altsrc"))).toEqual([]);
    expect(r.fake!.writes.filter((w) => /\/(g|vph)$/.test(w.address))).toEqual([]);

    await panel(r.page).getByRole("button", { name: "Check against rig file" }).click();
    await expect(panel(r.page).locator(".matches")).toContainText("The desk matches the rig file");
  });
}

test("applies only the areas left ticked", async () => {
  const r = await checked();
  for (const area of ["Inputs", "Buses", "Outputs", "Recording", "FX"]) await panel(r.page).getByLabel(area, { exact: true }).uncheck();
  await panel(r.page).getByLabel("I've saved a snapshot on the desk").check();
  await panel(r.page).getByRole("button", { name: /^Apply \d+ changes$/ }).click();
  await expect(panel(r.page).locator(".result")).toContainText("all read back", { timeout: 30_000 });
  expect(r.fake!.get("/ch/15/name")).toBe("Tablet");
  expect(r.fake!.writes.every((w) => /^\/ch\/\d+\/(name|col|clink)$/.test(w.address))).toBe(true);
});
