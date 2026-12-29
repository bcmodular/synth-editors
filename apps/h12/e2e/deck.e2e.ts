// The AJAZZ decks against fake ones (fakeDeck.ts) and the fake H12: they connect on their own and show their 15 keys,
// a press does what a click does, a click in the app shows on them, and they come back after being unplugged. One
// fake deck is the left one (the synths); the right one's keys are then only in the window.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { keyId } from "../src/core/deckProtocol";
import {
  deckCommands, deckCommandsN, deckImageStarts, deckReportSizes, deckResult, editorsOpened, finish, openTab,
  plugDeck, plugDeckN, pressDeck, pressDeckN, start, type H12App,
} from "./h12";
import { keysTo } from "./keysTo";

let running: H12App | undefined;
test.afterEach(async () => finish(running));

const keyOnScreen = (page: Page, name: RegExp | string) => page.locator(".deck-grid").getByRole("button", { name });
const status = (page: Page) => page.locator(".deck-status");

// A device key's index (row by row) and its id on the deck, by label: rows 1–2 follow src/deck.json.
const deck = JSON.parse(readFileSync(new URL("../src/deck.json", import.meta.url), "utf8")) as { label: string }[];
const at = (label: string) => deck.findIndex((e) => e.label === label);
const idOf = (label: string) => keyId(at(label));

// Waits until the deck has had nothing new for a moment, the last batch flushed; returns how many commands so far.
async function quiet(page: Page): Promise<number> {
  let last = -1;
  await expect.poll(async () => {
    const c = await deckCommands(page);
    const settled = c.length === last && c.at(-1) === "STP";
    last = c.length;
    return settled;
  }, { intervals: [250] }).toBe(true);
  return last;
}

// The keys to the TB-3 from the screen, and waits for the deck to show it.
async function onTb3(page: Page): Promise<number> {
  await keysTo(page, "TB-3");
  return quiet(page);
}

// Every image key id the app sent since `from`, in order.
const imagesSince = async (page: Page, from: number) =>
  (await deckCommands(page)).slice(from).filter((c) => c.startsWith("BAT")).map((c) => Number(c.slice(4)));

test("connects on its own and shows all 15 keys and the strip's 3 tiles, then one flush", async () => {
  const r = (running = await start({}, {}));
  await expect(status(r.page)).toContainText("Deck: one AJAZZ AKP153E, the left (the synths)");
  await quiet(r.page);
  const commands = await deckCommands(r.page);
  expect(commands.slice(0, 4)).toEqual(["DIS", "LIG 70", "CLE", "STP"]);
  // The first batch, all 15 keys and the strip's tiles (ids 16–18), and one flush after it (later batches redraw keys
  // as the H12 is read).
  expect(commands.slice(4, 23).map((c) => c.split(" ")[0])).toEqual([...Array<string>(18).fill("BAT"), "STP"]);
  expect(new Set(await imagesSince(r.page, 0))).toEqual(new Set(Array.from({ length: 18 }, (_, i) => i + 1)));
  const starts = await deckImageStarts(r.page);
  expect(starts[13]).toEqual([0xff, 0xd8, 0xff]); // a JPEG
  expect(new Set(await deckReportSizes(r.page))).toEqual(new Set([512]));
});

// The key ids redrawn, each once, in order.
const redrawn = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b);

test("a press on the deck chooses a synth, and only the changed keys are redrawn, then and when the keys move", async () => {
  const r = (running = await start({}, {}));
  const before = await onTb3(r.page);
  await pressDeck(r.page, at("TR-8S"));
  await expect(keyOnScreen(r.page, /^TR-8S /)).toHaveAttribute("aria-pressed", "true");
  // Chosen, nothing written: TB-3 is no longer lit, TR-8S is.
  await expect.poll(async () => redrawn(await imagesSince(r.page, before))).toEqual(redrawn([idOf("TB-3"), idOf("TR-8S")]));
  const chosen = await quiet(r.page);
  await keysTo(r.page, "TR-8S");
  await expect(deckResult(r.page)).toContainText("Switched to TR-8S");
  // The dot moves from TB-3 to TR-8S. On the strip, the channel (16) and the H12, writing then ready (18).
  await expect.poll(async () => redrawn(await imagesSince(r.page, chosen)))
    .toEqual(redrawn([idOf("TB-3"), idOf("TR-8S"), 16, 18]));
});

test("a click in the app shows on the deck", async () => {
  const r = (running = await start({}, {}));
  const before = await onTb3(r.page);
  await keysTo(r.page, "DAW");
  await expect(keyOnScreen(r.page, /^DAW /)).toHaveAttribute("aria-pressed", "true");
  // TB-3 (no longer chosen, its dot gone) and DAW (id 3, bottom right; maybe pending first) change, and so does the
  // strip: DAW, no sync, writing then ready (16–18).
  await expect.poll(async () => redrawn(await imagesSince(r.page, before)))
    .toEqual(redrawn([idOf("TB-3"), 3, 16, 17, 18]));
});

test("comes back after being unplugged, and redraws every key and tile", async () => {
  const r = (running = await start({}, {}));
  await expect(status(r.page)).toContainText("Deck:");
  await quiet(r.page);
  await plugDeck(r.page, false);
  await expect(status(r.page)).toContainText("No deck");
  const before = (await deckCommands(r.page)).length;
  await plugDeck(r.page, true);
  await expect(status(r.page)).toContainText("Deck:");
  await expect.poll(() => imagesSince(r.page, before)).toHaveLength(18);
});

test("rev 2: 1024-byte reports, and a key's release does nothing", async () => {
  const r = (running = await start({}, { productId: 0x3010 }));
  await expect(status(r.page)).toContainText("AKP153E (rev 2)");
  await onTb3(r.page);
  expect(new Set(await deckReportSizes(r.page))).toEqual(new Set([1024]));
  await pressDeck(r.page, at("TR-8S"), false);
  await r.page.waitForTimeout(300);
  await expect(keyOnScreen(r.page, /^TB-3 /)).toHaveAttribute("aria-pressed", "true");
});

test("without a deck, says so and offers to look again", async () => {
  const r = (running = await start());
  await r.page.getByRole("tab", { name: "Device status" }).click();
  await expect(status(r.page)).toContainText("No deck");
  await expect(status(r.page).getByRole("button", { name: "Recheck decks" })).toBeVisible();
});

test("a deck that won't open at once after being plugged in still comes back", async () => {
  const r = (running = await start({}, { slowOpens: 2 }));
  await expect(status(r.page)).toContainText("Deck:");
  await plugDeck(r.page, false);
  await expect(status(r.page)).toContainText("No deck");
  await plugDeck(r.page, true);
  await expect(status(r.page)).toContainText("Deck: one AJAZZ AKP153E");
  await expect(status(r.page).getByRole("alert")).toHaveCount(0);
});

test("unplugged while drawing: no error, and Recheck decks brings it back", async () => {
  const r = (running = await start({}, {}));
  await onTb3(r.page);
  // A click that redraws keys, and the deck gone before they're sent.
  await keyOnScreen(r.page, /^JV-2080 /).evaluate((b) => {
    (b as HTMLButtonElement).click();
    (window as unknown as { __fakeDeck: { plug: (on: boolean) => void } }).__fakeDeck.plug(false);
  });
  await expect(status(r.page)).toContainText("No deck");
  await r.page.waitForTimeout(1000);
  await expect(status(r.page)).toContainText("No deck");
  await plugDeck(r.page, true);
  await expect(status(r.page)).toContainText("Deck:");
  await openTab(r.page, "Device status");
  const before = (await deckCommands(r.page)).length;
  await status(r.page).getByRole("button", { name: "Recheck decks" }).click();
  await expect.poll(() => imagesSince(r.page, before)).toHaveLength(18);
  await expect(status(r.page)).toContainText("Deck: one AJAZZ AKP153E");
  // Handed over again without being sent back to its own screen or to sleep: its background showed under the keys.
  const since = (await deckCommands(r.page)).slice(before);
  expect(since.filter((c) => c === "CLE DC" || c === "HAN")).toEqual([]);
});

test("blanks the deck when the app quits: keys cleared, brightness 0, asleep", async () => {
  const r = (running = await start({}, {}));
  await expect(status(r.page)).toContainText("Deck:");
  const before = await quiet(r.page);
  // What electron/main.cjs calls before quitting.
  expect(await r.page.evaluate(() => (window as unknown as { __h12BlankDeck: () => Promise<boolean> }).__h12BlankDeck()))
    .toBe(true);
  expect((await deckCommands(r.page)).slice(before)).toEqual(["CLE", "STP", "LIG 0", "HAN"]);
});

// What the window shows of one deck of two.
const deckOnScreen = (page: Page, name: "Left deck" | "Right deck") => page.getByRole("group", { name, exact: true });

// The H12 has been read (presses that write count from here): the left deck's H12 tile says Ready.
const h12Ready = (page: Page) =>
  expect(deckOnScreen(page, "Left deck").getByRole("img", { name: /H12 Ready/ })).toBeVisible();

test("one deck alone keeps its side: the right one stays the right, and the pair comes back", async () => {
  const r = (running = await start({}, { count: 2 }));
  await expect(status(r.page)).toContainText("Decks: two");
  await plugDeckN(r.page, { deck: 0, on: false });
  await expect(status(r.page)).toContainText("Deck: one AJAZZ AKP153E, the right (the chosen synth)");
  // Both decks stay in the window, and the right one still has the chosen synth's keys.
  await keysTo(r.page, "TB-3");
  const before = (await deckCommandsN(r.page, 1)).length;
  await pressDeckN(r.page, { deck: 1, key: 3 }); // Pedal
  await expect(deckOnScreen(r.page, "Right deck").getByRole("button", { name: "Digit 7" })).toBeVisible();
  await expect.poll(async () => (await deckCommandsN(r.page, 1)).slice(before).filter((c) => c.startsWith("BAT")).length)
    .toBeGreaterThan(10);
  await plugDeckN(r.page, { deck: 0, on: true });
  await expect(status(r.page)).toContainText("Decks: two");
});

test("the synth chosen on the left is kept: after a restart the right deck still shows its keys", async () => {
  const r = (running = await start({}, { count: 2 }));
  await h12Ready(r.page);
  const right = deckOnScreen(r.page, "Right deck");
  await expect(right.getByRole("button", { name: /Editor/ })).toHaveCount(0); // the keys on DAW: nothing chosen
  await pressDeckN(r.page, { deck: 0, key: at("JV-2080") });
  await expect(right.getByRole("button", { name: /Open the JV-2080 editor/ })).toBeVisible();
  await r.page.reload();
  await h12Ready(r.page);
  await expect(deckOnScreen(r.page, "Right deck").getByRole("button", { name: /Open the JV-2080 editor/ })).toBeVisible();
});

test("DAW puts Keys → here and Reaper on the right deck, in place of the last synth's editor", async () => {
  const r = (running = await start({}, { count: 2 }));
  await h12Ready(r.page);
  await pressDeckN(r.page, { deck: 0, key: at("JV-2080") });
  const right = deckOnScreen(r.page, "Right deck");
  await expect(right.getByRole("button", { name: /Open the JV-2080 editor/ })).toBeVisible();
  await pressDeckN(r.page, { deck: 0, key: 14 }); // DAW
  await expect(right.getByRole("button", { name: /Open Reaper/ })).toBeVisible();
  await expect(right.getByRole("button", { name: /^Keys (to|play) DAW/ })).toBeVisible();
  await expect(right.getByRole("button", { name: /editor/ })).toHaveCount(0);
  await pressDeckN(r.page, { deck: 1, key: 4 });
  await expect.poll(() => editorsOpened(r.page)).toEqual(["reaper"]);
});

test("choosing a synth with an editor doesn't open it", async () => {
  const r = (running = await start({}, {}));
  await onTb3(r.page);
  await pressDeck(r.page, at("JV-2080"));
  await expect(keyOnScreen(r.page, /^JV-2080 /)).toHaveAttribute("aria-pressed", "true");
  expect(await editorsOpened(r.page)).toEqual([]);
});

test("two decks: choose on the left, Keys → here and Launch App on the right, the strip on the left, Swap decks", async () => {
  const r = (running = await start({}, { count: 2 }));
  await expect(status(r.page)).toContainText("Decks: two");
  await expect(deckOnScreen(r.page, "Left deck")).toBeVisible();
  // Both decks are drawn: 15 keys and 3 tiles each.
  for (const n of [0, 1] as const) {
    await expect.poll(async () => new Set((await deckCommandsN(r.page, n)).filter((c) => c.startsWith("BAT"))).size)
      .toBe(18);
  }
  await h12Ready(r.page);
  const left = deckOnScreen(r.page, "Left deck");
  const right = deckOnScreen(r.page, "Right deck");
  // The keys to the TB-3, from the window: chosen on the left, Keys → here on the right.
  await keysTo(r.page, "TB-3");
  await expect(keyOnScreen(r.page, /^TB-3 .*the keys play it$/)).toBeVisible();

  // Choosing the JV-2080 shows it on the right and writes nothing: the keys still play the TB-3.
  await pressDeckN(r.page, { deck: 0, key: at("JV-2080") });
  await expect(keyOnScreen(r.page, /^JV-2080 /)).toHaveAttribute("aria-pressed", "true");
  await expect(keyOnScreen(r.page, /^TB-3 .*the keys play it$/)).toBeVisible();
  await expect(right.getByRole("button", { name: "Keys to JV-2080, ch 6" })).toBeVisible();
  await pressDeckN(r.page, { deck: 1, key: 2 }); // ▲: where Keys → here goes, still nothing written
  await expect(right.getByRole("button", { name: "Keys to JV-2080, ch 7" })).toBeVisible();
  await expect(keyOnScreen(r.page, /^TB-3 .*the keys play it$/)).toBeVisible();

  // Keys → here (between ▼ and ▲) routes the keys to the JV-2080 on that channel; the left strip shows it.
  await pressDeckN(r.page, { deck: 1, key: 1 });
  await expect(keyOnScreen(r.page, /^JV-2080 .*ch 7, the keys play it$/)).toBeVisible();
  await expect(right.getByRole("button", { name: "Keys play JV-2080, ch 7" })).toHaveAttribute("aria-pressed", "true");
  await expect(left.getByRole("img").first()).toHaveAttribute("aria-label", /ch 7/);
  expect(await editorsOpened(r.page)).toEqual([]);
  await pressDeckN(r.page, { deck: 1, key: 4 }); // Launch App
  await expect.poll(() => editorsOpened(r.page)).toEqual(["jv2080"]);
  await expect(right.getByRole("button", { name: /^External sync for JV-2080/ })).toBeVisible(); // row 2

  // Swapped: deck 1 is now the left one, with the synths.
  await openTab(r.page, "Device status");
  await status(r.page).getByRole("button", { name: "Swap decks" }).click();
  await expect(status(r.page)).toContainText("Decks: two");
  await openTab(r.page, "Deck");
  await pressDeckN(r.page, { deck: 1, key: at("S-1") });
  await expect(keyOnScreen(r.page, /^S-1 /)).toHaveAttribute("aria-pressed", "true");
});

test("the pedal's number pad opens on the right deck, and a press on the left closes it", async () => {
  const r = (running = await start({}, { count: 2 }));
  await expect(status(r.page)).toContainText("Decks: two");
  await h12Ready(r.page);
  await pressDeckN(r.page, { deck: 0, key: at("TB-3") });
  await expect(keyOnScreen(r.page, /^TB-3 /)).toHaveAttribute("aria-pressed", "true");
  await pressDeckN(r.page, { deck: 1, key: 3 }); // Pedal
  const right = deckOnScreen(r.page, "Right deck");
  await expect(right.getByRole("button", { name: "Digit 7" })).toBeVisible();
  await expect(deckOnScreen(r.page, "Left deck").getByRole("button", { name: /^S-1 / })).toBeVisible();
  await pressDeckN(r.page, { deck: 0, key: at("S-1") });
  await expect(keyOnScreen(r.page, /^S-1 /)).toHaveAttribute("aria-pressed", "true");
  await expect(right.getByRole("button", { name: "Digit 7" })).toHaveCount(0);
});
