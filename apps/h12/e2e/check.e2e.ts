// The read-only check (docs/h12-spec.md, test 1) against the fake H12: finds the SysEx port, shows the firmware
// and preset, reports problems, and never writes.
import { expect, test } from "@playwright/test";
import { facts, finish, start, type H12App } from "./h12";

let running: H12App | undefined;
test.afterEach(async () => finish(running));

test("warns about old firmware and another preset", async () => {
  const r = (running = await start({ firmware: 0x46, preset: 1 }));
  const f = await facts(r.page);
  expect(f.Firmware).toContain("4.6: older than 4.7");
  expect(f.Preset).toContain("2: switch to preset 1");
});

test("reports an answer with a wrong checksum", async () => {
  const r = (running = await start({ corruptPreset: true }));
  await expect(r.page.locator(".problems")).toContainText("Current preset: the answer's checksum is wrong");
});
