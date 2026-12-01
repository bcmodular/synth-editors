// The AJAZZ deck against a fake one (fakeDeck.ts) and the fake H12: it connects on its own and shows the 15 keys, a
// press on it switches target, a click in the app shows on it, and it comes back after being unplugged.
import { expect, test, type Page } from "@playwright/test";
import { deckCommands, deckImageStarts, deckReportSizes, finish, plugDeck, pressDeck, start, type H12App } from "./h12";

let running: H12App | undefined;
test.afterEach(async () => finish(running));

const keyOnScreen = (page: Page, name: RegExp | string) => page.locator(".deck-grid").getByRole("button", { name });
const status = (page: Page) => page.locator(".deck-status");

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

// Switches to TB-3 from the screen, and waits for the deck to show it.
async function onTb3(page: Page): Promise<number> {
  await keyOnScreen(page, /^TB-3 /).click();
  await expect(keyOnScreen(page, /^TB-3 /)).toHaveAttribute("aria-pressed", "true");
  return quiet(page);
}

// Every image key id the app sent since `from`, in order.
const imagesSince = async (page: Page, from: number) =>
  (await deckCommands(page)).slice(from).filter((c) => c.startsWith("BAT")).map((c) => Number(c.slice(4)));

test("connects on its own and shows all 15 keys, then one flush", async () => {
  const r = (running = await start({}, {}));
  await expect(status(r.page)).toContainText("Deck: AJAZZ AKP153E");
  await quiet(r.page);
  const commands = await deckCommands(r.page);
  expect(commands.slice(0, 4)).toEqual(["DIS", "LIG 70", "CLE", "STP"]);
  // The first batch, all 15 keys, and one flush after it (later batches redraw keys as the H12 is read).
  expect(commands.slice(4, 20).map((c) => c.split(" ")[0])).toEqual([...Array<string>(15).fill("BAT"), "STP"]);
  expect(new Set(await imagesSince(r.page, 0))).toEqual(new Set(Array.from({ length: 15 }, (_, i) => i + 1)));
  const starts = await deckImageStarts(r.page);
  expect(starts[13]).toEqual([0xff, 0xd8, 0xff]); // a JPEG
  expect(new Set(await deckReportSizes(r.page))).toEqual(new Set([512]));
});

// The key ids redrawn, each once, in order.
const redrawn = (ids: number[]) => [...new Set(ids)].sort((a, b) => a - b);

test("a press on the deck switches target, and only the changed keys are redrawn", async () => {
  const r = (running = await start({}, {}));
  const before = await onTb3(r.page);
  await pressDeck(r.page, 5); // TR-8S, row 2 on the left
  await expect(keyOnScreen(r.page, /^TR-8S /)).toHaveAttribute("aria-pressed", "true");
  await expect(r.page.getByRole("status")).toContainText("Switched to TR-8S");
  // TB-3 (id 13) and TR-8S (id 14) changed (TR-8S maybe twice: pending while the H12 is written, then lit); row 3
  // still shows sync modes, the same ones lit.
  await expect.poll(async () => redrawn(await imagesSince(r.page, before))).toEqual([13, 14]);
});

test("row 3 follows the device: the JV-2080's channels, picked on the deck", async () => {
  const r = (running = await start({}, {}));
  await onTb3(r.page);
  await pressDeck(r.page, 4); // JV-2080
  await expect(keyOnScreen(r.page, "ch 6 for JV-2080")).toHaveAttribute("aria-pressed", "true");
  await pressDeck(r.page, 13); // ch 9
  await expect(keyOnScreen(r.page, "ch 9 for JV-2080")).toHaveAttribute("aria-pressed", "true");
  await pressDeck(r.page, 4); // the lit device again: its sync modes
  await expect(keyOnScreen(r.page, /^External sync for JV-2080/)).toBeVisible();
});

test("a click in the app shows on the deck", async () => {
  const r = (running = await start({}, {}));
  const before = await onTb3(r.page);
  await keyOnScreen(r.page, /^Off /).click();
  await expect(keyOnScreen(r.page, /^Off /)).toHaveAttribute("aria-pressed", "true");
  // TB-3 and Off (id 2, maybe pending first) change, and row 3 goes blank (ids 15, 12, 9: the TB-3's sync modes).
  await expect.poll(async () => redrawn(await imagesSince(r.page, before))).toEqual([2, 9, 12, 13, 15]);
});

test("comes back after being unplugged, and redraws every key", async () => {
  const r = (running = await start({}, {}));
  await expect(status(r.page)).toContainText("Deck:");
  await quiet(r.page);
  await plugDeck(r.page, false);
  await expect(status(r.page)).toContainText("No deck");
  const before = (await deckCommands(r.page)).length;
  await plugDeck(r.page, true);
  await expect(status(r.page)).toContainText("Deck:");
  await expect.poll(() => imagesSince(r.page, before)).toHaveLength(15);
});

test("rev 2: 1024-byte reports, and a key's release does nothing", async () => {
  const r = (running = await start({}, { productId: 0x3010 }));
  await expect(status(r.page)).toContainText("AKP153E (rev 2)");
  await onTb3(r.page);
  expect(new Set(await deckReportSizes(r.page))).toEqual(new Set([1024]));
  await pressDeck(r.page, 5, false);
  await r.page.waitForTimeout(300);
  await expect(keyOnScreen(r.page, /^TB-3 /)).toHaveAttribute("aria-pressed", "true");
});

test("without a deck, says so and offers to connect one", async () => {
  const r = (running = await start());
  await expect(status(r.page)).toContainText("No deck");
  await expect(status(r.page).getByRole("button", { name: "Connect deck" })).toBeVisible();
});
