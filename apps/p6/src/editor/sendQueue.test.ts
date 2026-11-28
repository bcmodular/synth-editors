import { describe, expect, it } from "vitest";
import { createSendQueue } from "./sendQueue";

describe("send queue", () => {
  it("sends the last value of each CC once per frame", () => {
    const sent: number[][] = [];
    let flush = () => {};
    const q = createSendQueue((m) => sent.push(m), (f) => (flush = f));
    q.edit("21", [0xb3, 21, 10], "grains");
    q.edit("21", [0xb3, 21, 20], "grains");
    q.edit("25", [0xb3, 25, 5], "spread");
    expect(sent).toEqual([]);
    flush();
    expect(sent).toEqual([[0xb3, 21, 20], [0xb3, 25, 5]]);
  });

  it("spaces a bulk send out, and a newer one replaces it", () => {
    const sent: number[] = [];
    const timers: (() => void)[] = [];
    const q = createSendQueue((m) => sent.push(m[2]!), (f) => f(), (_ms, fn) => void timers.push(fn));
    q.bulk([1, 2, 3].map((v) => ({ msg: [0xb3, 1, v], label: "" })));
    expect(sent).toEqual([1]);
    timers.shift()!();
    q.bulk([9].map((v) => ({ msg: [0xb3, 1, v], label: "" })));
    timers.splice(0).forEach((t) => t());
    expect(sent).toEqual([1, 2, 9]);
  });
});
