// The AJAZZ deck against a fake one (fakeDeck.ts) and the fake H12: it connects on its own and shows the 15 keys, a
// press on it switches target, a click in the app shows on it, and it comes back after being unplugged.
import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import { keyId } from "../src/core/deckProtocol";
import {
  deckCommands, deckCommandsN, deckImageStarts, deckReportSizes, deckResult, editorsOpened, finish, openTab, plugDeck,
  pressDeck, pressDeckN, start, type H12App,
} from "./h12";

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

// Switches to TB-3 from the screen, and waits for the deck to show it.
async function onTb3(page: Page): Promise<number> {
  await keyOnScreen(page, /^TB-3 /).click();
  await expect(keyOnScreen(page, /^TB-3 /)).toHaveAttribute("aria-pressed", "true");
  return quiet(page);
}

// Every image key id the app sent since `from`, in order.
const imagesSince = async (page: Page, from: number) =>
  (await deckCommands(page)).slice(from).filter((c) => c.startsWith("BAT")).map((c) => Number(c.slice(4)));

test("connects on its own and shows all 15 keys and the strip's 3 tiles, then one flush", async () => {
  const r = (running = await start({}, {}));
  await expect(status(r.page)).toContainText("Deck: AJAZZ AKP153E");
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

test("a press on the deck switches target, and only the changed keys are redrawn", async () => {
  const r = (running = await start({}, {}));
  const before = await onTb3(r.page);
  await pressDeck(r.page, at("TR-8S"));
  await expect(keyOnScreen(r.page, /^TR-8S /)).toHaveAttribute("aria-pressed", "true");
  await expect(deckResult(r.page)).toContainText("Switched to TR-8S");
  // TB-3 and TR-8S changed (TR-8S maybe twice: pending while the H12 is written, then lit); row 3 still shows sync
  // modes, the same ones lit. On the strip, the channel (16) and the H12, writing then ready (18).
  await expect.poll(async () => redrawn(await imagesSince(r.page, before)))
    .toEqual(redrawn([idOf("TB-3"), idOf("TR-8S"), 16, 18]));
});

test("row 3 follows the device: ▼ ▲ step the JV-2080's channels, shown on the strip", async () => {
  const r = (running = await start({}, {}));
  await onTb3(r.page);
  await pressDeck(r.page, at("JV-2080"));
  await expect(keyOnScreen(r.page, /^JV-2080 .*ch 6$/)).toHaveAttribute("aria-pressed", "true");
  await pressDeck(r.page, 12); // ▲ (the channel is between ▼ and ▲)
  await expect(keyOnScreen(r.page, /^JV-2080 .*ch 7$/)).toHaveAttribute("aria-pressed", "true");
  await expect(r.page.locator(".deck-strip .tile").first()).toHaveAttribute("aria-label", /ch 7/);
  await pressDeck(r.page, at("JV-2080")); // the lit device again: its sync modes
  await expect(keyOnScreen(r.page, /^External sync for JV-2080/)).toBeVisible();
});

test("a click in the app shows on the deck", async () => {
  const r = (running = await start({}, {}));
  const before = await onTb3(r.page);
  await keyOnScreen(r.page, /^DAW /).click();
  await expect(keyOnScreen(r.page, /^DAW /)).toHaveAttribute("aria-pressed", "true");
  // TB-3 and DAW (id 3, bottom right; maybe pending first) change, row 3 goes blank (ids 15, 12, 9: the TB-3's sync
  // modes), and so does the strip: DAW, no sync, writing then ready (16–18).
  await expect.poll(async () => redrawn(await imagesSince(r.page, before)))
    .toEqual(redrawn([idOf("TB-3"), 3, 9, 12, 15, 16, 17, 18]));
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

test("without a deck, says so and offers to connect one", async () => {
  const r = (running = await start());
  await r.page.getByRole("tab", { name: "Device status" }).click();
  await expect(status(r.page)).toContainText("No deck");
  await expect(status(r.page).getByRole("button", { name: "Connect deck" })).toBeVisible();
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

test("one deck: choosing a synth with an editor doesn't open it", async () => {
  const r = (running = await start({}, {}));
  await onTb3(r.page);
  await pressDeck(r.page, at("JV-2080"));
  await expect(keyOnScreen(r.page, /^JV-2080 /)).toHaveAttribute("aria-pressed", "true");
  expect(await editorsOpened(r.page)).toEqual([]);
});

test("two decks: choose on the left, Keys → here and Editor on the right, the strip on the left, Swap decks", async () => {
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
  // The keys to the TB-3, from the window: chosen on the left, Keys → here on the right (unless already there).
  await keyOnScreen(r.page, /^TB-3 /).click();
  const toTb3 = right.getByRole("button", { name: "Keys to TB-3" });
  if (await toTb3.count()) await toTb3.click();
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
  await pressDeckN(r.page, { deck: 1, key: 4 }); // Editor
  await expect.poll(() => editorsOpened(r.page)).toEqual(["jv2080"]);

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
