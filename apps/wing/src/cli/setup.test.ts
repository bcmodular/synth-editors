import { afterEach, describe, expect, it } from "vitest";
import { FakeWing } from "../../e2e/fakeWing";
import { run } from "./setup";

let fake: FakeWing | undefined;
afterEach(async () => {
  await fake?.stop();
  fake = undefined;
});

const writes = () => fake!.native.requests.filter((r) => r.kind === "write");

describe("npm run wing:setup, against the fake desk over TCP", () => {
  it("checks without writing, applies with every change read back, and then matches", async () => {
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

    const count = writes().length;
    expect((await run(["--apply"], fake.host)).code).toBe(0); // nothing left to write
    expect(writes()).toHaveLength(count);
  }, 90_000);

  it("takes only --apply, and needs the desk's address", async () => {
    expect((await run(["--force"], "127.0.0.1:1")).code).toBe(2);
    expect((await run(["--apply", "now"], "127.0.0.1:1")).code).toBe(2);
    expect((await run([], undefined)).code).toBe(2);
  });
});
