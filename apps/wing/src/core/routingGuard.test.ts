import { describe, expect, it } from "vitest";
import studioFile from "../../rig/studio.json";
import { parseRigFile } from "./rigFile";
import { routingDrift, routingTargets } from "./routingGuard";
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

  it("doesn't call a setting it hasn't read yet drift", () => {
    const targets = desiredTargets(rig, () => undefined);
    expect(routingDrift(targets, () => undefined)).toEqual([]);
  });
});

