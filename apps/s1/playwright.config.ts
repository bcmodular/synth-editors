// End-to-end tests: the built app in Electron, against a fake S-1 (e2e/fakeS1.ts) and a temp folder standing in for
// its backup drive.
import { defineConfig } from "@playwright/test";

export default defineConfig({
  testDir: "e2e",
  testMatch: "*.e2e.ts",
  workers: 1, // one app at a time
  timeout: 30_000,
  reporter: "list",
});
