import { describe, expect, it } from "vitest";
import { checkPath } from "./pathCheck";
import { studio } from "./testStudio";

const check = (desk: ReturnType<typeof studio>, source: string, destination: string) => checkPath(desk, { source, destination });

describe("checkPath to a bus", () => {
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
});

