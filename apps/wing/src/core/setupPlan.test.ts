import { describe, expect, it } from "vitest";
import studioFile from "../../rig/studio.json";
import { refuseOutside } from "./applier";
import { parseRigFile } from "./rigFile";
import { desiredTargets, driftText, planSetup, SETUP_ALLOWED } from "./setupPlan";
import { studio } from "./testStudio";

const rig = parseRigFile(studioFile);

describe("desiredTargets", () => {
  const targets = desiredTargets(rig, studio().get);
  const valueAt = (address: string) => targets.find((t) => t.param.address === address)?.value;

  it("writes only what setup is allowed to, and never gain or phantom power", () => {
    expect(() => refuseOutside(targets, SETUP_ALLOWED)).not.toThrow();
    expect(targets.filter((t) => /\/(g|vph|trim)$/.test(t.param.address))).toEqual([]);
  });

  it("puts each source's socket on its channel, as a pair or alone", () => {
    expect(valueAt("/io/in/SC/1/mode")).toBe("ST");
    expect(valueAt("/ch/9/in/conn/grp")).toBe("SC"); // the Midas, over StageConnect
    expect(valueAt("/ch/9/in/conn/in")).toBe(1);
    expect(valueAt("/io/in/LCL/21/mode")).toBe("M");
    expect(valueAt("/ch/25/in/conn/grp")).toBe("USB");
    expect(valueAt("/io/in/USB/1/mode")).toBe("ST");
  });

  it("names and colours the strips, and unnames the spare ones", () => {
    expect(valueAt("/ch/9/name")).toBe("TR-8S");
    expect(valueAt("/ch/9/col")).toBe(9);
    expect(valueAt("/ch/9/clink")).toBe(0); // or the desk shows the socket's blank name
    expect(valueAt("/ch/15/name")).toBe(""); // spare
    expect([valueAt("/ch/15/in/conn/grp"), valueAt("/ch/15/in/conn/altgrp")]).toEqual(["OFF", "OFF"]); // or it doubles whatever was there before
    expect(valueAt("/bus/5/name")).toBe("To SP-404");
    expect(valueAt("/bus/7/name")).toBe("");
  });

  it("sets each bus's tap on every input, its master, and whether it goes to the main mix", () => {
    expect(valueAt("/ch/1/send/5/mode")).toBe("PRE");
    expect(valueAt("/aux/8/send/1/mode")).toBe("POST");
    expect(valueAt("/bus/1/fdr")).toBe(0);
    expect(valueAt("/bus/1/main/1/on")).toBe(1);
    expect(valueAt("/bus/5/main/1/on")).toBe(0);
  });

  it("switches every input's send to a named bus on, so its level alone brings it in, but never sets the level", () => {
    expect([valueAt("/ch/1/send/1/on"), valueAt("/aux/8/send/4/on"), valueAt("/ch/8/send/5/on"), valueAt("/ch/14/send/6/on")]).toEqual([1, 1, 1, 1]);
    expect(valueAt("/ch/1/send/7/on")).toBeUndefined(); // a spare bus
    expect(targets.filter((t) => /\/send\/\d+\/lvl$/.test(t.param.address))).toEqual([]);
  });

  it("keeps a sampler's own channel out of the bus that feeds it: that would loop", () => {
    expect([valueAt("/ch/17/send/5/on"), valueAt("/ch/18/send/6/on"), valueAt("/ch/19/send/6/on")]).toEqual([0, 0, 0]);
  });

  it("puts the pedal in an FX slot: the External effect, sent from its XLR out and returned on its socket", () => {
    const pedal = { slot: 16, name: "King Rat", send: "XLR out 4", return: "LCL 23" };
    const targets = desiredTargets(parseRigFile({ ...studioFile, inserts: [pedal] }), studio().get);
    const valueAt = (address: string) => targets.find((t) => t.param.address === address)?.value;
    expect([valueAt("/io/out/LCL/4/grp"), valueAt("/io/out/LCL/4/in")]).toEqual(["SEND", 31]); // FX 16's send, left side
    expect([valueAt("/fx/16/mdl"), valueAt("/fx/16/egrp"), valueAt("/fx/16/ein"), valueAt("/fx/16/emode")]).toEqual(["EXT", "LCL", 23, "M"]);
    const step = (address: string) => targets.find((t) => t.param.address === address)!.step!;
    expect(step("/fx/16/mdl")).toBeLessThan(step("/fx/16/egrp")); // the settings exist only once the model is loaded
    expect(valueAt("/io/in/LCL/23/name")).toBe("King Rat"); // an FX slot has no name of its own
  });

  it("never touches a channel's icon: those are chosen on the desk", () => {
    expect(targets.filter((t) => /icon/.test(t.param.address))).toEqual([]);
    expect(SETUP_ALLOWED.some((allowed) => allowed.test("/ch/7/icon"))).toBe(false);
  });

  it("feeds the samplers' XLR outs from both sides of their bus", () => {
    expect([valueAt("/io/out/LCL/5/in"), valueAt("/io/out/LCL/6/in")]).toEqual([9, 10]);
    expect([valueAt("/io/out/LCL/7/grp"), valueAt("/io/out/LCL/7/in"), valueAt("/io/out/LCL/8/in")]).toEqual(["BUS", 11, 12]);
  });

  it("puts the speakers and the phones on the monitor path, with both paths switched on", () => {
    expect([valueAt("/io/out/LCL/1/grp"), valueAt("/io/out/LCL/1/in"), valueAt("/io/out/LCL/2/in")]).toEqual(["MON", 3, 4]);
    expect([valueAt("/io/out/AUX/7/grp"), valueAt("/io/out/AUX/7/in"), valueAt("/io/out/AUX/8/in")]).toEqual(["MON", 1, 2]);
    expect([valueAt("/cfg/mon/2/lvl"), valueAt("/cfg/solo/mon")]).toEqual([-20, "PH+SPK"]);
  });

  it("puts the main mix straight on XLR outs when the file asks, and leaves the monitor switch alone", () => {
    const file = { ...studioFile, outputs: studioFile.outputs.map((o) => (o.output === "XLR out 1-2" ? { output: o.output, source: "main" } : o)) };
    const at = (address: string) => desiredTargets(parseRigFile(file), studio().get).find((t) => t.param.address === address)?.value;
    expect([at("/io/out/LCL/1/grp"), at("/io/out/LCL/1/in"), at("/io/out/LCL/2/in")]).toEqual(["MAIN", 1, 2]);
    expect([at("/cfg/mon/2/lvl"), at("/cfg/solo/mon")]).toEqual([undefined, undefined]);
  });

  it("puts the speakers on other sockets, at another level, as the file has them", () => {
    const buses = studioFile.buses.filter((b) => b.bus !== 6); // the tablet's bus has these XLR outs in the studio's file
    const file = { ...studioFile, buses, outputs: [{ output: "XLR out 7-8", source: "monitor speakers", level: "-6 dB" }] };
    const at = (address: string) => desiredTargets(parseRigFile(file), studio().get).find((t) => t.param.address === address)?.value;
    expect([at("/io/out/LCL/7/grp"), at("/io/out/LCL/7/in"), at("/io/out/LCL/8/in"), at("/cfg/mon/2/lvl")]).toEqual(["MON", 3, 4, -6]);
  });

  it("records each source dry from its socket, and brings the track back as the channel's alternate input", () => {
    expect([valueAt("/io/out/USB/27/grp"), valueAt("/io/out/USB/27/in"), valueAt("/io/out/USB/28/in")]).toEqual(["LCL", 17, 18]);
    expect([valueAt("/ch/4/in/conn/altgrp"), valueAt("/ch/4/in/conn/altin"), valueAt("/io/in/USB/27/mode")]).toEqual(["USB", 27, "ST"]);
    expect([valueAt("/io/out/USB/48/in"), valueAt("/ch/13/in/conn/altin"), valueAt("/io/in/USB/48/mode")]).toEqual([6, 48, "M"]);
    expect(valueAt("/ch/25/in/conn/altgrp")).toBeUndefined(); // a DAW return has no track
    expect(targets.filter((t) => t.param.address.endsWith("/in/set/altsrc"))).toEqual([]); // the switch is the listener's
  });

  it("records the main mix and the effect buses as heard", () => {
    expect([valueAt("/io/out/USB/1/grp"), valueAt("/io/out/USB/1/in"), valueAt("/io/out/USB/2/in")]).toEqual(["MAIN", 1, 2]);
    expect([valueAt("/io/out/USB/9/grp"), valueAt("/io/out/USB/9/in"), valueAt("/io/out/USB/10/in")]).toEqual(["BUS", 7, 8]);
  });

  it("inserts each effect slot on its bus, keeping the insert point it is already at", () => {
    expect(valueAt("/bus/1/preins/ins")).toBe("FX1");
    const desk = studio();
    desk.set("/bus/3/postins/ins", "FX3");
    const moved = desiredTargets(rig, desk.get);
    expect(moved.find((t) => t.param.address === "/bus/3/postins/ins")?.value).toBe("FX3");
    expect(moved.find((t) => t.param.address === "/bus/3/preins/ins")).toBeUndefined();
  });
});

describe("planSetup", () => {
  it("lists only what differs, by area, and matches once applied", () => {
    const desk = studio();
    const plan = planSetup(desiredTargets(rig, desk.get), desk.get, rig.manual);
    expect(plan.changes.length).toBeGreaterThan(50);
    expect(plan.byArea.channels.map((c) => c.what)).toContain('ch 18 named "Tablet"');
    expect(plan.byArea.channels.map((c) => c.what)).not.toContain('ch 1 named "Volca Kick"'); // already so
    expect(plan.manual).toEqual(rig.manual);
    for (const c of plan.changes) desk.set(c.param.address, c.value);
    const after = planSetup(desiredTargets(rig, desk.get), desk.get);
    expect(after.changes).toEqual([]);
    expect(driftText(after)).toBe(`The desk matches the rig file (${after.unchanged} settings checked).`);
  });
});
