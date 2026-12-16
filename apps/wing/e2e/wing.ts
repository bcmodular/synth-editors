// Harness for the end-to-end tests: starts a fake desk (fakeWing.ts) and launches the built app in Electron with a
// throwaway profile, pointed at it. With "real", it talks to the desk at WING_HOST instead (the hardware tests).
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron } from "@playwright/test";
import type { ElectronApplication, Page } from "@playwright/test";
import { FakeWing, type FakeWingInit } from "./fakeWing";

const APP_DIR = fileURLToPath(new URL("..", import.meta.url));

export interface WingApp {
  app: ElectronApplication;
  page: Page;
  profile: string;
  fake: FakeWing | null;
}

// Not passed on from the shell: the dev server URL, and an address (each test sets its own, or none).
const DROPPED_ENV = new Set(["VITE_DEV_SERVER_URL", "WING_HOST", "WING_PROTOCOL"]);

export interface StartOptions {
  noHost?: boolean; // start with no address set, as on first run (the app finds the fake by discovery)
  protocol?: "native" | "osc"; // default: the app's own default (native); the hardware tests take WING_PROTOCOL
}

export async function start(init: FakeWingInit | "real" = {}, options: StartOptions = {}): Promise<WingApp> {
  const fake = init === "real" ? null : await FakeWing.start(init);
  const host = fake ? fake.host : process.env.WING_HOST;
  if (!host && !options.noHost) throw new Error("Set WING_HOST to the desk's address to run the hardware tests");
  const profile = await mkdtemp(path.join(tmpdir(), "wing-e2e-profile-"));
  const protocol = options.protocol ?? (fake ? undefined : process.env.WING_PROTOCOL);
  const env = Object.fromEntries(
    Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && !DROPPED_ENV.has(e[0])),
  );
  const app = await electron.launch({
    args: [APP_DIR, `--user-data-dir=${profile}`],
    env: {
      ...env,
      ...(options.noHost ? (fake ? { WING_DISCOVER_TO: host! } : {}) : { WING_HOST: host! }),
      ...(protocol ? { WING_PROTOCOL: protocol } : {}),
      WING_NO_REAL_DESK: fake ? "1" : "0",
      WING_FAKE_CLAUDE: "1", // the chat never reaches the real model from a test (chat.e2e.ts scripts its replies)
      E2E_HIDDEN: process.env.E2E_SHOW === "1" ? "0" : "1",
    },
  });
  const page = await app.firstWindow();
  return { app, page, profile, fake };
}

export async function finish(running: WingApp | undefined): Promise<void> {
  if (!running) return;
  await running.app.close();
  await running.fake?.stop();
  await rm(running.profile, { recursive: true, force: true });
}

// The facts list in the desk panel, as { label: value }.
export async function facts(page: Page): Promise<Record<string, string>> {
  await page.locator(".desk .facts").waitFor();
  const labels = await page.locator(".desk .facts dt").allInnerTexts();
  const values = await page.locator(".desk .facts dd").allInnerTexts();
  return Object.fromEntries(labels.map((l, i) => [l, values[i] ?? ""]));
}

export const status = (page: Page) => page.locator(".desk .facts dt:has-text('Status') + dd");

// The Setup tab, where the Rig panel is.
export const showSetup = (page: Page) => page.getByRole("tab", { name: "Setup" }).click();
