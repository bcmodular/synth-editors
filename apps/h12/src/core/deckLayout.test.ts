import { describe, expect, it } from "vitest";
import deckJson from "../deck.json";
import list from "../targets.json";
import { deckKeys, parseDeck, pressKey, type DeckSlot, type DeckState } from "./deckLayout";
import { SYNC_DEVICES, type SyncMode, type SyncState } from "./sync";
import { parseTargets, type Target } from "./targets";

const TARGETS = (parseTargets(list) as { targets: Target[] }).targets;
const parsed = parseDeck(deckJson, TARGETS);
const SLOTS: DeckSlot[] = "slots" in parsed ? parsed.slots : [];
const named = (name: string) => TARGETS.find((t) => t.name === name)!;

const sync = (mode: SyncMode | "custom" = "external"): SyncState =>
  ({ devices: SYNC_DEVICES.map((device) => ({ device, mode })), nomeOpen: false });

const state = (over: Partial<DeckState> = {}): DeckState =>
  ({ ready: true, busy: false, off: false, sync: sync(), row3: "variants", ...over });

const on = (name: string, channel = named(name).channel) => state({ active: { target: named(name), channel } });
const labels = (s: DeckState) => deckKeys(SLOTS, s).map((k) => k.label);
const lit = (s: DeckState) => deckKeys(SLOTS, s).flatMap((k, i) => (k.lit ? [i] : []));

describe("parseDeck", () => {
  it("reads src/deck.json: nine devices and Off, the OXI left out", () => {
    expect(parsed).toHaveProperty("slots");
    expect(labels(state()).slice(0, 10)).toEqual(["TB-3", "TD-3-MO", "Volca Bass", "S-1", "JV-2080", "TR-8S",
      "Volca Kick", "SP-404", "iPad", "Off"]);
  });

  it("gives a device's brand to its key and its variants, not to its sync modes", () => {
    const keys = deckKeys(SLOTS, on("JV-2080", 8));
    expect(keys[4]!.brand).toBe("jv");
    expect(keys[10]!.brand).toBe("jv"); // ch 6
    expect(deckKeys(SLOTS, { ...on("JV-2080", 8), row3: "sync" })[10]!.brand).toBeUndefined();
  });

  it("names a missing target, a wrong count and too many variants", () => {
    const tooMany = { label: "Many", variants: [1, 2, 3, 4, 5, 6].map(() => ({ label: "x", target: "TB-3" })) };
    expect(parseDeck([{ label: "Nope", target: "Nope" }, tooMany], TARGETS)).toEqual({ problems: [
      "Nope: no target named Nope", "Many: more than 5 variants", "deck.json has 2 keys, not 10"] });
  });
});

describe("deckKeys", () => {
  it("lights the device the keys play, and row 3 shows its sync mode when it has no variants", () => {
    const s = on("TB-3");
    expect(lit(s)).toEqual([0, 11]); // TB-3, and External
    expect(labels(s).slice(10)).toEqual(["Own seq", "External", "Free", "", ""]);
  });

  it("shows the JV-2080's channels in row 3, the one it's on lit, and the channel on its key", () => {
    const s = on("JV-2080", 8);
    expect(labels(s).slice(10)).toEqual(["ch 6", "ch 7", "ch 8", "ch 9", "ch 10"]);
    expect(lit(s)).toEqual([4, 12]);
    expect(deckKeys(SLOTS, s)[4]!.sub).toBe("ch 8");
  });

  it("flips row 3 to the sync modes the JV-2080 has: no Own sequencer", () => {
    expect(labels({ ...on("JV-2080"), row3: "sync" }).slice(10)).toEqual(["External", "Free", "", "", ""]);
  });

  it("shows the SP-404's modes, and its sync mode when flipped", () => {
    expect(labels(on("SP-404 pads ch 2")).slice(10)).toEqual(["Chromatic", "Pads 1", "Pads 2", "Vocoder", ""]);
    expect(lit(on("SP-404 pads ch 2"))).toEqual([7, 12]);
    expect(lit({ ...on("SP-404 pads ch 2"), row3: "sync", sync: sync("free") })).toEqual([7, 12]);
  });

  it("says when a device's sync bits are custom", () => {
    expect(labels({ ...on("S-1"), sync: sync("custom") }).slice(10)).toEqual(["Own seq", "External", "Free", "Custom", ""]);
  });

  it("lights Off and leaves row 3 blank when off, or on a target without a key (the OXI)", () => {
    expect(lit(state({ off: true }))).toEqual([9]);
    expect(labels(on("OXI")).slice(10)).toEqual(["", "", "", "", ""]);
    expect(lit(on("OXI"))).toEqual([]);
  });

  it("disables every key until the H12 is ready, and while it writes", () => {
    expect(deckKeys(SLOTS, state({ ready: false })).some((k) => k.enabled)).toBe(false);
    expect(deckKeys(SLOTS, { ...on("TB-3"), busy: true }).some((k) => k.enabled)).toBe(false);
  });
});

describe("pressKey", () => {
  it("switches to another device, on its first variant", () => {
    expect(pressKey(SLOTS, on("TB-3"), 7)).toEqual({ kind: "switch", target: named("SP-404 chromatic"), channel: 16 });
    expect(pressKey(SLOTS, on("TB-3"), 4)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 6 });
    expect(pressKey(SLOTS, on("TB-3"), 9)).toEqual({ kind: "off" });
  });

  it("flips row 3 when the lit device is pressed again, if it has variants; else switches again", () => {
    expect(pressKey(SLOTS, on("JV-2080"), 4)).toEqual({ kind: "row3", row3: "sync" });
    expect(pressKey(SLOTS, { ...on("JV-2080"), row3: "sync" }, 4)).toEqual({ kind: "row3", row3: "variants" });
    expect(pressKey(SLOTS, on("TB-3"), 0)).toEqual({ kind: "switch", target: named("TB-3"), channel: 2 }); // "Already on"
  });

  it("picks a variant or a sync mode in row 3", () => {
    expect(pressKey(SLOTS, on("JV-2080"), 13)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 9 });
    expect(pressKey(SLOTS, on("TR-8S"), 10)).toEqual({ kind: "sync", device: SYNC_DEVICES[2], mode: "own" });
    expect(pressKey(SLOTS, { ...on("JV-2080"), row3: "sync" }, 10)).toEqual({ kind: "sync", device: SYNC_DEVICES[1],
      mode: "external" });
  });

  it("sets the Thru5 group's sync from any device behind it", () => {
    expect(pressKey(SLOTS, on("Volca Kick"), 12)).toEqual({ kind: "sync", device: SYNC_DEVICES[3], mode: "free" });
  });

  it("does nothing on a blank key, while busy, or before the H12 is ready", () => {
    expect(pressKey(SLOTS, on("TB-3"), 14)).toEqual({ kind: "none" });
    expect(pressKey(SLOTS, { ...on("TB-3"), busy: true }, 5)).toEqual({ kind: "none" });
    expect(pressKey(SLOTS, state({ ready: false }), 5)).toEqual({ kind: "none" });
    expect(pressKey(SLOTS, state({ off: true }), 12)).toEqual({ kind: "none" });
  });
});
