import { describe, expect, it } from "vitest";
import { SETTLE_MS, type DeskIO } from "./applier";
import { changeSetting, describeChange, DESK_SETTINGS, findSetting, listSettings, valueFor } from "./deskSettings";
import { SETUP_ALLOWED } from "./setupPlan";
import type { DeskValue } from "./value";

// A desk that keeps what it is given; `stuck` addresses ignore writes.
function desk(values: Record<string, DeskValue>, stuck: string[] = []) {
  const writes: [string, DeskValue][] = [];
  const io: DeskIO = {
    read: async (param) => values[param.address] ?? Promise.reject(new Error("no answer")),
    write: async (param, value) => {
      writes.push([param.address, value]);
      if (!stuck.includes(param.address)) values[param.address] = value;
    },
  };
  return { io, writes, values };
}

describe("desk settings by name", () => {
  it("writes one setting and reads it back", async () => {
    const d = desk({ "/cfg/mon/2/pfldim": 12 });
    const change = await changeSetting(d.io, { name: "speakers-pfl-dim", value: "0" });
    expect(d.writes).toEqual([["/cfg/mon/2/pfldim", 0]]);
    expect(describeChange(change)).toBe("speakers-pfl-dim: 12 dB → 0 dB, read back");
  });

  it("writes nothing when the desk already has the value", async () => {
    const d = desk({ "/cfg/solo/chtap": "AFL" });
    const change = await changeSetting(d.io, { name: "Channel-Solo-Tap", value: "afl" });
    expect(d.writes).toEqual([]);
    expect(describeChange(change)).toBe("channel-solo-tap is already AFL; nothing written");
  });

  it("says so when the desk doesn't take the value", async () => {
    const d = desk({ "/cfg/solo/chtap": "PFL" }, ["/cfg/solo/chtap"]);
    const change = await changeSetting(d.io, { name: "channel-solo-tap", value: "AFL" });
    expect(describeChange(change)).toBe("channel-solo-tap: wrote AFL but the desk reads PFL");
  }, 20 * SETTLE_MS);

  it("refuses a name it doesn't have, without touching the desk", async () => {
    const d = desk({});
    await expect(changeSetting(d.io, { name: "/ch/1/in/set/vph", value: "1" })).rejects.toThrow(/No setting.*There are: phones-pfl-dim/);
    expect(d.writes).toEqual([]);
  });

  it("refuses a value outside a setting's choices or range", () => {
    expect(() => valueFor(findSetting("channel-solo-tap"), { name: "channel-solo-tap", value: "SIP" })).toThrow('channel-solo-tap takes PFL or AFL, not "SIP"');
    for (const bad of ["41", "-1", "", "loud"]) expect(() => valueFor(findSetting("phones-dim"), { name: "phones-dim", value: bad })).toThrow(/takes 0 to 40 dB/);
    expect(valueFor(findSetting("phones-dim"), { name: "phones-dim", value: "20" })).toBe(20);
  });

  it("has nothing Setup manages, and no preamp setting", () => {
    const addresses = DESK_SETTINGS.map((s) => s.param.address);
    expect(addresses.filter((a) => SETUP_ALLOWED.some((r) => r.test(a)))).toEqual([]);
    expect(addresses.every((a) => a.startsWith("/cfg/mon/") || a.startsWith("/cfg/solo/"))).toBe(true);
    expect(new Set(DESK_SETTINGS.map((s) => s.name)).size).toBe(DESK_SETTINGS.length);
  });

  it("lists every setting with what the desk has", async () => {
    const lines = await listSettings(desk({ "/cfg/mon/1/pfldim": 12, "/cfg/solo/chtap": "PFL" }).io);
    expect(lines).toHaveLength(DESK_SETTINGS.length);
    expect(lines[0]).toMatch(/^phones-pfl-dim\s+12 dB\s+\(0 to 40 dB\)/);
    expect(lines.find((l) => l.startsWith("speakers-dim"))).toMatch(/\?/); // not read
  });
});
