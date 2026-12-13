// Extra inputs (docs/x32-spec.md, "Decided 13 Dec"): an output with no channel of its own takes over a DAW return's
// channels from the Play tab, at once, and the Sends panel's Undo puts the DAW return back.
import { expect, test, type Page } from "@playwright/test";
import { studioDesk } from "./studio";
import { finish, start, status, type X32App } from "./x32";

let running: X32App | undefined;
test.afterEach(async () => finish(running));

const panel = (page: Page) => page.locator(".panel.takeover");
const row = (page: Page, channels: string) => panel(page).getByRole("listitem", { name: channels });

test("the JV-2080's DIR1 takes over ch 25-26 without asking, and undo puts DAW 5-6 back", async () => {
  const r = (running = await start({ values: studioDesk() }));
  await expect(status(r.page)).toHaveText("Connected");
  const choice = (name: string) => row(r.page, "ch 25-26").getByRole("button", { name });
  await expect(choice("DAW 5-6")).toHaveAttribute("aria-pressed", "true");

  await choice("JV-2080 Dir1").click();
  await expect(panel(r.page).locator(".outcome")).toContainText("Done: Put JV-2080 Dir1 on ch 25-26 instead of DAW 5-6");
  await expect(panel(r.page).getByRole("alertdialog")).toHaveCount(0);
  expect([r.fake!.get("/config/userrout/in/25"), r.fake!.get("/config/userrout/in/26")]).toEqual([11, 12]); // XLR 11-12
  expect(r.fake!.get("/ch/25/config/name")).toBe("JV-2080 Dir1");
  await expect(choice("JV-2080 Dir1")).toHaveAttribute("aria-pressed", "true");
  await expect(r.page.locator(".rig table.sources")).toContainText("JV-2080 Dir1");

  await r.page.locator(".panel.sends").getByRole("button", { name: "Undo" }).click();
  await expect(choice("DAW 5-6")).toHaveAttribute("aria-pressed", "true");
  expect([r.fake!.get("/config/userrout/in/25"), r.fake!.get("/ch/25/config/name")]).toEqual([133, "DAW 5-6"]); // card in 5
});
