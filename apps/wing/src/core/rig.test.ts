import { describe, expect, it } from "vitest";
import { defaultDesk } from "../../e2e/rig";
import { config, fx, insert, mainSend, output, send, strip, type Param } from "./addresses";
import { busName, deriveRig, ranges, stripLabel, type Rig } from "./rig";
import type { DeskValue } from "./value";

// The fake desk's studio, with changes on top.
function rigWith(changes: [Param, DeskValue][] = []): Rig {
  const values = new Map([...defaultDesk()].map(([a, arg]) => [a, arg.value as DeskValue]));
  for (const [p, v] of changes) values.set(p.address, v);
  return deriveRig((a) => values.get(a));
}

const source = (rig: Rig, name: string) => rig.sources.find((s) => s.name === name)!;
const destination = (rig: Rig, name: string) => rig.destinations.find((d) => d.name === name)!;

describe("deriveRig on the studio", () => {
  const rig = rigWith();

  it("finds the named sources, one strip each", () => {
    expect(rig.sources.map((s) => `${stripLabel(s)} ${s.name}`)).toEqual([
      "ch 1 Volca Kick", "ch 2 Volca Bass", "ch 3 JV-2080", "ch 4 Koala", "ch 5 SP-404 Mk2", "ch 6 TR-8S", "ch 7 TB-3",
      "ch 8 Mic", "ch 9 Guitar", "ch 10 P-6", "ch 11 S-1", "ch 12 TD-3-MO", "ch 13 King Rat", "aux 1 Phone",
    ]);
  });

  it("lists the sends that are switched on and raised, in dB", () => {
    expect(source(rig, "TR-8S").sends).toEqual([{ bus: 6, level: 0, tap: "pre" }]);
    expect(source(rig, "Volca Kick").sends).toEqual([{ bus: 2, level: -10, tap: "post" }]);
    expect(busName(rig, 6)).toBe("P-6");
    expect(busName(rig, 9)).toBe("bus 9");
  });

  it("pairs device feeds with their returns by name, and finds outputs", () => {
    const p6 = destination(rig, "P-6");
    expect(stripLabel(p6)).toBe("bus 6");
    expect(p6.deviceReturn && stripLabel(p6.deviceReturn)).toBe("ch 10");
    expect(p6.outputs).toEqual(["Aux out 1-2"]);
    expect(destination(rig, "SP-404 Mk2").outputs).toEqual(["XLR out 1-2"]);
    expect(destination(rig, "To King Rat").outputs).toEqual(["XLR out 8"]);
    expect(destination(rig, "To King Rat").deviceReturn?.n).toBe(13);
  });

  it("works out FX roles from where they're inserted", () => {
    expect(destination(rig, "Reverb")).toMatchObject({ fx: [1], toMain: true, deviceReturn: null });
    expect(rig.fx).toHaveLength(16);
    expect(rig.fx[0]).toEqual({ slot: 1, model: "HALL", role: "send", on: ["Reverb"] });
    expect(rig.fx[1]).toMatchObject({ model: "ST-DL", role: "send", on: ["Delay"] });
    expect(rig.fx[2]).toEqual({ slot: 3, model: "NONE", role: "free", on: [] });
  });

  it("treats unnamed channels as spare and finds nothing odd", () => {
    expect(ranges(rig.spare)).toBe("14-40");
    expect(rig.oddities).toEqual([]);
  });
});

describe("deriveRig changes and oddities", () => {
  it("follows a rename", () => {
    const rig = rigWith([[config(strip("bus", 6)).name, "P-6 Mix"]]);
    expect(rig.destinations.map((d) => d.name)).toContain("P-6 Mix");
    expect(rig.oddities).toEqual([]); // still goes to aux out 1-2
  });

  it("ignores a send that is on but at −∞, or raised but off", () => {
    const m = send(strip("ch", 2), 2);
    expect(source(rigWith([[m.on, 1]]), "Volca Bass").sends).toEqual([]);
    expect(source(rigWith([[m.level, -6]]), "Volca Bass").sends).toEqual([]);
    expect(source(rigWith([[m.on, 1], [m.level, -6]]), "Volca Bass").sends).toEqual([{ bus: 2, level: -6, tap: "post" }]);
  });

  it("flags a named bus that goes nowhere", () => {
    const unpatched: [Param, DeskValue][] = [1, 2].map((n) => [output("AUX", n).group, "OFF"]);
    const rig = rigWith([[config(strip("bus", 6)).name, "P-6 Mix"], ...unpatched]);
    expect(rig.oddities).toEqual(['bus 6 "P-6 Mix" has no channel named for it, no effect, and goes to no output or the main mix']);
    const toMain = rigWith([[config(strip("bus", 6)).name, "P-6 Mix"], ...unpatched, [mainSend(strip("bus", 6)).on, 1]]);
    expect(toMain.oddities).toEqual([]);
  });

  it("marks an FX slot as an insert when a channel inserts it, at either point", () => {
    const rig = rigWith([[fx(4).model, "CHORUS"], [insert(strip("ch", 12), "post").slot, "FX4"]]);
    expect(rig.fx[3]).toEqual({ slot: 4, model: "CHORUS", role: "insert", on: ["TD-3-MO"] });
    const aux = rigWith([[insert(strip("aux", 1), "pre").slot, "FX9"]]);
    expect(aux.fx[8]).toMatchObject({ role: "insert", on: ["Phone"] });
  });

  it("reports names used twice", () => {
    const rig = rigWith([[config(strip("ch", 14)).name, "TB-3"]]);
    expect(rig.oddities).toContain('Source name "TB-3" is used by ch 7 and ch 14');
  });

  it("reports a device return already sent to its own feed", () => {
    const m = send(strip("ch", 10), 6);
    const rig = rigWith([[m.on, 1], [m.level, 0]]);
    expect(rig.oddities).toContain('ch 10 "P-6" is sent to its own feed, bus 6: a feedback loop');
  });
});
