import { describe, expect, it } from "vitest";
import { defaultDesk } from "../../e2e/rig";
import { loops } from "./guards";
import { Refused, undoPlan, type PlanContext } from "./planner";
import { removeSend, sendTo } from "./sendPlanner";

// The example studio: TR-8S → P-6 (pre), Volca Kick → Reverb, JV-2080 → Delay, TB-3 → To King Rat; the King Rat
// returns on ch 13.
function studio(): PlanContext & { set: (address: string, value: number | string) => void } {
  const values = new Map([...defaultDesk()].map(([a, arg]) => [a, arg.value as number | string]));
  return { get: (a) => values.get(a), set: (a, v) => void values.set(a, v) };
}

const refusal = (work: () => unknown): string => {
  try {
    work();
  } catch (e) {
    if (e instanceof Refused) return e.message;
    throw e;
  }
  return "";
};

describe("sendTo", () => {
  it("switches a send on and raises it, in dB", () => {
    const plan = sendTo(studio(), { source: "S-1", destination: "Reverb", levelDb: -6 });
    expect(plan.summary).toBe("Send S-1 to Reverb at -6 dB");
    expect(plan.confirm).toBeNull();
    expect(plan.changes.map((c) => [c.param.address, c.value, c.from])).toEqual([
      ["/ch/11/send/2/on", 1, 0],
      ["/ch/11/send/2/lvl", -6, -144],
    ]);
    expect(plan.changes[1]).toMatchObject({ what: "S-1 → Reverb at -6 dB", unit: "dB", tolerance: 0.1 });
  });

  it("defaults to 0 dB, and keeps the level on the desk's scale", () => {
    expect(sendTo(studio(), { source: "S-1", destination: "Reverb" }).changes[1]?.value).toBe(0);
    expect(sendTo(studio(), { source: "S-1", destination: "Reverb", levelDb: 40 }).changes[1]?.value).toBe(10);
  });

  it("only writes what differs", () => {
    const plan = sendTo(studio(), { source: "Volca Kick", destination: "Reverb", levelDb: -10 });
    expect(plan.changes).toEqual([]);
    expect(sendTo(studio(), { source: "Volca Kick", destination: "Reverb", levelDb: -3 }).changes.map((c) => c.param.address)).toEqual(["/ch/1/send/2/lvl"]);
  });

  it("finds a destination by the device its bus feeds", () => {
    expect(sendTo(studio(), { source: "S-1", destination: "king rat" }).summary).toBe("Send S-1 to King Rat at 0 dB");
  });

  it("sends an aux input too", () => {
    expect(sendTo(studio(), { source: "Phone", destination: "Delay" }).changes[0]?.param.address).toBe("/aux/1/send/3/on");
  });

  it("replacing turns the others down first, and asks", () => {
    const plan = sendTo(studio(), { source: "S-1", destination: "Reverb", mode: "replace" });
    expect(plan.summary).toBe("Send S-1 to Reverb at 0 dB; stop sending Volca Kick to it");
    expect(plan.confirm).toBe("Asks first because it turns Volca Kick's send to it down to -∞");
    expect(plan.changes.map((c) => [c.param.address, c.value, c.step])).toEqual([
      ["/ch/1/send/2/lvl", -144, 1],
      ["/ch/11/send/2/on", 1, 2],
      ["/ch/11/send/2/lvl", 0, 2],
    ]);
  });

  it("refuses to send a device's return to its own feed", () => {
    expect(refusal(() => sendTo(studio(), { source: "King Rat", destination: "To King Rat" }))).toBe(
      "Refused: King Rat (ch 13) would be sent to its own feed, To King Rat, a feedback loop",
    );
    expect(refusal(() => sendTo(studio(), { source: "Koala", destination: "Koala" }))).toMatch(/feedback loop/);
  });

  it("doesn't refuse other sends because of a loop already on the desk", () => {
    const desk = studio();
    desk.set("/ch/13/send/1/on", 1);
    desk.set("/ch/13/send/1/lvl", 0);
    expect(loops(desk.get)).toHaveLength(1);
    expect(sendTo(desk, { source: "S-1", destination: "Reverb" }).changes).toHaveLength(2);
  });

  it("names what it couldn't find", () => {
    expect(refusal(() => sendTo(studio(), { source: "Kazoo", destination: "Reverb" }))).toMatch(/^No source named "Kazoo"\. Sources: Volca Kick, /);
    expect(refusal(() => sendTo(studio(), { source: "S-1", destination: "Moon" }))).toMatch(/^No destination named "Moon"\. Destinations: To King Rat, Reverb/);
  });
});

describe("removeSend", () => {
  it("turns the send down to -∞, leaves it switched on, and asks", () => {
    const plan = removeSend(studio(), { source: "JV-2080", destination: "Delay" });
    expect(plan.summary).toBe("Stop sending JV-2080 to Delay");
    expect(plan.confirm).toBe("It turns a send down to -∞");
    expect(plan.changes.map((c) => [c.param.address, c.value, c.from, c.what])).toEqual([["/ch/3/send/3/lvl", -144, -10, "JV-2080 → Delay at -∞"]]);
  });

  it("has nothing to write for a send that's already down", () => {
    expect(removeSend(studio(), { source: "S-1", destination: "Delay" }).changes).toEqual([]);
  });
});

describe("undoing a send", () => {
  it("puts the level and the switch back", () => {
    const desk = studio();
    const plan = sendTo(desk, { source: "S-1", destination: "Reverb" });
    for (const c of plan.changes) desk.set(c.param.address, c.value);
    const undo = undoPlan(desk, plan);
    expect(undo.changes.map((c) => [c.param.address, c.value])).toEqual([["/ch/11/send/2/on", 0], ["/ch/11/send/2/lvl", -144]]);
    expect(undo.confirm).toBeNull();
  });

  it("is refused if it would put a loop back", () => {
    const desk = studio();
    desk.set("/ch/13/send/1/on", 1);
    desk.set("/ch/13/send/1/lvl", 0);
    const plan = removeSend(desk, { source: "King Rat", destination: "To King Rat" });
    for (const c of plan.changes) desk.set(c.param.address, c.value);
    expect(refusal(() => undoPlan(desk, plan))).toMatch(/feedback loop/);
  });
});
