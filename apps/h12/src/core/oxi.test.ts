import { describe, expect, it } from "vitest";
import { OXI_SETTINGS, oxiState, setDrums, setToMac } from "./oxi";
import { applySettings, readSettings } from "./switcher";
import type { Plan } from "./sync";
import { testHub } from "./testHub";

// As read on the H12 on 2026-12-31: OXI 1 to the TB-3, the TR-8S and MIDI Out 1–3; OXI 2 to the JV-2080 and MIDI Out 5.
const ONE = 0x07000005;
const TWO = 0x10000002;
const MAC_1 = 1 << 17;
const MAC_2 = 1 << 18;
const TR8S = 1 << 2;

const currentOf = (one: number, two = TWO) => new Map([["0:4", [one]], ["0:5", [two]]]);
const words = (p: Plan) => ("ok" in p ? p.ok.map((v) => [v.index, v.words[0]]) : p.problem);

describe("the OXI's routes", () => {
  it("sends a port to the Mac and back, keeping the synths", () => {
    expect(words(setToMac(currentOf(ONE), "oxi1", true))).toEqual([[4, ONE | MAC_1]]);
    expect(words(setToMac(currentOf(ONE | MAC_1), "oxi1", false))).toEqual([[4, ONE]]);
    expect(words(setToMac(currentOf(ONE), "oxi2", true))).toEqual([[5, TWO | MAC_2]]);
    expect(words(setToMac(currentOf(ONE, TWO | MAC_2), "oxi2", false))).toEqual([[5, TWO]]);
  });

  it("auditions drums: the Mac instead of the TR-8S, and the normal layout again after", () => {
    const auditioning = (ONE | MAC_1) & ~TR8S;
    expect(words(setDrums(currentOf(ONE), true))).toEqual([[4, auditioning]]);
    expect(oxiState(currentOf(auditioning))).toEqual({ toMac: { oxi1: true, oxi2: false }, drums: true, silent: false });
    expect(words(setDrums(currentOf(auditioning), false))).toEqual([[4, ONE]]);
    // Taking OXI 1 off the Mac must not leave its drums playing nothing.
    expect(words(setToMac(currentOf(auditioning), "oxi1", false))).toEqual([[4, ONE]]);
  });

  it("writes one setting, reads it back, and refuses any other route of the OXI's", async () => {
    const hub = testHub({ settings: { "0:4": [ONE], "0:5": [TWO] } });
    const read = await readSettings(hub.io, OXI_SETTINGS);
    if ("problem" in read) throw new Error(read.problem);
    const plan = setDrums(read.ok, true);
    if ("problem" in plan) throw new Error(plan.problem);
    expect((await applySettings(hub.io, plan.ok, read.ok, OXI_SETTINGS)).problem).toBeUndefined();
    expect(hub.writes()).toEqual(["0:4"]);
    const other = { ...plan.ok[0]!, words: [ONE ^ 1] }; // the TB-3's route
    await expect(applySettings(hub.io, [other], read.ok, OXI_SETTINGS)).rejects.toThrow("may change");
    expect(hub.writes()).toEqual(["0:4"]);
  });
});
