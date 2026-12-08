import { describe, expect, it } from "vitest";
import { isShown } from "../../core/efxHelp";
import { demoPatch } from "../../editor/demoPatch";
import { setParam } from "../../core/patch";
import { param } from "../../core/paramValue";
import { newPerformance, setPart, type Performance } from "../../core/performance";
import { busesHelp, deskHelp, returnsHelp } from "./content";
import { routingFlow, routingGet } from "./routingFlow";

// A bus block with one of its parameters changed.
const busBlock = (common: readonly number[], id: string, value: number) =>
  [...setParam([common, ...demoPatch().slice(1)], param(id), value)[0]!];

const perf = (): Performance => newPerformance("T", demoPatch()[0]!, ["A", "B", "C", "D"]);

// What a part's paths are, by where they end, with the route that is set.
const shownFrom = (p: Performance, from: string) => {
  const get = routingGet(p);
  return routingFlow(p).edges.filter((e) => e.from === from && isShown(e, get)).map((e) => e.to).sort();
};

describe("the Performance tab's signal flow", () => {
  it("has every path between nodes that exist, and a value for everything its paths read", () => {
    const flow = routingFlow(perf());
    const ids = new Set(flow.nodes.map((n) => n.id));
    expect(ids.size).toBe(flow.nodes.length);
    const get = routingGet(perf());
    for (const e of flow.edges) {
      expect(ids.has(e.from) && ids.has(e.to), `${e.from} → ${e.to}`).toBe(true);
      for (const id of [...(e.gains ?? []).map((g) => g.param), ...(e.when ? [e.when.param] : [])]) {
        expect(() => get(id), id).not.toThrow();
      }
    }
  });

  it("draws a part's paths from its output assign: dry to the mix, chorus and reverb; an EFX through it; direct alone", () => {
    const p = perf();
    expect(shownFrom(p, "p6")).toEqual(["chorus", "mix", "reverb"]);
    expect(shownFrom(setPart(p, 0, { route: 2 }), "p6")).toEqual(["chorus", "efx1", "reverb"]);
    expect(shownFrom(setPart(p, 0, { route: 4 }), "p6")).toEqual(["dir1"]);
    expect(shownFrom(setPart(p, 0, { route: 5 }), "p6")).toEqual(["dir2"]);
    expect(shownFrom(setPart(p, 0, { route: 6 }), "p6")).toEqual(["patch"]);
  });

  it("sends an EFX to the outputs by its output assign, and on to chorus and reverb only from MIX", () => {
    const p = perf();
    const get = routingGet(p);
    expect(shownFrom(p, "efx0")).toEqual(["chorus", "mix", "reverb"]);
    const direct = { ...p, buses: [busBlock(p.buses[0]!, "efxOutput", 1), p.buses[1]!, p.buses[2]!] };
    expect(shownFrom(direct, "efx0")).toEqual(["dir1"]);
    expect(get("route6").text).toBe("DRY");
  });

  it("reads the values it shows from the performance", () => {
    const p = setPart(perf(), 1, { route: 1, send: 90 });
    const get = routingGet(p);
    expect([get("route7").text, get("send7").text, get("send7").raw]).toEqual(["EFX A", "90", 90]);
  });

  it("gives each help panel its rows, notes and the same flow", () => {
    const p = perf();
    for (const help of [deskHelp(p), busesHelp(p), returnsHelp(p)]) {
      expect(help.rows.length).toBeGreaterThan(2);
      expect(help.notes.length).toBeGreaterThan(1);
      expect(help.flow?.nodes.length).toBe(routingFlow(p).nodes.length);
    }
  });
});
