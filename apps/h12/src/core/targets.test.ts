import { describe, expect, it } from "vitest";
import list from "../targets.json";
import { hasInit } from "./mapper";
import { Setting } from "./sysex";
import {
  currentTarget, isOff, mappersWithoutInit, OFF_SETTINGS, parseTargets, pedalCcIn, settingKey, targetSettings, type Target,
} from "./targets";

const TB3: Target = { name: "TB-3", output: 0, channel: 2 };
const JV: Target = { name: "JV-2080", output: 1, channel: 6 };
const SP: Target = { name: "SP-404 Mk2", output: 28, channel: 16 };

describe("mappersWithoutInit", () => {
  it("names the app's mappers that would reset the H12 at power-up", () => {
    const current = new Map([["3:18", [0, 0, 0, 0x5a000006, 0, 0]], ["3:19", [0, 0, 0, 0x05000006, 0, 0]]]);
    expect(mappersWithoutInit(current)).toEqual(["Mapper 19 (Launchkey Note Off)"]);
  });
});

describe("targetSettings", () => {
  it("routes the Launchkey and the pedal to the target's output only", () => {
    const s = targetSettings(SP);
    expect(s.find((v) => v.index === 26 && v.setting === Setting.routing)!.words).toEqual([1 << 28]);
    expect(s.find((v) => v.index === 25 && v.setting === Setting.routing)!.words).toEqual([1 << 28]);
  });

  it("writes mappers 18–22 onto the target's channel, 0-based", () => {
    const mappers = targetSettings(TB3).filter((v) => v.setting === Setting.mapper && v.index < 23);
    expect(mappers.map((m) => m.index)).toEqual([18, 19, 20, 21, 22]);
    expect(mappers.every((m) => ((m.words[2]! >>> 24) & 0x0f) === 1 && hasInit(m.words))).toBe(true);
  });

  it("maps the pedal's CC 11 onto the pedal CC (11 by default) on the target's channel", () => {
    const pedal = (cc?: number) =>
      targetSettings(JV, { pedalCc: cc }).find((v) => v.setting === Setting.mapper && v.index === 23)!;
    expect(pedal().label).toBe("Mapper 23 (pedal)");
    expect(pedal().words[1]! >>> 24).toBe(11);
    expect(pedal(74).words[1]! >>> 24).toBe(74);
    expect(pedal(74).words[0]! >>> 24).toBe(11); // still listens for CC 11
    expect((pedal(74).words[2]! >>> 24) & 0x0f).toBe(5);
    expect(hasInit(pedal(74).words)).toBe(true);
  });

  it("only touches inputs 25, 26 and 3 (the LPK25) and mappers 18–23", () => {
    for (const t of [TB3, JV, SP]) {
      for (const v of targetSettings(t)) {
        const ok = v.setting === Setting.routing ? [25, 26, 3].includes(v.index) : v.index >= 18 && v.index <= 23;
        expect(ok).toBe(true);
      }
    }
  });
});

describe("currentTarget", () => {
  const read = (t: Target) => new Map(targetSettings(t).map((v) => [settingKey(v), v.words]));

  it("finds the target whose settings match", () => {
    expect(currentTarget([TB3, JV, SP], read(JV))?.target.name).toBe("JV-2080");
  });

  it("tells apart targets on one output by their channel", () => {
    const td3: Target = { name: "TD-3-MO", output: 24, channel: 5 };
    const bass: Target = { name: "Volca Bass", output: 24, channel: 8 };
    expect(currentTarget([td3, bass], read(bass))?.target.name).toBe("Volca Bass");
  });

  it("reads the pedal CC from mapper 23", () => {
    const current = new Map(targetSettings(TB3, { pedalCc: 74 }).map((v) => [settingKey(v), v.words]));
    expect(currentTarget([TB3, JV], current)).toMatchObject({ target: TB3, pedalCc: 74 });
  });

  it("reads no pedal CC from a mapper 23 the app didn't write", () => {
    const current = new Map([["3:23", [0x7f007f00, 0x7f007f00, 0x00f00f0f, 0x5a000187, 0, 0]]]); // factory
    expect(pedalCcIn(current)).toBeUndefined();
    expect(pedalCcIn(new Map(targetSettings(TB3, { pedalCc: 74 }).map((v) => [settingKey(v), v.words])))).toBe(74);
  });

  it("finds nothing when a setting differs", () => {
    const current = read(TB3);
    current.set(settingKey({ setting: Setting.routing, index: 26 }), [3]);
    expect(currentTarget([TB3], current)).toBeUndefined();
  });
});

describe("off", () => {
  it("routes both inputs nowhere and leaves the mappers alone", () => {
    expect(OFF_SETTINGS.map((v) => [settingKey(v), v.words])).toEqual([["0:25", [0]], ["0:26", [0]], ["0:3", [0]]]);
  });

  it("is recognised whatever the mappers hold, and is no target", () => {
    const current = new Map(targetSettings(TB3).map((v) => [settingKey(v), v.words]));
    expect(isOff(current)).toBe(false);
    for (const v of OFF_SETTINGS) current.set(settingKey(v), v.words);
    expect(isOff(current)).toBe(true);
    expect(currentTarget([TB3], current)).toBeUndefined();
  });
});

describe("channel choice", () => {
  const multi: Target = { ...JV, channels: [6, 7, 8, 9, 10] };

  it("maps onto the chosen channel", () => {
    const mapper = targetSettings(multi, { channel: 8 }).find((v) => v.setting === Setting.mapper && v.index === 18)!;
    expect((mapper.words[2]! >>> 24) & 0x0f).toBe(7);
  });

  it("finds which of a target's channels the H12 is set to", () => {
    const current = new Map(targetSettings(multi, { channel: 9 }).map((v) => [settingKey(v), v.words]));
    expect(currentTarget([TB3, multi], current)).toEqual({ target: multi, channel: 9, pedalCc: 11, monitor: false });
  });

  it("checks the channel list", () => {
    expect(parseTargets([{ ...multi, channels: [7, 8] }])).toEqual({
      problems: ["JV-2080: channels must include channel 6"] });
    expect(parseTargets([{ ...multi, channels: [6, 17] }])).toEqual({
      problems: ["JV-2080: channels must be a list of channels from 1 to 16"] });
  });
});

describe("monitor", () => {
  const routing = (t: Target, index: number) =>
    targetSettings(t, { monitor: true }).find((v) => v.setting === Setting.routing && v.index === index)!.words[0];

  it("also routes the keys and the pedal to USB-C cable 8", () => {
    expect(routing(JV, 26)).toBe(((1 << 1) | (1 << 23)) >>> 0);
    expect(routing(JV, 25)).toBe(((1 << 1) | (1 << 23)) >>> 0);
  });

  it("is recognised in the current settings", () => {
    const current = new Map(targetSettings(TB3, { monitor: true }).map((v) => [settingKey(v), v.words]));
    expect(currentTarget([TB3, JV], current)).toEqual({ target: TB3, channel: 2, pedalCc: 11, monitor: true });
  });
});

describe("parseTargets", () => {
  it("accepts the bundled list", () => {
    const parsed = parseTargets(list);
    expect("targets" in parsed && parsed.targets).toHaveLength(13);
  });

  it("lists every problem", () => {
    const parsed = parseTargets([
      { name: "A", output: 30, channel: 1 },
      { name: "B", output: 0, channel: 0 },
      { output: 0, channel: 1 },
      { name: "A", output: 0, channel: 1 },
    ]);
    expect(parsed).toEqual({ problems: [
      "A: output must be a port index from 0 to 29",
      "B: channel must be from 1 to 16",
      "Target 3: no name",
      "A: the name is used twice",
    ] });
  });

  it("refuses something that isn't a list", () => {
    expect(parseTargets({})).toEqual({ problems: ["The target list must be a JSON array"] });
  });
});
