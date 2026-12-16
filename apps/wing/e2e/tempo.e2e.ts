// The tempo bridge (docs/wing-spec.md, "Tempo"): the tempo from MIDI clock, and the delays set to it only when the
// button is pressed. The tests have no MIDI; the page's test clock stands in for the Nome II.
import { expect, test, type Page } from "@playwright/test";
import { fx } from "../src/core/addresses";
import { finish, start, status, type WingApp } from "./wing";

let running: WingApp | undefined;
test.afterEach(async () => finish(running));

const panel = (page: Page) => page.locator(".panel.tempo");
const button = (page: Page) => panel(page).getByRole("button", { name: /^Set delays to/ });

// Clock ticks at a tempo for some beats, from a time in ms.
async function clock(page: Page, bpm: number, beats: number, from = 0): Promise<number> {
  return page.evaluate(({ bpm, beats, from }) => {
    const tick = 60_000 / bpm / 24;
    let at = from;
    for (let i = 0; i < beats * 24; i++) window.wingTestClock!([0xf8], (at += tick));
    return at;
  }, { bpm, beats, from });
}

// The example studio has a Stereo Delay in FX 2; a Tape Delay goes in FX 4.
async function ready(): Promise<WingApp> {
  const r = (running = await start());
  await expect(status(r.page)).toHaveText("Connected", { timeout: 15_000 });
  r.fake!.set(fx(4).model, "TAPE-DL");
  await expect(panel(r.page).getByLabel("Clock input")).toHaveValue("Test clock");
  await expect(panel(r.page).locator(".delays li")).toHaveCount(2);
  return r;
}

test("shows the tempo and writes the delays only when the button is pressed", async () => {
  const r = await ready();
  await expect(panel(r.page).locator(".delays")).toContainText("FX 2 Stereo Delay (ST-DL)");
  await expect(panel(r.page).locator(".delays")).toContainText("FX 4 Tape Delay (TAPE-DL)");
  await expect(button(r.page)).toBeDisabled(); // no clock yet

  let at = await clock(r.page, 120, 3);
  await expect(panel(r.page).locator(".clock")).toHaveText("120.0 BPM");
  await expect(button(r.page)).toHaveText("Set delays to 120.0 BPM");
  await expect(panel(r.page).locator(".delays")).toContainText("→ 500 ms (time is a beat; factor 1/4)");
  expect(r.fake!.writes.filter((w) => w.address.endsWith("/time"))).toEqual([]); // nothing yet

  at = await clock(r.page, 90, 0.5, at); // the tempo moves: not settled
  await expect(panel(r.page).locator(".clock")).toContainText("(settling)");
  await expect(button(r.page)).toBeDisabled();
  await clock(r.page, 90, 3, at);
  await expect(panel(r.page).locator(".clock")).toHaveText("90.0 BPM");

  await button(r.page).click();
  await expect(panel(r.page).locator(".outcome")).toContainText("Done: Set the delays to 90 BPM: FX 2 667 ms, FX 4 333 ms");
  expect(r.fake!.get("/fx/2/time")).toBe(667); // a beat at 90 BPM
  expect(r.fake!.get("/fx/4/time")).toBe(333); // half a beat: a Tape Delay's time stops at 650 ms
  await expect(r.page.getByRole("button", { name: "Undo" })).toHaveCount(0); // not on the undo stack
});

test("a delay set to run free is left alone, and the choice is remembered", async () => {
  const r = await ready();
  await panel(r.page).getByLabel("FX 4 follows the tempo").uncheck();
  await expect(panel(r.page).locator(".delays")).toContainText("runs free");
  await clock(r.page, 120, 3);
  await button(r.page).click();
  await expect(panel(r.page).locator(".outcome")).toContainText("Done: Set the delays to 120 BPM: FX 2 500 ms (");
  await r.page.reload();
  await expect(panel(r.page).getByLabel("FX 4 follows the tempo")).not.toBeChecked({ timeout: 15_000 });
});

test("keeps the last tempo after the clock stops, and can still set it", async () => {
  const r = await ready();
  const at = await clock(r.page, 128, 3);
  await r.page.evaluate((at) => window.wingTestClock!([0xfc], at + 10), at);
  await expect(panel(r.page).locator(".clock")).toHaveText("Stopped at 128.0 BPM");
  await button(r.page).click();
  await expect(panel(r.page).locator(".outcome")).toContainText("Done: Set the delays to 128 BPM");
});
