// The AJAZZ decks against fake ones (fakeDeck.ts) and the fake H12: they connect on their own and show their 15 keys,
// a press does what a click does, a click in the app shows on them, and they come back after being unplugged. One
// fake deck is the left one (the synths); the right one's keys are then only in the window.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { deckCommands, deckReportSizes, finish, openTab, plugDeck, pressDeck, start, type H12App } from "./h12";
import { keysTo } from "./keysTo";

let running: H12App | undefined;
test.afterEach(async () => finish(running));

const keyOnScreen = (page: Page, name: RegExp | string) => page.locator(".deck-grid").getByRole("button", { name });
const status = (page: Page) => page.locator(".deck-status");

// A device key's index (row by row) and its id on the deck, by label: rows 1–2 follow src/deck.json.
const deck = JSON.parse(readFileSync(new URL("../src/deck.json", import.meta.url), "utf8")) as { label: string }[];
const at = (label: string) => deck.findIndex((e) => e.label === label);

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

// The key ids redrawn, each once, in order.

test("rev 2: 1024-byte reports, and a key's release does nothing", async () => {
  const r = (running = await start({}, { productId: 0x3010 }));
  await expect(status(r.page)).toContainText("AKP153E (rev 2)");
  await onTb3(r.page);
  expect(new Set(await deckReportSizes(r.page))).toEqual(new Set([1024]));
  await pressDeck(r.page, at("TR-8S"), false);
  await r.page.waitForTimeout(300);
  await expect(keyOnScreen(r.page, /^TB-3 /)).toHaveAttribute("aria-pressed", "true");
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

// What the window shows of one deck of two.

// The H12 has been read (presses that write count from here): the left deck's H12 tile says Ready.

