// Screen grabs for the README, taken against the fake H12 (made-up serial number). Not a test: run
// `npm run readme:shots -w @synth-editors/h12` to retake them after a UI change.
import { writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { finish, openTab, playH12, playLaunchkey, start, type H12App } from "./h12";
import { keysTo } from "./keysTo";

const OUT = fileURLToPath(new URL("../docs/images/", import.meta.url));
const WINDOW = { width: 900, height: 1100 };

let running: H12App | undefined;
test.afterAll(async () => finish(running));

// What the fake deck was last sent for each key and strip tile, as one picture: the 18 JPEGs turned back upright (the
// app turns them a quarter turn for the deck's screens), on a black faceplate.
async function deckShot(page: Page, deck: 0 | 1, name: string) {
  const url = await page.evaluate(async (n) => {
    type Fake = { deck: (n: number) => { images: Map<number, number[]> } };
    const images = (window as unknown as { __fakeDeck: Fake }).__fakeDeck.deck(n).images;
    const KEY = 96, GAP = 18, PAD = 22;
    const canvas = document.createElement("canvas");
    const TILE = 82, STRIP = PAD + 5 * KEY + 4 * GAP + 2 * GAP; // the strip's left edge
    canvas.width = STRIP + TILE + PAD;
    canvas.height = PAD * 2 + 3 * KEY + 2 * GAP;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#050506";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const place = async (id: number, x: number, y: number, size: number) => {
      const bytes = images.get(id);
      if (!bytes) return;
      const bitmap = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/jpeg" }));
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(Math.PI / 2); // back upright
      ctx.drawImage(bitmap, -size / 2, -size / 2, size, size);
      ctx.restore();
    };
    for (let index = 0; index < 15; index++) {
      const id = (4 - (index % 5)) * 3 + Math.floor(index / 5) + 1;
      await place(id, PAD + (index % 5) * (KEY + GAP) + KEY / 2, PAD + Math.floor(index / 5) * (KEY + GAP) + KEY / 2, KEY);
    }
    for (let row = 0; row < 3; row++) {
      await place(16 + row, STRIP + TILE / 2, PAD + row * (KEY + GAP) + KEY / 2, TILE);
    }
    return canvas.toDataURL("image/png");
  }, deck);
  await writeFile(path.join(OUT, `${name}.png`), Buffer.from(url.split(",")[1]!, "base64"));
}

const shot = async (page: Page, name: string, part: Locator) => {
  await page.mouse.move(0, 0);
  await part.screenshot({ path: path.join(OUT, `${name}.png`), scale: "css" });
};

// A few bars of the keys on the JV-2080's channel 8, and the mod wheel: what the Launchkey sends on channel 1, and
// the copy of what the H12 sends the JV.
async function play(page: Page) {
  const both = async (...bytes: number[]) => {
    await playLaunchkey(page, bytes[0]! & 0xf0, ...bytes.slice(1));
    await playH12(page, 8, (bytes[0]! & 0xf0) | 7, ...bytes.slice(1));
  };
  for (const note of [48, 55, 60, 63]) {
    await both(0x90, note, 96);
    await both(0x80, note, 0);
  }
  await both(0xb0, 1, 40);
  await both(0xe0, 0, 0x50);
}

test("README screenshots", async () => {
  // Sync: the Nome II's input lets Start/Stop through, the TR-8S and TB-3 on their own sequencers, the rest External.
  const external = Object.fromEntries([31, 54, 55, 56, 58].map((i) => [`2:${i}`, [0xe200]]));
  const settings = { "0:26": [1 << 1], "0:25": [1 << 1], "2:24": [0], "2:30": [0], "2:32": [0], ...external };
  const r = (running = await start({ settings }, { count: 2 }));
  await r.page.setViewportSize(WINDOW);
  await keysTo(r.page, "JV-2080");
  await r.page.getByRole("button", { name: "Up to ch 7 for JV-2080" }).click();
  await r.page.getByRole("button", { name: "Up to ch 8 for JV-2080" }).click();
  await expect(r.page.getByRole("button", { name: /^JV-2080 .*ch 8, the keys play it$/ })).toBeVisible();
  await openTab(r.page, "MIDI monitor");
  await r.page.getByLabel("Enable").click();
  await expect(r.page.getByLabel("Enable")).toBeChecked();
  await expect(r.page.locator(".monitor .note").first()).not.toContainText("not connected");
  await play(r.page);
  await expect(r.page.locator(".monitor tbody tr")).toHaveCount(24); // 20 MIDI rows, and App rows for the three switches (JV-2080, ch 7, ch 8) and the copy
  await shot(r.page, "monitor", r.page.locator(".panel.monitor"));
  await openTab(r.page, "Sync");
  await shot(r.page, "sync", r.page.locator(".panel.sync"));
  await openTab(r.page, "Deck");
  await r.page.setViewportSize({ ...WINDOW, width: 1520 }); // both decks side by side
  await shot(r.page, "targets", r.page.locator(".decks"));
  await deckShot(r.page, 0, "deck");
  await deckShot(r.page, 1, "deck-right");
});
