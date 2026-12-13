import { describe, expect, it } from "vitest";
import studio from "../../rig/studio.json";
import { cardTargets } from "./cardRouting";
import { desiredTargets } from "./desired";
import { parseRigFile } from "./rigFile";

const rig = parseRigFile(studio);
const targets = desiredTargets(rig);
const value = (address: string) => targets.find((t) => t.param.address === address)?.value;

describe("desiredTargets for the studio rig", () => {
  it("routes every channel through its own user-in slot", () => {
    expect(value("/config/routing/IN/1-8")).toBe(20);
    expect(value("/config/routing/IN/25-32")).toBe(23);
    const slot = (n: number) => value(`/config/userrout/in/${String(n).padStart(2, "0")}`);
    // XLR 1-2, the JV-2080's mix on XLR 9-10, XLR 5-6; SD16 5-6, 9-12 and 8; the mic on XLR 15; SD16 3-4, 1-2 and 7
    expect(Array.from({ length: 19 }, (_, i) => slot(i + 1))).toEqual([1, 2, 9, 10, 5, 6, 37, 38, 41, 42, 43, 44, 15, 40, 35, 36, 33, 34, 39]);
    expect(slot(20)).toBe(166); // the King Rat on aux in 6
    expect(value("/config/userrout/in/21")).toBe(129); // DAW 1-2's left side on card in 1
    expect(value("/config/userrout/in/32")).toBe(140); // DAW 12 on card in 12
  });

  it("names, links and colours channels, and mutes and whitens the aux strips", () => {
    expect(value("/ch/15/config/name")).toBe("TB-3");
    expect(value("/ch/16/config/name")).toBe("TB-3");
    expect(value("/config/chlink/15-16")).toBe(1);
    expect(value("/config/chlink/11-12")).toBe(0); // the TR-8S kick and out 2 are mono
    expect(value("/ch/11/config/name")).toBe("TR-8S Kick");
    expect(value("/ch/05/config/name")).toBe("iPad");
    const links = ["21-22", "27-28", "29-30", "31-32"].map((p) => value(`/config/chlink/${p}`));
    expect(links).toEqual([1, 1, 0, 0]); // DAW: 4 pairs (the computer's own audio on the first), then 4 mono
    expect([value("/ch/21/config/name"), value("/ch/22/config/name"), value("/ch/29/config/name"), value("/ch/32/config/name")]).toEqual(["DAW 1-2", "DAW 1-2", "DAW 9", "DAW 12"]);
    expect(value("/config/chlink/19-20")).toBe(0); // TD-3 and King Rat are both mono
    expect(value("/ch/20/config/color")).toBe(4); // BL
    expect(value("/ch/01/config/color")).toBe(2); // GN, a synth
    expect(value("/auxin/05/mix/on")).toBe(0);
    expect(value("/auxin/05/config/name")).toBe("");
    expect(value("/auxin/05/config/color")).toBe(7); // WH
    expect(value("/auxin/07/mix/on")).toBeUndefined(); // USB L/R left alone
  });

  it("sets bus names, links, taps and outputs: each device's feed has its return's numbers", () => {
    expect(value("/bus/09/config/name")).toBe("To King Rat");
    expect(value("/bus/11/config/name")).toBe("To SP-404");
    expect(value("/bus/13/config/name")).toBe("To iPad");
    expect(value("/config/buslink/1-2")).toBe(1);
    expect(value("/config/buslink/9-10")).toBe(0); // King Rat is mono
    expect(value("/ch/01/mix/11/type")).toBe(3); // pre
    expect(value("/ch/01/mix/13/type")).toBe(3); // pre
    expect(value("/fxrtn/08/mix/03/type")).toBe(4); // post
    expect(value("/ch/01/mix/12/type")).toBeUndefined();
    expect(value("/outputs/aux/06/src")).toBe(12); // bus 9, King Rat
    expect([value("/outputs/main/07/src"), value("/outputs/main/08/src")]).toEqual([14, 15]); // bus 11-12 → SP-404
    expect([value("/outputs/main/05/src"), value("/outputs/main/06/src")]).toEqual([16, 17]); // bus 13-14 → iPad
  });

  it("unnames the spare buses and switches off unused outputs the card doesn't take", () => {
    expect(value("/bus/10/config/name")).toBe("");
    expect(value("/bus/15/config/color")).toBe(7);
    expect(value("/bus/15/mix/on")).toBeUndefined(); // only aux strips are muted
    expect(targets.find((t) => t.param.address === "/outputs/main/02/src")?.what).toBe("XLR out 2 off (nothing plugged in)");
    expect(value("/outputs/main/04/src")).toBe(0);
  });

  it("feeds FX 1-4 from buses 1-8 and sets their default effects, the type before its parameters", () => {
    expect(value("/fx/1/source/l")).toBe(1);
    expect(value("/fx/2/source/l")).toBe(3);
    expect(value("/fx/4/source/r")).toBe(8);
    expect([1, 2, 3, 4].map((n) => value(`/fx/${n}/type`))).toEqual([1, 2, 0, 10]); // AMBI, RPLT, HALL, DLY
    const decay = targets.find((t) => t.param.address === "/fx/3/par/02")!;
    expect(decay.what).toBe("FX 3 Decay 4 s");
    expect(decay.resetBy).toBe("/fx/3/type");
    expect(decay.tolerance).toBeGreaterThan(0);
    const fx = targets.filter((t) => t.area === "fx").map((t) => t.param.address);
    expect(fx.indexOf("/fx/3/type")).toBeLessThan(fx.indexOf("/fx/3/par/02"));
    expect(targets.some((t) => t.param.address === "/fx/4/par/02")).toBe(false); // the tempo button owns the delay's Time
  });

  it("never sets phantom power, gain, the main bus, sends or any fader but a bus master", () => {
    const off = /headamp|\/main\/st|\/mix\/\d+\/(on|level)$/;
    const channelFader = (a: string) => a.endsWith("/mix/fader") && !a.startsWith("/bus/");
    expect(targets.filter((t) => off.test(t.param.address) || channelFader(t.param.address))).toEqual([]);
  });

  it("sets the bus masters to 0 dB, after everything else", () => {
    const masters = targets.filter((t) => t.param.address.startsWith("/bus/") && t.param.address.endsWith("/mix/fader"));
    expect(masters.map((t) => t.param.address.slice(5, 7))).toEqual(["01", "02", "03", "04", "05", "06", "07", "08", "09", "11", "12", "13", "14"]);
    expect(masters[2]).toMatchObject({ step: 6, what: "bus 3 master at 0 dB" });
  });

  it("sets each address once", () => {
    const addresses = targets.map((t) => t.param.address);
    expect(new Set(addresses).size).toBe(addresses.length);
  });
});

describe("cardTargets", () => {
  const card = cardTargets(rig);
  const v = (address: string) => card.find((t) => t.param.address === address)?.value;

  it("sends ch 1-16 direct outs, post-fader, through P16", () => {
    expect(v("/config/routing/CARD/1-8")).toBe(22);
    expect(v("/config/routing/CARD/9-16")).toBe(23);
    expect(v("/outputs/p16/01/src")).toBe(26);
    expect(v("/outputs/p16/16/src")).toBe(41);
    expect(v("/outputs/p16/01/pos")).toBe(8);
  });

  it("sends card 17-32 through user-out slots, Outputs 9-16 first, then the unused outputs, never ones the buses use", () => {
    expect(v("/config/routing/CARD/17-24")).toBe(28);
    expect(v("/config/routing/CARD/25-32")).toBe(29);
    expect(v("/config/userrout/out/17")).toBe(177); // Outputs 9
    expect(v("/outputs/main/09/src")).toBe(42); // ch 17 direct
    expect(v("/config/userrout/out/21")).toBe(0); // card 21 unused
    expect(v("/outputs/main/13/src")).toBe(66); // card 23 = FX rtn 1
    expect(v("/config/userrout/out/27")).toBe(201); // aux out 1
    expect(v("/config/userrout/out/31")).toBe(205); // aux out 5
    expect(v("/outputs/aux/05/src")).toBe(1); // main L
    expect(v("/outputs/main/01/src")).toBe(2); // main R, on XLR out 1
    for (const n of [5, 6, 7, 8]) expect(v(`/outputs/main/0${n}/src`)).toBeUndefined(); // the sampler feeds
    expect(v("/outputs/aux/06/src")).toBeUndefined(); // the King Rat
  });

  it("says when there are too few free outputs", () => {
    const greedy = { ...rig, cardOut: Array.from({ length: 16 }, (_, i) => ({ card: 17 + i, source: { kind: "ch" as const, n: 1 }, tap: "post" as const })) };
    const busy = { ...greedy, buses: [{ ...rig.buses[0]!, buses: [1, 2, 3], outputs: [{ kind: "main" as const, n: 9 }, { kind: "main" as const, n: 10 }, { kind: "main" as const, n: 11 }] }] };
    expect(() => cardTargets(busy)).toThrow("No free output left");
  });
});
