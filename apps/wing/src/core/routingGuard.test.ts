import { describe, expect, it } from "vitest";
import studioFile from "../../rig/studio.json";
import { parseRigFile } from "./rigFile";
import { driftKey, routingDrift, routingTargets } from "./routingGuard";
import { desiredTargets, SETUP_ALLOWED } from "./setupPlan";
import type { DeskValue } from "./value";

const rig = parseRigFile(studioFile);

// A desk set up as the rig file asks, which can then be changed.
function setUp() {
  const values = new Map<string, DeskValue>();
  const get = (a: string) => values.get(a);
  for (const t of desiredTargets(rig, get)) values.set(t.param.address, t.value);
  return { get, set: (a: string, v: DeskValue) => void values.set(a, v), targets: () => desiredTargets(rig, get) };
}

describe("routingTargets", () => {
  const addresses = routingTargets(desiredTargets(rig, () => undefined)).map((t) => t.param.address);

  it("watches where signal comes from and goes to", () => {
    for (const a of ["/ch/8/in/conn/grp", "/ch/8/in/conn/in", "/io/in/LCL/9/mode", "/io/out/LCL/7/grp", "/io/out/LCL/8/in",
      "/ch/8/send/6/mode", "/ch/8/send/6/on", "/ch/14/send/5/on", "/bus/6/main/1/on", "/io/out/USB/41/grp", "/ch/8/in/conn/altin", "/bus/1/preins/ins", "/fx/16/mdl"]) {
      expect(addresses).toContain(a);
    }
  });

  it("leaves names, colours and levels to whoever is mixing", () => {
    expect(addresses.filter((a) => /\/(name|col|clink|fdr|lvl)$/.test(a))).toEqual([]);
  });

  it("watches nothing that Setup couldn't put back", () => {
    expect(addresses.filter((a) => !SETUP_ALLOWED.some((r) => r.test(a)))).toEqual([]);
  });
});

describe("routingDrift", () => {
  it("is empty on a desk set up from the rig file", () => {
    const desk = setUp();
    expect(routingDrift(desk.targets(), desk.get)).toEqual([]);
  });

  it("names a channel whose input was moved, with what it has now and what to put back", () => {
    const desk = setUp();
    desk.set("/ch/8/in/conn/grp", "BUS");
    desk.set("/ch/8/in/conn/in", 30);
    const drift = routingDrift(desk.targets(), desk.get);
    expect(drift.map((c) => [c.param.address, c.from, c.value])).toEqual([["/ch/8/in/conn/grp", "BUS", "LCL"], ["/ch/8/in/conn/in", 30, 9]]);
    expect(drift[0]!.what).toContain("ch 8 input");
  });

  it("says nothing about a renamed channel or a moved bus master", () => {
    const desk = setUp();
    desk.set("/ch/8/name", "Synth");
    desk.set("/bus/6/fdr", -6);
    expect(routingDrift(desk.targets(), desk.get)).toEqual([]);
  });

  it("doesn't call a setting it hasn't read yet drift", () => {
    const targets = desiredTargets(rig, () => undefined);
    expect(routingDrift(targets, () => undefined)).toEqual([]);
  });
});

describe("driftKey", () => {
  it("changes when another setting moves, or the same one moves again", () => {
    const desk = setUp();
    desk.set("/io/out/LCL/7/in", 29);
    const first = driftKey(routingDrift(desk.targets(), desk.get));
    expect(driftKey(routingDrift(desk.targets(), desk.get))).toBe(first);
    desk.set("/io/out/LCL/7/in", 5);
    const second = driftKey(routingDrift(desk.targets(), desk.get));
    expect(second).not.toBe(first);
    desk.set("/io/out/LCL/8/in", 6);
    expect(driftKey(routingDrift(desk.targets(), desk.get))).not.toBe(second);
  });
});
