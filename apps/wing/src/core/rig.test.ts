import { describe, expect, it } from "vitest";
import { defaultDesk } from "../../e2e/rig";
import { send, strip, type Param } from "./addresses";
import { deriveRig, stripLabel, type Rig } from "./rig";
import type { DeskValue } from "./value";

// The fake desk's studio, with changes on top.
function rigWith(changes: [Param, DeskValue][] = []): Rig {
  const values = new Map([...defaultDesk()].map(([a, arg]) => [a, arg.value as DeskValue]));
  for (const [p, v] of changes) values.set(p.address, v);
  return deriveRig((a) => values.get(a));
}

const destination = (rig: Rig, name: string) => rig.destinations.find((d) => d.name === name)!;

describe("deriveRig on the studio", () => {
  const rig = rigWith();

  it("pairs device feeds with their returns by name, and finds outputs", () => {
    const p6 = destination(rig, "P-6");
    expect(stripLabel(p6)).toBe("bus 6");
    expect(p6.deviceReturn && stripLabel(p6.deviceReturn)).toBe("ch 10");
    expect(p6.outputs).toEqual(["Aux out 1-2"]);
    expect(destination(rig, "SP-404 Mk2").outputs).toEqual(["XLR out 1-2"]);
    expect(destination(rig, "To King Rat").outputs).toEqual(["XLR out 8"]);
    expect(destination(rig, "To King Rat").deviceReturn?.n).toBe(13);
  });
});

describe("deriveRig changes and oddities", () => {
  it("reports a device return already sent to its own feed", () => {
    const m = send(strip("ch", 10), 6);
    const rig = rigWith([[m.on, 1], [m.level, 0]]);
    expect(rig.oddities).toContain('ch 10 "P-6" is sent to its own feed, bus 6: a feedback loop');
  });
});
