import { describe, expect, it, vi } from "vitest";
import { DeskCache } from "./cache";
import { blob, float, int, str } from "@synth-editors/osc";

describe("DeskCache", () => {
  it("takes notifications and read answers, and reports changes once", () => {
    const cache = new DeskCache();
    const seen = vi.fn();
    cache.onChange(seen);
    expect(cache.take({ address: "/ch/1/send/3/lvl", args: [float(0.5)] })).toBe(true);
    cache.take({ address: "/ch/1/send/3/lvl", args: [float(0.5)] });
    cache.take({ address: "/ch/1/name", args: [str("Volca Kick")] });
    cache.take({ address: "/ch/1/fdr", args: [str("-3.0"), float(0.675), float(-3)] });
    expect(cache.get("/ch/1/send/3/lvl")).toBe(0.5);
    expect(seen.mock.calls).toEqual([["/ch/1/send/3/lvl", 0.5], ["/ch/1/name", "Volca Kick"], ["/ch/1/fdr", -3]]);
  });

  it("leaves the desk's identity, blobs and other messages alone", () => {
    const cache = new DeskCache();
    expect(cache.take({ address: "/?", args: [str("WING,1.2.3.4,Studio,wing-rack,S1,3.0.5")] })).toBe(false);
    expect(cache.take({ address: "node", args: [str("/ch/01/config ...")] })).toBe(false);
    expect(cache.take({ address: "/meters/1", args: [blob(new Uint8Array(4))] })).toBe(false);
    expect(cache.take({ address: "/x", args: [int(1), int(2)] })).toBe(false);
    expect(cache.take({ address: "/x", args: [] })).toBe(false);
    expect(cache.size).toBe(0);
  });

  it("stops telling a listener once it unsubscribes, and clears", () => {
    const cache = new DeskCache();
    const seen = vi.fn();
    const off = cache.onChange(seen);
    off();
    cache.set("/a", 1);
    expect(seen).not.toHaveBeenCalled();
    cache.clear();
    expect(cache.entries()).toEqual([]);
  });
});
