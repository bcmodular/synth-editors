// The right deck's Playback keys against the Wing app's fake desk (apps/wing/e2e/fakeWing.ts), over real UDP through
// the main process's relay: its studio has two recordings, the JV-2080's (ch 3, back on USB 27) and the S-1's (ch 11,
// USB 41). A fake Reaper web remote takes the requests that switch the synths' tracks to their recordings.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { expect, test, type Page } from "@playwright/test";
import { FakeWing } from "../../wing/e2e/fakeWing.ts";
import { finish, pressDeckN, start, type H12App } from "./h12";

let running: H12App | undefined;
let wing: FakeWing | undefined;
let reaper: Server | undefined;
let asked: string[] = []; // the arguments each request to the fake Reaper stored for the script
let reaperSays = "ok: 1 track";
test.afterEach(async () => {
  await finish(running);
  await wing?.stop();
  reaper?.close();
  running = wing = reaper = undefined;
  asked = [];
  reaperSays = "ok: 1 track";
});

// A web remote that answers as apps/h12/reaper/synth-lanes.lua would; returns its "address:port".
async function fakeReaper(): Promise<string> {
  reaper = createServer((req, res) => {
    const args = /\/args\/([^;]+);_RS\w+;GET\/EXTSTATE\/synth-lanes\/result$/.exec(req.url ?? "");
    if (args) asked.push(decodeURIComponent(args[1]!));
    res.end(`EXTSTATE\tsynth-lanes\tresult\t${reaperSays}\n`);
  });
  await new Promise<void>((done) => reaper!.listen(0, "127.0.0.1", done));
  return `127.0.0.1:${(reaper.address() as AddressInfo).port}`;
}

const JV = "/ch/3/in/set/altsrc";
const S1 = "/ch/11/in/set/altsrc";
const right = (page: Page) => page.getByRole("group", { name: "Right deck", exact: true });
const key = (page: Page, name: string) => right(page).getByRole("button", { name, exact: true });
const value = (address: string) => wing!.get(address);

async function twoDecks(): Promise<Page> {
  wing = await FakeWing.start();
  running = await start({}, { count: 2 }, { H12_WING_HOST: wing.host, H12_REAPER_HOST: await fakeReaper() });
  const page = running.page;
  await expect(page.locator(".deck-status")).toContainText("Decks: two");
  await expect(page.getByRole("group", { name: "Left deck", exact: true }).getByRole("img", { name: /H12 Ready/ })).toBeVisible();
  return page;
}

test("Playback switches the chosen synth's channel on the Wing to its recording and back", async () => {
  const page = await twoDecks();
  await page.locator(".deck-grid").getByRole("button", { name: /^JV-2080 / }).click();
  const playback = key(page, "JV-2080 plays its recording");
  await expect(playback).toHaveAttribute("aria-pressed", "false");
  await playback.click();
  await expect(playback).toHaveAttribute("aria-pressed", "true");
  expect(value(JV)).toBe(1);
  await expect(right(page).getByRole("img", { name: /Wing Playback/ })).toBeVisible();
  // From the deck itself: the bottom left key of the right one.
  await pressDeckN(page, { deck: 1, key: 10 });
  await expect(playback).toHaveAttribute("aria-pressed", "false");
  expect(value(JV)).toBe(0);
  // Only the channel's own switch was written.
  expect(wing!.writes.map((w) => w.address)).toEqual([JV, JV]);
  // Reaper was asked for the JV-2080's tracks, by its USB output: to their recording, then back to their MIDI.
  await expect.poll(() => asked).toEqual(["27 playback", "27 write"]);
  // A synth with no recording has no Playback key; All is still there.
  await page.locator(".deck-grid").getByRole("button", { name: /^TB-3 / }).click();
  await expect(key(page, "TB-3 plays its recording")).toHaveCount(0);
  await expect(key(page, "All recordings play")).toBeVisible();
});

test("All switches every recording, then all back to live, and follows a change made on the desk", async () => {
  const page = await twoDecks();
  await key(page, "All recordings play").click();
  await expect(key(page, "All channels back to live")).toHaveAttribute("aria-pressed", "true");
  expect([value(JV), value(S1)]).toEqual([1, 1]);
  await pressDeckN(page, { deck: 1, key: 14 });
  await expect(key(page, "All recordings play")).toBeVisible();
  expect([value(JV), value(S1)]).toEqual([0, 0]);
  await expect.poll(() => asked).toEqual(["all playback", "all write"]);
  // Switched on the desk: the deck shows it within a few seconds.
  wing!.set({ address: S1, type: "i" }, 1);
  await expect(key(page, "All channels back to live")).toBeVisible();
});

test("with no Wing, the right deck has no Playback keys", async () => {
  running = await start({}, { count: 2 });
  await expect(running.page.locator(".deck-status")).toContainText("Decks: two");
  await expect(right(running.page).getByRole("button", { name: /recording/ })).toHaveCount(0);
});

test("says on the right strip when Reaper has no tracks for the synth, and clears it when a switch works", async () => {
  const page = await twoDecks();
  reaperSays = "error: no track with MIDI and Audio lanes sends to USB 27";
  await page.locator(".deck-grid").getByRole("button", { name: /^JV-2080 / }).click();
  await key(page, "JV-2080 plays its recording").click();
  await expect(right(page).getByRole("img", { name: "Reaper No tracks with lanes" })).toBeVisible();
  expect(value(JV)).toBe(1); // the Wing switched all the same
  reaperSays = "ok: 1 track to write";
  await key(page, "JV-2080 plays its recording").click();
  await expect(right(page).getByRole("img", { name: /^Reaper/ })).toHaveCount(0);
});
