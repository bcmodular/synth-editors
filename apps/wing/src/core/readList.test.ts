import { describe, expect, it } from "vitest";
import { deskReadList } from "./readList";
import { readAll } from "./reader";

describe("deskReadList", () => {
  const list = deskReadList().map((p) => p.address);

  it("reads each address once, and nothing the desk doesn't have", () => {
    expect(new Set(list).size).toBe(list.length);
    expect(list.some((a) => /^\/bus\/\d+\/send\//.test(a))).toBe(false); // bus-to-bus sends aren't used
    expect(list.some((a) => a.startsWith("/aux/") && a.includes("/postins/"))).toBe(false);
    expect(list.some((a) => /^\/(ch|aux|bus)\/0\d\//.test(a))).toBe(false); // numbers aren't padded
  });
});

describe("readAll", () => {
  it("keeps no more than 16 reads in flight", async () => {
    let inFlight = 0;
    let most = 0;
    const many = Array.from({ length: 100 }, (_, i) => ({ address: `/x/${i}`, type: "i" as const }));
    await readAll({
      read: async () => {
        most = Math.max(most, ++inFlight);
        await new Promise((r) => setTimeout(r, 1));
        inFlight--;
        return 0;
      },
    }, many);
    expect(most).toBe(16);
  });
});
