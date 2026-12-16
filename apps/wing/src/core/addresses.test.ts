import { describe, expect, it } from "vitest";
import { config, fader, fx, input, insert, mainSend, mute, output, send, strip, stripPath } from "./addresses";

describe("addresses", () => {
  it("doesn't pad strip numbers", () => {
    expect(stripPath(strip("ch", 1))).toBe("/ch/1");
    expect(stripPath(strip("aux", 5))).toBe("/aux/5");
    expect(config(strip("bus", 11)).name).toEqual({ address: "/bus/11/name", type: "s" });
    expect(config(strip("ch", 40)).color.address).toBe("/ch/40/col");
  });

  it("refuses strips the Wing doesn't have", () => {
    expect(() => strip("ch", 0)).toThrow();
    expect(() => strip("ch", 41)).toThrow();
    expect(() => strip("aux", 9)).toThrow();
    expect(() => strip("bus", 1.5)).toThrow();
  });

  it("builds sends with their types", () => {
    const s = send(strip("aux", 3), 11);
    expect(s.on).toEqual({ address: "/aux/3/send/11/on", type: "i" });
    expect(s.level).toEqual({ address: "/aux/3/send/11/lvl", type: "f" });
    expect(s.mode).toEqual({ address: "/aux/3/send/11/mode", type: "s" });
    expect(() => send(strip("bus", 1), 3)).toThrow();
    expect(() => send(strip("ch", 1), 17)).toThrow();
  });

  it("builds mutes, faders, main sends and inputs", () => {
    expect(mute(strip("ch", 3)).address).toBe("/ch/3/mute");
    expect(fader(strip("main", 1)).address).toBe("/main/1/fdr");
    expect(mainSend(strip("bus", 2)).on.address).toBe("/bus/2/main/1/on");
    expect(() => mainSend(strip("main", 1))).toThrow();
    expect(input(strip("ch", 7)).group).toEqual({ address: "/ch/7/in/conn/grp", type: "s" });
    expect(input(strip("ch", 7)).useAlt.address).toBe("/ch/7/in/set/altsrc");
    expect(() => input(strip("bus", 1))).toThrow();
  });

  it("builds inserts, FX and outputs", () => {
    expect(insert(strip("ch", 15), "pre").slot).toEqual({ address: "/ch/15/preins/ins", type: "s" });
    expect(insert(strip("bus", 2), "post").on.address).toBe("/bus/2/postins/on");
    expect(() => insert(strip("aux", 1), "post")).toThrow();
    expect(fx(4).model.address).toBe("/fx/4/mdl");
    expect(fx(2).par("time")).toEqual({ address: "/fx/2/time", type: "f" });
    expect(() => fx(17)).toThrow();
    expect(output("LCL", 1).group.address).toBe("/io/out/LCL/1/grp");
    expect(output("AUX", 6).n.address).toBe("/io/out/AUX/6/in");
  });
});
