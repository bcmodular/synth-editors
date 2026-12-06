// Harness for the end-to-end tests (after apps/jv2080/e2e/jv.ts): launches the built app in Electron with a
// throwaway profile, a backups folder holding one made-up backup, and a temp folder standing in for /Volumes (where
// the S-1's drive appears), wired to the fake S-1 (fakeS1.ts).
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, expect } from "@playwright/test";
import type { ElectronApplication, Page } from "@playwright/test";
import { fileName, PATTERNS } from "../src/core/prm";
import { testPatternText } from "../src/core/testPattern";
import { installFakeS1, type FakeS1Init } from "./fakeS1";

const APP_DIR = fileURLToPath(new URL("..", import.meta.url));
const FAKE: FakeS1Init = { name: "S-1 (test)", channel: 3, pcChannel: 16 };
export const BACKUP_NAME = "2025-11-23";

// Pattern i's cutoff in the made-up backups: easy to tell apart.
export const cutoffIn = (i: number, offset = 0) => (i * 3 + offset) % 256;

export interface S1App {
  app: ElectronApplication;
  page: Page;
  dirs: { profile: string; library: string; volumes: string };
}

// A folder of 64 pattern files; `offset` changes every pattern's cutoff, `skip` leaves one out.
export async function writeBackup(dir: string, opts: { offset?: number; skip?: number } = {}) {
  await mkdir(dir, { recursive: true });
  for (let i = 0; i < PATTERNS; i++) {
    if (i === opts.skip) continue;
    await writeFile(path.join(dir, fileName(i)), testPatternText({ VCF_CUTOFF: cutoffIn(i, opts.offset), REVERB_TYPE: 2 }, { 1: [60] }));
  }
}

async function launch(dirs: S1App["dirs"]) {
  const env = Object.fromEntries(
    Object.entries(process.env).filter((e): e is [string, string] => e[1] !== undefined && e[0] !== "VITE_DEV_SERVER_URL"),
  );
  const extra = { E2E_HIDDEN: process.env.E2E_SHOW === "1" ? "0" : "1", S1_VOLUMES: dirs.volumes, S1_DRIVE_POLL_MS: "200" };
  const app = await electron.launch({ args: [APP_DIR, `--user-data-dir=${dirs.profile}`], env: { ...env, ...extra } });
  const page = await app.firstWindow();
  await page.waitForLoadState("domcontentloaded");
  return { app, page };
}

export async function start(): Promise<S1App> {
  const dirs = {
    profile: await mkdtemp(path.join(tmpdir(), "s1-e2e-profile-")),
    library: await mkdtemp(path.join(tmpdir(), "s1-e2e-library-")),
    volumes: await mkdtemp(path.join(tmpdir(), "s1-e2e-volumes-")),
  };
  await writeBackup(path.join(dirs.library, "Backups", BACKUP_NAME), { skip: 5 });
  const { app, page } = await launch(dirs);
  await page.addInitScript(installFakeS1, FAKE);
  await page.evaluate(([port, library]) => {
    localStorage.setItem("s1.in", port!);
    localStorage.setItem("s1.out", port!);
    localStorage.setItem("s1.libraryRoot", library!);
  }, [FAKE.name, dirs.library]);
  await page.reload();
  await page.locator(".topbar").waitFor();
  return { app, page, dirs };
}

export async function finish(t: S1App | undefined) {
  if (!t) return;
  await t.app.close();
  await Promise.all(Object.values(t.dirs).map((d) => rm(d, { recursive: true, force: true })));
}

type Fake = { sent: number[][]; sentAt: number[]; state: { pattern: number }; cc(n: number, v: number): void; pattern(p: number): void;
  clock(bpm: number): void; unplug(): void; plug(): void };
export const fake = <T>(page: Page, fn: (s1: Fake, arg: T) => unknown, arg: T) =>
  page.evaluate(([f, a]) => new Function("s1", "a", `return (${f})(s1, a)`)((window as unknown as { __fakeS1: Fake }).__fakeS1, a),
    [fn.toString(), arg] as const);

export const turnKnob = (page: Page, cc: number, value: number) => fake(page, (s1, [n, v]) => s1.cc(n!, v!), [cc, value]);
export const choosePatternOnS1 = (page: Page, p: number) => fake(page, (s1, n) => s1.pattern(n), p);
export const sentToS1 = (page: Page) => fake(page, (s1) => { s1.sentAt.splice(0); return s1.sent.splice(0); }, null) as Promise<number[][]>;
export const sendTimes = (page: Page) => fake(page, (s1) => s1.sentAt.slice(), null) as Promise<number[]>;

// UI handles.
export const knob = (page: Page, label: string, n = 0) => page.getByRole("slider", { name: label, exact: true }).nth(n);
export const patternShown = (page: Page) => page.getByTestId("pattern");
export const count = (page: Page, which: "live" | "backup" | "unknown") => page.locator(`[data-count=${which}]`);

export async function expectKnob(page: Page, label: string, text: string, source: string) {
  await expect(knob(page, label)).toHaveAttribute("aria-valuetext", text);
  await expect(knob(page, label)).toHaveAttribute("data-source", source);
}
