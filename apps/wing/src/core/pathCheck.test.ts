import { describe, expect, it } from "vitest";
import { checkOutcome, checkPath, pathText } from "./pathCheck";
import { studio } from "./testStudio";

const check = (desk: ReturnType<typeof studio>, source: string, destination: string) => checkPath(desk, { source, destination });

describe("checkPath to a bus", () => {
  it("finds nothing wrong with a working send, and says where the bus goes", () => {
    const desk = studio();
    desk.set("/ch/1/fdr", 0);
    const report = check(desk, "Volca Kick", "Reverb");
    expect(report).toEqual({ route: "Volca Kick (ch 1) → Reverb (bus 2) → FX 1, the main mix", blocks: [] });
    expect(pathText(report)).toContain("Nothing in the desk's settings stops it.");
  });

  it("lists a send that is off, in the desk's names", () => {
    expect(check(studio(), "S-1", "Reverb").blocks).toContain("S-1's send to Reverb is off");
  });

  it("counts the fader and DCAs only for a post-fader send", () => {
    const desk = studio(); // every channel fader starts at -∞
    expect(check(desk, "Volca Kick", "Reverb").blocks).toEqual(["ch 1's fader is at -∞"]);
    expect(check(desk, "TR-8S", "P-6").blocks).toEqual([]); // pre-fader
    desk.set("/ch/1/fdr", 0);
    desk.set("/ch/1/tags", "#D3,#M2");
    desk.set("/dca/3/mute", 1);
    expect(check(desk, "Volca Kick", "Reverb").blocks).toEqual(["ch 1 is in DCA 3, which is muted"]);
    desk.set("/dca/3/mute", 0);
    desk.set("/dca/3/fdr", -144);
    expect(check(desk, "Volca Kick", "Reverb").blocks).toEqual(["ch 1 is in DCA 3, whose fader is at -∞"]);
  });

  it("lists mutes, mute groups, a missing input, a send at -∞ and the bus itself, in path order", () => {
    const desk = studio();
    desk.set("/ch/6/in/conn/grp", "OFF");
    desk.set("/ch/6/mute", 1);
    desk.set("/ch/6/tags", "#M2");
    desk.set("/mgrp/2/mute", 1);
    desk.set("/ch/6/send/6/lvl", -144);
    desk.set("/bus/6/mute", 1);
    expect(check(desk, "TR-8S", "P-6").blocks).toEqual([
      "ch 6 has no input: no socket is patched to it", "ch 6 is muted", "ch 6 is in mute group 2, which is on",
      "TR-8S's send to P-6 is at -∞", "P-6 (bus 6) is muted",
    ]);
    desk.set("/bus/6/mute", 0);
    desk.set("/ch/6/in/set/altsrc", 1);
    expect(check(desk, "TR-8S", "P-6").blocks[0]).toBe("ch 6 is switched to its alternate input, which has none");
    desk.set("/ch/6/in/conn/altgrp", "USB");
    desk.set("/ch/6/in/conn/altin", 33);
    expect(check(desk, "TR-8S", "P-6").blocks[0]).toBe("ch 6 is switched to its alternate input (USB 33), so it hears that and not its socket");
    desk.set("/ch/6/in/set/altsrc", 0);
    desk.set("/ch/6/in/set/srcauto", 1);
    expect(check(desk, "TR-8S", "P-6").blocks[0]).toBe("ch 6 has no input: no socket is patched to it");
    desk.set("/io/altsw", 1);
    expect(check(desk, "TR-8S", "P-6").blocks[0]).toBe("ch 6 is switched to its alternate input (USB 33), so it hears that and not its socket (it follows the desk's global input switch, which is on Alt)");
    desk.set("/io/altsw", 0);
    desk.set("/bus/6/fdr", -144);
    expect(check(desk, "TR-8S", "P-6").blocks.at(-1)).toBe("P-6's master is at -∞");
  });

  it("says when the bus goes nowhere, or its effect isn't on the main mix", () => {
    const desk = studio();
    desk.set("/bus/2/main/1/on", 0);
    expect(check(desk, "Volca Kick", "Reverb").blocks).toContain("Reverb has an effect but isn't on the main mix, so the effect isn't heard");
    desk.set("/io/out/AUX/1/grp", "OFF");
    desk.set("/io/out/AUX/2/grp", "OFF");
    expect(check(desk, "TR-8S", "P-6").blocks).toEqual(["P-6 goes to no output and isn't on the main mix"]);
  });
});

describe("checkPath to the main mix", () => {
  it("follows the fader, the main assignment and the main fader", () => {
    const desk = studio();
    expect(check(desk, "S-1", "main")).toEqual({ route: "S-1 (ch 11) → the main mix", blocks: ["ch 11's fader is at -∞"] });
    desk.set("/ch/11/fdr", 0);
    expect(check(desk, "S-1", "the main mix").blocks).toEqual([]);
    desk.set("/ch/11/main/1/on", 0);
    desk.set("/main/1/mute", 1);
    expect(check(desk, "S-1", "LR").blocks).toEqual(["ch 11 isn't assigned to the main mix", "the main mix is muted"]);
    desk.set("/main/1/mute", 0);
    desk.set("/main/1/fdr", -144);
    expect(check(desk, "S-1", "main").blocks.at(-1)).toBe("the main fader is at -∞");
  });
});

describe("checkOutcome", () => {
  it("reports for the chat, or says which name it didn't know", () => {
    const desk = studio();
    expect(checkOutcome(desk, { source: "S-1", destination: "Reverb" })).toEqual({
      kind: "state", text: "Checked S-1 (ch 11) → Reverb (bus 2) → FX 1, the main mix. What stops it:\n- ch 11's fader is at -∞\n- S-1's send to Reverb is off",
    });
    expect(checkOutcome(desk, { source: "Kazoo", destination: "Reverb" }).kind).toBe("refused");
  });
});
