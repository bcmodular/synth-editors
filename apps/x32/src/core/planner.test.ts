import { describe, expect, it } from "vitest";
import { sharedRig, sharedShared, studioDesk, studioRig, studioShared } from "../../e2e/studio";
import { send, strip } from "./addresses";
import type { DeskValue } from "./cache";
import { overlay } from "./guards";
import { includeEffects, Refused, removeSend, sendTo, undoPlan, type Plan, type PlanContext } from "./planner";
import { liveTarget } from "./shared";

// The studio, or with shared = true its variant with one Sampler bus switched between the SP-404 and the iPad.
function desk(withShared = false): PlanContext & { values: Map<string, DeskValue>; apply: (p: Plan) => void } {
  const values = new Map([...studioDesk(withShared ? sharedRig : studioRig)].map(([a, arg]) => [a, arg.value as DeskValue]));
  return {
    values,
    get: (a) => values.get(a),
    shared: withShared ? sharedShared : studioShared,
    apply: (p) => p.changes.forEach((c) => values.set(c.param.address, c.value)),
  };
}

const on = (ctx: PlanContext, ch: number, bus: number) => {
  const m = send(strip("ch", ch), bus);
  return ctx.get(m.on.address) === 1 && Number(ctx.get(m.level.address)) > 0;
};

describe("sendTo", () => {
  it("sends a stereo source to a stereo bus at 0 dB, straight away", () => {
    const ctx = desk();
    const plan = sendTo(ctx, { source: "S-1", destination: "Reverb 2", mode: "add" });
    expect(plan.summary).toBe("Send S-1 to Reverb 2 at 0 dB");
    expect(plan.confirm).toBeNull();
    expect(plan.changes.map((c) => c.param.address)).toEqual([
      "/ch/17/mix/03/level", "/ch/17/mix/04/level", "/ch/18/mix/03/level", "/ch/18/mix/04/level",
    ]); // sends are on at -inf from the factory, so only the levels change
    ctx.apply(plan);
    expect(on(ctx, 17, 3)).toBe(true);
  });

  it("finds a device's feed by the device's name", () => {
    expect(sendTo(desk(), { source: "S-1", destination: "SP-404", mode: "add" }).summary).toBe("Send S-1 to SP-404 at 0 dB");
  });

  it("takes a level in dB", () => {
    const plan = sendTo(desk(), { source: "Mic", destination: "Reverb 1", mode: "add", levelDb: -10 });
    expect(plan.summary).toBe("Send Mic to Reverb 1 at -10 dB");
  });

  it("switches the Sampler to the target it names, and asks first", () => {
    const ctx = desk(true);
    const plan = sendTo(ctx, { source: "S-1", destination: "iPad", mode: "add" });
    expect(plan.summary).toBe("Send S-1 to the Sampler (→ iPad) at 0 dB; switch the Sampler to the iPad");
    expect(plan.confirm).toBe("Asks first because it moves the Sampler from the SP-404 to the iPad");
    expect(plan.changes.filter((c) => c.what.includes("at 0 dB")).map((c) => c.what)).toEqual([
      "S-1 (ch 17) → bus 11 at 0 dB", "S-1 (ch 17) → bus 12 at 0 dB", "S-1 (ch 18) → bus 11 at 0 dB", "S-1 (ch 18) → bus 12 at 0 dB",
    ]);
    expect(plan.changes.filter((c) => c.param.address.startsWith("/outputs/")).map((c) => [c.param.address, c.value])).toEqual([
      ["/outputs/main/07/src", 0], ["/outputs/main/08/src", 0], ["/outputs/main/05/src", 14], ["/outputs/main/06/src", 15],
    ]);
    ctx.apply(plan);
    expect(liveTarget(ctx.get, sharedShared[0]!)).toBe("iPad");
    expect([ctx.get("/bus/11/config/name"), ctx.get("/bus/12/config/name")]).toEqual(["iPad", "iPad"]); // named for its target

    // Named "iPad" now, it's still the Sampler, and "iPad" finds it without switching again.
    expect(sendTo(ctx, { source: "TB-3", destination: "Sampler", mode: "add" }).summary).toBe("Send TB-3 to the Sampler at 0 dB");
    expect(sendTo(ctx, { source: "TB-3", destination: "iPad", mode: "add" }).summary).toBe("Send TB-3 to iPad at 0 dB");
    expect(sendTo(ctx, { source: "TB-3", destination: "SP-404", mode: "add" }).changes.map((c) => c.param.address)).toContain("/bus/11/config/name");
  });

  it("replaces the other sources on the bus, and asks first", () => {
    const ctx = desk();
    ctx.apply(sendTo(ctx, { source: "TR-8S", destination: "To SP-404", mode: "add" }));
    const plan = sendTo(ctx, { source: "S-1", destination: "To SP-404", mode: "replace" });
    expect(plan.summary).toBe("Send S-1 to SP-404 at 0 dB; stop sending TR-8S to it");
    expect(plan.confirm).toBe("Asks first because it turns TR-8S's send to it down to -∞");
    ctx.apply(plan);
    expect([on(ctx, 9, 11), on(ctx, 17, 11)]).toEqual([false, true]);
  });

  it("keeps the others with add (acceptance 3)", () => {
    const ctx = desk();
    ctx.apply(sendTo(ctx, { source: "S-1", destination: "To iPad", mode: "add" }));
    ctx.apply(sendTo(ctx, { source: "TB-3", destination: "To iPad", mode: "add" }));
    expect([on(ctx, 17, 13), on(ctx, 15, 13)]).toEqual([true, true]);
  });

  it("refuses a device's return to its own feed (guard 1, acceptance 4)", () => {
    expect(() => sendTo(desk(), { source: "King Rat", destination: "King Rat", mode: "add" })).toThrow("King Rat (ch 20) would be sent to its own feed, To King Rat");
    expect(() => sendTo(desk(), { source: "SP-404", destination: "To SP-404", mode: "add" })).toThrow("SP-404 (ch 7-8) would be sent to its own feed");
    expect(() => sendTo(desk(), { source: "iPad", destination: "iPad", mode: "add" })).toThrow(Refused);
    expect(() => sendTo(desk(true), { source: "SP-404", destination: "Sampler", mode: "add" })).toThrow("SP-404 (ch 7-8) would be sent to its own feed");
  });

  it("refuses switching the Sampler to a device already sent to it", () => {
    const ctx = desk(true);
    ctx.apply(sendTo(ctx, { source: "iPad", destination: "Sampler", mode: "add" })); // fine while it goes to the SP-404
    expect(() => sendTo(ctx, { source: "S-1", destination: "iPad", mode: "add" })).toThrow("iPad (ch 5-6) would be sent to its own feed");
  });

  it("refuses an FX return into its own FX slot (guard 2)", () => {
    expect(() => sendTo(desk(), { source: "Rev 1 Rtn", destination: "Reverb 1", mode: "add" })).toThrow("Rev 1 Rtn would be sent back into FX 1");
  });

  it("says which names it knows", () => {
    expect(() => sendTo(desk(), { source: "Moog", destination: "Reverb 1", mode: "add" })).toThrow(/No source named "Moog". Sources: Volca Kick, Volca Bass/);
    expect(() => sendTo(desk(), { source: "TB-3", destination: "Moon", mode: "add" })).toThrow(/No destination named "Moon". Destinations: Reverb 1, Reverb 2.*To SP-404, To iPad/);
  });

  it("plans nothing when it's already so", () => {
    expect(sendTo(desk(), { source: "TB-3", destination: "Reverb 1", mode: "add", levelDb: -2 }).changes.map((c) => c.param.address)).not.toContain("/ch/15/mix/01/on");
  });
});

describe("removeSend and includeEffects", () => {
  it("turns a send down to -∞, after asking, and leaves it switched on", () => {
    const ctx = desk();
    const plan = removeSend(ctx, { source: "TB-3", destination: "Reverb 1" });
    const changes = plan.changes.map((c) => [c.param.address, c.value]);
    expect(changes).toContainEqual(["/ch/15/mix/01/level", 0]);
    expect(plan.changes.every((c) => c.param.address.endsWith("/level") && c.value === 0)).toBe(true); // no "on" writes
    expect(plan.confirm).not.toBeNull();
  });

  it("adds the effect returns and the King Rat to a sampler bus", () => {
    const plan = includeEffects(desk(), { destination: "To SP-404", on: true });
    expect(plan.summary).toBe("Also send Rev 1 Rtn, Rev 2 Rtn, Rev 3 Rtn, Delay Rtn, King Rat to SP-404");
    expect(plan.confirm).toBeNull();
  });
});

describe("undoPlan", () => {
  it("puts back what the plan changed, in reverse", () => {
    const ctx = desk(true);
    const plan = sendTo(ctx, { source: "S-1", destination: "iPad", mode: "add" });
    ctx.apply(plan);
    const undo = undoPlan(ctx, plan);
    expect(undo.confirm).toBeNull();
    expect(undo.changes[0]!.step).toBe(1); // the sends come off before the outputs switch back
    ctx.apply(undo);
    expect(liveTarget(ctx.get, sharedShared[0]!)).toBe("SP-404");
    expect(ctx.get("/bus/11/config/name")).toBe("SP-404");
    expect(on(ctx, 17, 11)).toBe(false);
  });

  it("asks first if a value was changed since", () => {
    const ctx = desk();
    const plan = sendTo(ctx, { source: "S-1", destination: "Reverb 2", mode: "add" });
    ctx.apply(plan);
    ctx.values.set("/ch/17/mix/03/level", 0.5); // moved in X32-Edit
    expect(undoPlan(ctx, plan).confirm).toMatch(/^1 of its values changed since/);
  });
});

describe("overlay", () => {
  it("reads the writes first", () => {
    const get = overlay((a) => (a === "x" ? 1 : 2), [{ param: { address: "x" }, value: 3 }]);
    expect([get("x"), get("y")]).toEqual([3, 2]);
  });
});
