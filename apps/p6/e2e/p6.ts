// Harness for the end-to-end tests (after apps/jv2080/e2e/jv.ts): launches the built app in Electron with a throwaway
// profile, a fake P-6 MIDI port (fakeP6.ts), Chromium's fake audio input, a temp folder standing in for the P-6's drive
// (P6_DRIVE) and another answering the file dialogs (P6_PICK).
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, expect } from "@playwright/test";
import type { ElectronApplication, Page } from "@playwright/test";
import { encodeWav } from "../src/core/render";
import { installFakeP6 } from "./fakeP6";

const APP_DIR = fileURLToPath(new URL("..", import.meta.url));
export const FAKE_PORT = "P-6 (test)";

export interface P6App {
  app: ElectronApplication;
  page: Page;
  profile: string;
  drive: string; // stands in for /Volumes/P-6
  pick: string; // what the file dialogs answer
}

// A short stereo test tone as a WAV.
export function toneWav(seconds: number, rate = 48000, hz = 220) {
  const n = Math.round(seconds * rate);
  const ch = Float32Array.from({ length: n }, (_, i) => 0.5 * Math.sin((2 * Math.PI * hz * i) / rate));
  return encodeWav({ rate, channels: [ch, ch] });
}

async function launch(t: Omit<P6App, "app" | "page">) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && e[0] !== "VITE_DEV_SERVER_URL"),
  );
  const app = await electron.launch({
    args: [APP_DIR, `--user-data-dir=${t.profile}`, "--use-fake-device-for-media-stream", "--use-fake-ui-for-media-stream"],
    env: { ...env, E2E_HIDDEN: process.env.E2E_SHOW === "1" ? "0" : "1", P6_DRIVE: t.drive, P6_PICK: t.pick },
  });
  const page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  await page.addInitScript(installFakeP6, { name: FAKE_PORT });
  await page.reload();
  await page.getByTestId("top").waitFor();
  expect(await page.evaluate(() => "__fakeP6" in window)).toBe(true);
  return { app, page };
}

export async function start(opts: { mountDrive?: boolean } = {}): Promise<P6App> {
  const profile = await mkdtemp(path.join(tmpdir(), "p6-e2e-profile-"));
  const drive = await mkdtemp(path.join(tmpdir(), "p6-e2e-drive-"));
  const pick = await mkdtemp(path.join(tmpdir(), "p6-e2e-pick-"));
  if (opts.mountDrive !== false) await mkdir(path.join(drive, "IMPORT"));
  await writeFile(path.join(pick, "a tone.wav"), toneWav(1));
  await writeFile(path.join(pick, "b tone.wav"), toneWav(8));
  const base = { profile, drive, pick };
  return { ...base, ...(await launch(base)) };
}

export async function relaunch(t: P6App): Promise<P6App> {
  await t.app.close();
  return { ...t, ...(await launch(t)) };
}

export async function finish(t: P6App | undefined) {
  if (!t) return;
  await t.app.close();
  await Promise.all([t.profile, t.drive, t.pick].map((d) => rm(d, { recursive: true, force: true })));
}

// Every message the fake P-6 has been sent.
export const sentToP6 = (page: Page) =>
  page.evaluate(() => (window as unknown as { __fakeP6: { sent: number[][] } }).__fakeP6.sent.map((m) => [...m]));

// Wait until the P-6 has been sent CC `cc` = `value` on `channel` (1-based).
export async function expectCc(page: Page, channel: number, cc: number, value: number) {
  await expect.poll(async () => (await sentToP6(page)).some((m) => m[0] === 0xb0 + channel - 1 && m[1] === cc && m[2] === value)).toBe(true);
}
