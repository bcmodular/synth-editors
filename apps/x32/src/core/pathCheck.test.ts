import { describe, expect, it } from "vitest";
import { memoryDesk, sharedRig, sharedShared, studioShared } from "../../e2e/studio";
import { dca, fader, groups, MAIN, muteGroup, send, strip, stripOn } from "./addresses";
import { checkPath, pathText } from "./pathCheck";
import type { PlanContext } from "./planner";
import { userIn } from "./routing";

function setup(withShared = false) {
  const desk = withShared ? memoryDesk(true, sharedRig) : memoryDesk();
  const ctx: PlanContext = { get: (a) => desk.values.get(a), shared: withShared ? sharedShared : studioShared };
  return { ctx, set: (p: { address: string }, v: number) => desk.values.set(p.address, v) };
}

describe("checkPath", () => {
  it("finds nothing wrong on a working path, and says what to check outside the desk", () => {
    const { ctx } = setup();
    const r = checkPath(ctx, { source: "TB-3", destination: "Reverb 1" });
    expect(r.route).toBe("TB-3 (ch 15-16) → Reverb 1 (bus 1-2) → FX 1");
    expect(r.blocks).toEqual([]);
    expect(pathText(r)).toContain("Nothing in the desk's settings stops it");
  });

  it("lists a muted send, a muted channel and a mute group (acceptance 16)", () => {
    const { ctx, set } = setup();
    set(send(strip("ch", 15), 1).on, 0);
    set(stripOn(strip("ch", 16)), 0);
    set(groups(strip("ch", 15)).mute, 0b10);
    set(muteGroup(2), 1);
    expect(checkPath(ctx, { source: "TB-3", destination: "Reverb 1" }).blocks).toEqual([
      "ch 15 is in mute group 2, which is on", "ch 16 is muted", "ch 15's send to bus 1 is off",
    ]);
  });

  it("only counts the fader and DCAs for a post-fader send", () => {
    const { ctx, set } = setup();
    set(fader(strip("ch", 17)), 0);
    set(groups(strip("ch", 17)).dca, 0b1);
    set(dca(1).on, 0);
    for (const ch of [17, 18]) for (const bus of [3, 4, 11, 12]) set(send(strip("ch", ch), bus).level, 0.75);
    expect(checkPath(ctx, { source: "S-1", destination: "Reverb 2" }).blocks).toEqual([
      "ch 17's fader is at -∞", "ch 17 is in DCA 1, which is muted",
    ]);
    expect(checkPath(ctx, { source: "S-1", destination: "To SP-404" }).blocks).toEqual([]); // pre-fader
  });

  it("says when the Sampler goes somewhere else, and gives the device's notes", () => {
    const { ctx } = setup(true);
    const r = checkPath(ctx, { source: "S-1", destination: "iPad" });
    expect(r.blocks.at(-1)).toBe("the Sampler goes to the SP-404, not the iPad (send to the iPad to switch it)");
    expect(r.notes[0]).toMatch(/Scarlett/);
  });

  it("checks the way to the main mix, and a channel with no input", () => {
    const { ctx, set } = setup();
    set(MAIN.fader, 0);
    set(userIn(19), 0);
    expect(checkPath(ctx, { source: "TD-3-MO", destination: "main" }).blocks).toEqual(["ch 19 has no input: no socket is routed to it", "the main fader is at -∞"]);
  });
});
