import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeWing } from "../../e2e/fakeWing";
import { SETTLE_MS } from "../core/applier";
import { run } from "./setup";

let fake: FakeWing | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await fake?.stop();
  fake = undefined;
});

// The fake desk has a write at once, so the applier's pause before each read-back is skipped: it was 5 s of this test.
function skipSettling() {
  const wait = globalThis.setTimeout;
  vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => wait(fn, ms === SETTLE_MS ? 0 : ms)) as typeof setTimeout);
}

const writes = () => fake!.native.requests.filter((r) => r.kind === "write");

describe("npm run wing:setup, against the fake desk over TCP", () => {
  it("checks without writing, then applies with every change read back and matches", async () => {
    skipSettling();
    fake = await FakeWing.start();
    const before = await run([], fake.host);
    expect([before.code, before.out[0]]).toEqual([1, expect.stringMatching(/^\d+ settings differ from the rig file; \d+ match:$/)]);
    expect(before.out).toContain('  channels: ch 9 named "TR-8S" (now "Guitar")');
    expect(writes()).toEqual([]);

    const applying = await run(["--apply"], fake.host);
    expect(applying.out).toEqual([expect.stringMatching(/^Applied \d+ changes, all read back\.$/), expect.stringMatching(/^The desk matches the rig file \(\d+ settings checked\)\.$/)]);
    expect(applying.code).toBe(0);
    expect([fake.get("/ch/9/name"), fake.get("/io/out/LCL/1/grp"), fake.get("/cfg/solo/mon")]).toEqual(["TR-8S", "MON", "PH+SPK"]);
    expect(writes().filter((w) => w.address.endsWith("/icon"))).toEqual([]);

  });
});
