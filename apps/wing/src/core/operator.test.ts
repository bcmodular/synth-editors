import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { p, type Param } from "./addresses";
import { FX_ALLOWED, Operator, type Outcome } from "./operator";
import { describeOutcome } from "./outcome";
import { change, type Plan, type PlanContext } from "./planner";
import type { DeskValue } from "./value";

class Desk {
  readonly values = new Map<string, DeskValue>([["/fx/2/time", 100], ["/fx/2/mdl", "ST-DL"]]);
  up = true;
  deaf = false;
  connected = () => this.up;
  read = async (param: Param): Promise<DeskValue> => this.values.get(param.address) ?? Promise.reject(new Error("no answer"));
  write = async (param: Param, value: DeskValue): Promise<void> => {
    if (!this.deaf) this.values.set(param.address, value);
  };
  ctx: PlanContext = { get: (a) => this.values.get(a) };
}

const timePlan = (desk: Desk, ms: number, confirm: string | null = null): Plan => ({
  summary: `Set FX 2 time to ${ms} ms`,
  changes: change(desk.ctx.get, { param: p("/fx/2/time", "f"), value: ms, what: `FX 2 time ${ms} ms`, unit: "ms" }),
  confirm,
});

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

async function settled<T>(work: Promise<T> | T): Promise<T> {
  await vi.advanceTimersByTimeAsync(1000);
  return work;
}

const text = (o: Outcome | null) => (o ? describeOutcome(o) : "");

describe("FX_ALLOWED", () => {
  const allowed = (a: string) => FX_ALLOWED.some((r) => r.test(a));

  it("covers the FX slots' own settings and nothing else", () => {
    expect(["/fx/1/mdl", "/fx/16/fxmix", "/fx/2/time"].every(allowed)).toBe(true);
    expect(["/fx/17/mdl", "/fx/0/mdl", "/ch/1/fdr", "/ch/1/send/2/lvl", "/bus/2/preins/ins", "/fx/1/a/b"].some(allowed)).toBe(false);
  });
});

describe("Operator", () => {
  it("applies a plan that needs no confirmation, and can undo it", async () => {
    const desk = new Desk();
    const op = new Operator(desk, FX_ALLOWED);
    expect(text(await settled(op.propose(timePlan(desk, 375))))).toBe("Done: Set FX 2 time to 375 ms (1 value, all read back).");
    expect(desk.values.get("/fx/2/time")).toBe(375);
    expect(op.lastApplied?.summary).toBe("Set FX 2 time to 375 ms");
    expect(text(await settled(op.undo(desk.ctx)))).toBe("Done: Undo: Set FX 2 time to 375 ms (1 value, all read back).");
    expect(desk.values.get("/fx/2/time")).toBe(100);
    expect(op.lastApplied).toBeNull();
    expect(await op.undo(desk.ctx)).toBeNull();
  });

  it("holds a plan that needs confirmation until Apply", async () => {
    const desk = new Desk();
    const op = new Operator(desk, FX_ALLOWED);
    const waiting = await settled(op.propose(timePlan(desk, 375, "It changes a delay time")));
    expect(text(waiting)).toBe("Waiting for you to confirm: Set FX 2 time to 375 ms. It changes a delay time.");
    expect(desk.values.get("/fx/2/time")).toBe(100);
    expect(op.pending?.summary).toBe("Set FX 2 time to 375 ms");
    expect((await settled(op.confirm()))?.kind).toBe("applied");
    expect(desk.values.get("/fx/2/time")).toBe(375);
    expect(op.pending).toBeNull();
  });

  it("drops a held plan on Cancel", async () => {
    const desk = new Desk();
    const op = new Operator(desk, FX_ALLOWED);
    await settled(op.propose(timePlan(desk, 375, "Sure?")));
    op.cancel();
    expect(op.pending).toBeNull();
    expect(await op.confirm()).toBeNull();
    expect(desk.values.get("/fx/2/time")).toBe(100);
  });

  it("does nothing when the desk already has it", async () => {
    const desk = new Desk();
    const op = new Operator(desk, FX_ALLOWED);
    expect(text(await settled(op.propose(timePlan(desk, 100))))).toBe("Nothing to change: Set FX 2 time to 100 ms is already so.");
    expect(op.lastApplied).toBeNull();
  });

  it("doesn't keep a permanent plan for undo", async () => {
    const desk = new Desk();
    const op = new Operator(desk, FX_ALLOWED);
    const load: Plan = { summary: "Load Hall", changes: change(desk.ctx.get, { param: p("/fx/2/mdl", "s"), value: "HALL", what: "FX 2 → Hall" }), confirm: null, permanent: true };
    expect((await settled(op.propose(load))).kind).toBe("applied");
    expect(op.lastApplied).toBeNull();
  });

  it("sends nothing when the desk is out of reach", async () => {
    const desk = new Desk();
    desk.up = false;
    const op = new Operator(desk, FX_ALLOWED);
    expect(text(await settled(op.propose(timePlan(desk, 375))))).toBe("The desk isn't reachable, so nothing was sent.");
    expect(desk.values.get("/fx/2/time")).toBe(100);
  });

  it("reports a value that doesn't read back, and keeps it off the undo stack", async () => {
    const desk = new Desk();
    desk.deaf = true;
    const op = new Operator(desk, FX_ALLOWED);
    expect(text(await settled(op.propose(timePlan(desk, 375))))).toBe("Stopped: FX 2 time 375 ms reads back as 100 ms, not 375 ms.");
    expect(op.lastApplied).toBeNull();
  });

  it("asks before undoing something changed again since", async () => {
    const desk = new Desk();
    const op = new Operator(desk, FX_ALLOWED);
    await settled(op.propose(timePlan(desk, 375)));
    desk.values.set("/fx/2/time", 500);
    const undo = await settled(op.undo(desk.ctx));
    expect(undo?.kind).toBe("waiting");
    expect(op.pending?.confirm).toBe("Something it set has been changed since");
    await settled(op.confirm());
    expect(desk.values.get("/fx/2/time")).toBe(100);
  });

  it("tells its listeners when anything changes", async () => {
    const desk = new Desk();
    const op = new Operator(desk, FX_ALLOWED);
    const heard = vi.fn();
    const off = op.onChange(heard);
    await settled(op.propose(timePlan(desk, 375)));
    expect(heard).toHaveBeenCalledTimes(1);
    off();
    await settled(op.undo(desk.ctx));
    expect(heard).toHaveBeenCalledTimes(1);
  });
});
