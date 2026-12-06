import { describe, expect, it } from "vitest";
import { createEditQueue, createPacer } from "./pacer";

describe("pacer", () => {
  it("spaces messages sent together, and sends a lone one at once", () => {
    let now = 100;
    const p = createPacer(3, () => now);
    expect([p.at(), p.at(), p.at()]).toEqual([100, 103, 106]);
    now = 200;
    expect(p.at()).toBe(200);
  });

  it("sends only the last message per key in a tick", () => {
    const sent: number[][] = [];
    let flush = () => {};
    const q = createEditQueue((m) => sent.push(m), (f) => { flush = f; });
    q.push("a", [1]);
    q.push("a", [2]);
    q.push("b", [3]);
    expect(sent).toEqual([]);
    flush();
    expect(sent).toEqual([[2], [3]]);
  });
});
