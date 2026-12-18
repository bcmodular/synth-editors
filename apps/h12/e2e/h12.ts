// Harness for the end-to-end tests: launches the built app in Electron with a throwaway profile. With a fake, the
// main process refuses real MIDI and HID, and the page gets the fake H12 (fakeH12.ts) and a fake WebHID with the deck
// unplugged unless asked for (fakeDeck.ts); without one (the hardware tests), it talks to the real H12, read-only.
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import type { ElectronApplication, Page } from "@playwright/test";
import { fakeDeckScript, type FakeDeckInit } from "./fakeDeck";
import { fakeMidiScript, type FakeH12Init, type FakeSent } from "./fakeH12";

const APP_DIR = fileURLToPath(new URL("..", import.meta.url));

export interface H12App {
  app: ElectronApplication;
  page: Page;
  profile: string;
}

// `extra`: more environment for the app, such as H12_WING_HOST for a fake Wing.
export async function start(fake: FakeH12Init | "real" = {}, deck: FakeDeckInit | false = false,
  extra: Record<string, string> = {}): Promise<H12App> {
  const profile = await mkdtemp(path.join(tmpdir(), "h12-e2e-profile-"));
  const downloads = path.join(profile, "downloads"); // where Save JSON saves, with no dialog
  await mkdir(downloads);
  const env = Object.fromEntries(
    Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && e[0] !== "VITE_DEV_SERVER_URL"),
  );
  const app = await electron.launch({
    args: [APP_DIR, `--user-data-dir=${profile}`],
    env: { ...env, H12_NO_REAL_MIDI: fake === "real" ? "0" : "1", E2E_HIDDEN: process.env.E2E_SHOW === "1" ? "0" : "1",
      H12_DOWNLOAD_DIR: downloads, ...extra },
  });
  const page = await app.firstWindow();
  if (fake !== "real") {
    await page.addInitScript({ content: fakeMidiScript(fake) });
    await page.addInitScript({ content: fakeDeckScript(deck) });
    await page.reload();
  }
  return { app, page, profile };
}

export async function finish(running: H12App | undefined): Promise<void> {
  if (!running) return;
  await running.app.close();
  await rm(running.profile, { recursive: true, force: true });
}

// Every message the app sent to the fake H12, oldest first.
export const sent = (page: Page): Promise<FakeSent[]> =>
  page.evaluate(() => (window as unknown as { __fakeH12: { sent: FakeSent[] } }).__fakeH12.sent);

// Shows one of the app's tabs: Deck (shown at first), Sync, MIDI monitor, Device status.
export const openTab = (page: Page, name: string): Promise<void> => page.getByRole("tab", { name }).click();

// The line under the deck saying what the last press did (found even while another tab is shown).
export const deckResult = (page: Page) => page.locator(".panel.targets [role='status']");

// The facts list in the H12 panel, as { label: value }.
export async function facts(page: Page): Promise<Record<string, string>> {
  await openTab(page, "Device status");
  await page.locator(".hub .facts").waitFor();
  const labels = await page.locator(".hub .facts dt").allInnerTexts();
  const values = await page.locator(".hub .facts dd").allInnerTexts();
  return Object.fromEntries(labels.map((l, i) => [l, values[i] ?? ""]));
}

type FakeMidi = { playNome: (b: number[]) => void; playLaunchkey: (b: number[]) => void };

// A message from the fake Nome II's clock port.
export const playNome = (page: Page, ...bytes: number[]): Promise<void> =>
  page.evaluate((b) => (window as unknown as { __fakeH12: FakeMidi }).__fakeH12.playNome(b), bytes);

// A message from the fake Launchkey's own MIDI output.
export const playLaunchkey = (page: Page, ...bytes: number[]): Promise<void> =>
  page.evaluate((b) => (window as unknown as { __fakeH12: FakeMidi }).__fakeH12.playLaunchkey(b), bytes);

// What the app sent to one port, oldest first.
export const sentTo = async (page: Page, port: string): Promise<FakeSent[]> =>
  (await sent(page)).filter((m) => m.port === port);

// A setting the fake H12 holds now ("setting:index"), or undefined if never set.
export const fakeSetting = (page: Page, key: string): Promise<number[] | undefined> =>
  page.evaluate((k) => (window as unknown as { __fakeH12: { setting: (k: string) => number[] | undefined } })
    .__fakeH12.setting(k), key);

// The setting writes the app sent to the fake H12, as "setting:index", oldest first.
export const settingWrites = async (page: Page): Promise<string[]> =>
  (await sent(page)).filter((m) => m.data[0] === 0xf0 && m.data[6] === 0x03).map((m) => `${m.data[7]}:${m.data[9]}`);

// A message arriving from the fake H12 on one of its USB-C cables ("H12MIDI-Pro Port <cable>").
export const playH12 = (page: Page, cable: number, ...bytes: number[]): Promise<void> =>
  page.evaluate(([c, b]) => (window as unknown as { __fakeH12: { playH12: (c: number, b: number[]) => void } })
    .__fakeH12.playH12(c as number, b as number[]), [cable, bytes] as const);

// One of two fake decks: what the harness uses of it.
interface OneFakeDeck {
  commands: string[];
  press: (index: number) => void;
  plug: (on: boolean) => void;
}

interface FakeDeck {
  commands: string[];
  images: Map<number, number[]>;
  sizes: number[];
  editors: string[];
  press: (index: number, pressed?: boolean) => void;
  plug: (on: boolean) => void;
  deck: (n: DeckNo) => OneFakeDeck;
}

// The commands the app sent the first fake deck (the left one), oldest first: "DIS", "LIG 70", "BAT 13" (key id 13), "STP"…
export const deckCommands = (page: Page): Promise<string[]> => page.evaluate(() =>
  (window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.commands.slice());

// The sizes of the reports the app sent the deck.
export const deckReportSizes = (page: Page): Promise<number[]> => page.evaluate(() =>
  (window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.sizes.slice());

// The first bytes of the image last sent to each key id.
export const deckImageStarts = (page: Page): Promise<Record<number, number[]>> => page.evaluate(() =>
  Object.fromEntries([...(window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.images].map(([id, b]) => [id, b.slice(0, 3)])));

// Presses a key of the first fake deck (the left one), numbered row by row from the top left (0–14).
export const pressDeck = (page: Page, index: number, pressed = true): Promise<void> =>
  page.evaluate(([i, p]) => (window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.press(i as number, p as boolean),
    [index, pressed]);

export const plugDeck = (page: Page, on: boolean): Promise<void> =>
  page.evaluate((o) => (window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.plug(o), on);

// One of two fake decks, as the fake numbers them (not left or right: that's the main process's choice).
export type DeckNo = 0 | 1;

// A key on one of two fake decks, as numbered on that deck.
export interface DeckKey {
  deck: DeckNo;
  key: number;
}

// With two fake decks: presses a key on one of them.
export const pressDeckN = (page: Page, k: DeckKey): Promise<void> =>
  page.evaluate((at) => (window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.deck(at.deck).press(at.key), k);

// With two fake decks: unplugs one of them, or plugs it back in.
export const plugDeckN = (page: Page, at: { deck: DeckNo; on: boolean }): Promise<void> =>
  page.evaluate((a) => (window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.deck(a.deck).plug(a.on), at);

// The commands deck `n` was sent.
export const deckCommandsN = (page: Page, n: DeckNo): Promise<string[]> =>
  page.evaluate((d) => (window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.deck(d).commands.slice(), n);

// The editors the page asked the main process to open, in order.
export const editorsOpened = (page: Page): Promise<string[]> => page.evaluate(() =>
  (window as unknown as { __fakeDeck: FakeDeck }).__fakeDeck.editors.slice());
