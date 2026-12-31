import { afterEach, describe, expect, it, vi } from "vitest";
import { FakeWing } from "../../e2e/fakeWing";
import { SETTLE_MS } from "../core/applier";
import { run } from "./set";

let fake: FakeWing | undefined;
afterEach(async () => {
  vi.restoreAllMocks();
  await fake?.stop();
  fake = undefined;
});

describe("npm run wing:set, against the fake desk over TCP", () => {
  it("changes a setting over the native protocol and reads it back", async () => {
    const wait = globalThis.setTimeout; // the fake desk has a write at once: no pause before the read-back
    vi.spyOn(globalThis, "setTimeout").mockImplementation(((fn: () => void, ms?: number) => wait(fn, ms === SETTLE_MS ? 0 : ms)) as typeof setTimeout);
    fake = await FakeWing.start();
    expect(await run(["channel-solo-tap", "AFL"], fake.host)).toEqual({ out: ["channel-solo-tap: PFL → AFL, read back"], code: 0 });
    expect(fake.get("/cfg/solo/chtap")).toBe("AFL");
    expect(await run(["speakers-pfl-dim", "0"], fake.host)).toEqual({ out: ["speakers-pfl-dim: 12 dB → 0 dB, read back"], code: 0 });
    expect(fake.native.requests.filter((r) => r.kind === "write").map((r) => r.address)).toEqual(["/cfg/solo/chtap", "/cfg/mon/2/pfldim"]);
  });

  it("refuses what isn't a named setting, and says how to call it", async () => {
    fake = await FakeWing.start();
    const refused = await run(["/ch/1/fdr", "0"], fake.host);
    expect([refused.code, refused.out[0]]).toEqual([1, expect.stringMatching(/^No setting/)]);
    expect(fake.native.requests.filter((r) => r.kind === "write")).toEqual([]);
    expect((await run(["phones-dim"], fake.host)).code).toBe(2);
    expect((await run([], undefined)).code).toBe(2);
  });
});
