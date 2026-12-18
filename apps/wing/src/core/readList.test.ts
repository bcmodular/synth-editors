import { describe, expect, it } from "vitest";
import { deskReadList } from "./readList";
import { readAll } from "./reader";

describe("deskReadList", () => {
  const list = deskReadList().map((p) => p.address);

  it("covers names, inputs, sends, inserts, FX and outputs", () => {
    for (const a of ["/ch/1/name", "/bus/16/col", "/aux/8/send/16/on", "/ch/40/send/15/mode", "/ch/40/send/1/lvl",
      "/ch/15/preins/ins", "/ch/15/postins/on", "/bus/3/preins/ins", "/fx/16/mdl", "/io/out/LCL/8/grp", "/io/out/AUX/6/in",
      "/ch/7/in/conn/grp", "/ch/7/in/set/altsrc", "/aux/2/in/set/srcauto", "/io/altsw", "/ch/1/tags", "/bus/2/main/1/on", "/dca/16/mute", "/mgrp/8/mute", "/main/1/fdr"]) {
      expect(list).toContain(a);
    }
  });

  it("reads each address once, and nothing the desk doesn't have", () => {
    expect(new Set(list).size).toBe(list.length);
    expect(list.some((a) => /^\/bus\/\d+\/send\//.test(a))).toBe(false); // bus-to-bus sends aren't used
    expect(list.some((a) => a.startsWith("/aux/") && a.includes("/postins/"))).toBe(false);
    expect(list.some((a) => /^\/(ch|aux|bus)\/0\d\//.test(a))).toBe(false); // numbers aren't padded
  });

  it("reads names before sends, so the panel fills in a useful order", () => {
    expect(list.indexOf("/bus/16/name")).toBeLessThan(list.indexOf("/ch/1/send/1/on"));
  });
});

describe("readAll", () => {
  const params = ["/a", "/b", "/c", "/d"].map((address) => ({ address, type: "i" as const }));

  it("reads everything, reports progress and lists what went unanswered", async () => {
    const seen: number[] = [];
    const result = await readAll(
      { read: async (p) => (p.address === "/c" ? Promise.reject(new Error("timeout")) : 1) },
      params,
      (p) => seen.push(p.done),
    );
    expect(result).toEqual({ done: 4, total: 4, missing: ["/c"] });
    expect(seen.at(-1)).toBe(4);
  });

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

  it("stops when aborted", async () => {
    const abort = new AbortController();
    abort.abort();
    expect((await readAll({ read: async () => 0 }, params, undefined, abort.signal)).done).toBe(0);
  });
});
