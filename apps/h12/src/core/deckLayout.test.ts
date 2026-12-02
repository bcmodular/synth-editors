import { describe, expect, it } from "vitest";
import deckJson from "../deck.json";
import list from "../targets.json";
import { deckKeys, parseDeck, pressKey, type DeckDevice, type DeckState } from "./deckLayout";
import { SYNC_DEVICES, type SyncMode, type SyncState } from "./sync";
import { parseTargets, type Target } from "./targets";

const TARGETS = (parseTargets(list) as { targets: Target[] }).targets;
const parsed = parseDeck(deckJson, TARGETS);
const SLOTS: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
const named = (name: string) => TARGETS.find((t) => t.name === name)!;

const sync = (mode: SyncMode | "custom" = "external"): SyncState =>
  ({ devices: SYNC_DEVICES.map((device) => ({ device, mode })), nomeOpen: false });

const state = (over: Partial<DeckState> = {}): DeckState =>
  ({ ready: true, busy: false, off: false, sync: sync(), row3: "variants", pedalCc: 11, ...over });

const on = (name: string, channel = named(name).channel) => state({ active: { target: named(name), channel } });
const labels = (s: DeckState) => deckKeys(SLOTS, s).map((k) => k.label);
// A device's key, by its label: rows 1–2 follow src/deck.json, so the tests don't depend on its order.
const at = (label: string) => SLOTS.findIndex((d) => d.label === label);
const lit = (s: DeckState) => deckKeys(SLOTS, s).flatMap((k, i) => (k.lit ? [i] : []));

describe("parseDeck", () => {
  it("reads src/deck.json: ten devices, the OXI among them", () => {
    expect(parsed).toHaveProperty("slots");
    expect(labels(state()).slice(0, 10)).toEqual(["Volca Kick", "Volca Bass", "TD-3-MO", "JV-2080", "TB-3", "S-1",
      "TR-8S", "SP-404", "iPad", "OXI"]); // as on the X32
  });

  it("gives a device's brand to its key and its ▼ ▲, not to its sync modes", () => {
    const keys = deckKeys(SLOTS, on("JV-2080", 8));
    expect(keys[at("JV-2080")]!.brand).toBe("jv");
    expect(keys[10]!.brand).toBe("jv"); // ▼
    expect(deckKeys(SLOTS, { ...on("JV-2080", 8), row3: "sync" })[10]!.brand).toBeUndefined();
  });

  it("names a missing target and a wrong count", () => {
    expect(parseDeck([{ label: "Nope", target: "Nope" }], TARGETS)).toEqual({ problems: [
      "Nope: no target named Nope", "deck.json has 1 keys, not 10"] });
  });
});

describe("deckKeys", () => {
  it("lights the device the keys play; row 3 shows its sync mode when it has no variants, and DAW is bottom right", () => {
    const s = on("TB-3");
    expect(lit(s)).toEqual([at("TB-3"), 11]); // TB-3, and External
    expect(labels(s).slice(10)).toEqual(["Own seq", "External", "Free", "Pedal", "DAW"]);
  });

  it("steps through the JV-2080's channels with ▼ and ▲, each saying where it goes, the channel between them", () => {
    const keys = deckKeys(SLOTS, on("JV-2080", 8));
    expect(keys.slice(10).map((k) => [k.label, k.sub ?? ""])).toEqual([["▼", "ch 7"], ["ch 8", ""], ["▲", "ch 9"],
      ["Pedal", "CC 11"], ["DAW", ""]]);
    expect(keys[11]).toMatchObject({ kind: "now", enabled: false });
    expect(lit(on("JV-2080", 8))).toEqual([at("JV-2080")]);
    expect(keys[at("JV-2080")]!.sub).toBeUndefined(); // the channel is on the strip
  });

  it("disables ▼ on the first channel and ▲ on the last", () => {
    const at = (ch: number) => deckKeys(SLOTS, on("JV-2080", ch));
    expect([at(6)[10]!.enabled, at(6)[12]!.enabled]).toEqual([false, true]);
    expect(at(6)[10]!.dead).toBe(true); // greyed on the deck too, not only while busy
    expect([at(10)[10]!.enabled, at(10)[12]!.enabled]).toEqual([true, false]);
  });

  it("flips row 3 to the sync modes the JV-2080 has: no Own sequencer", () => {
    expect(labels({ ...on("JV-2080"), row3: "sync" }).slice(10)).toEqual(["External", "Free", "", "Pedal", "DAW"]);
  });

  it("steps through the SP-404's modes, and shows its sync mode when flipped", () => {
    expect(deckKeys(SLOTS, on("SP-404 pads ch 2")).slice(10, 13).map((k) => k.sub ?? k.label)).toEqual(["Pads 1",
      "Pads 2", "Vocoder"]);
    expect(lit({ ...on("SP-404 pads ch 2"), row3: "sync", sync: sync("free") })).toEqual([at("SP-404"), 12]);
  });

  it("lights no sync mode when a device's sync bits are custom (the strip says so)", () => {
    expect(lit({ ...on("S-1"), sync: sync("custom") })).toEqual([at("S-1")]);
  });

  it("lights DAW and leaves row 3 blank when off, or on the OXI (no sync row)", () => {
    expect(lit(state({ off: true }))).toEqual([14]);
    expect(labels(on("OXI")).slice(10)).toEqual(["", "", "", "Pedal", "DAW"]);
    expect(lit(on("OXI"))).toEqual([at("OXI")]);
  });

  it("disables every key until the H12 is ready, and while it writes", () => {
    expect(deckKeys(SLOTS, state({ ready: false })).some((k) => k.enabled)).toBe(false);
    expect(deckKeys(SLOTS, { ...on("TB-3"), busy: true }).some((k) => k.enabled)).toBe(false);
  });
});

describe("pressKey", () => {
  it("opens the number pad from the pedal key", () => {
    expect(pressKey(SLOTS, on("TB-3"), 13)).toEqual({ kind: "pad" });
  });

  it("switches to another device, on its first variant, and Off from the bottom right", () => {
    expect(pressKey(SLOTS, on("TB-3"), at("SP-404"))).toEqual({ kind: "switch", target: named("SP-404 chromatic"), channel: 16 });
    expect(pressKey(SLOTS, on("TB-3"), at("JV-2080"))).toEqual({ kind: "switch", target: named("JV-2080"), channel: 6 });
    expect(pressKey(SLOTS, on("TB-3"), at("OXI"))).toEqual({ kind: "switch", target: named("OXI"), channel: 14 });
    expect(pressKey(SLOTS, on("TB-3"), 14)).toEqual({ kind: "off" });
  });

  it("goes back to the variant a device was last on", () => {
    const last = { "JV-2080": "ch 9", "SP-404": "Vocoder" };
    expect(pressKey(SLOTS, { ...on("TB-3"), last }, at("JV-2080"))).toEqual({ kind: "switch", target: named("JV-2080"), channel: 9 });
    expect(pressKey(SLOTS, { ...on("TB-3"), last }, at("SP-404"))).toMatchObject({ target: named("SP-404 vocoder") });
    expect(pressKey(SLOTS, { ...on("TB-3"), last: { "JV-2080": "gone" } }, at("JV-2080"))).toMatchObject({ channel: 6 });
  });

  it("flips row 3 when the lit device is pressed again, if it has variants; else switches again", () => {
    expect(pressKey(SLOTS, on("JV-2080"), at("JV-2080"))).toEqual({ kind: "row3", row3: "sync" });
    expect(pressKey(SLOTS, { ...on("JV-2080"), row3: "sync" }, at("JV-2080"))).toEqual({ kind: "row3", row3: "variants" });
    expect(pressKey(SLOTS, on("TB-3"), at("TB-3"))).toEqual({ kind: "switch", target: named("TB-3"), channel: 2 }); // "Already on"
  });

  it("steps with ▼ and ▲, and picks a sync mode in row 3", () => {
    expect(pressKey(SLOTS, on("JV-2080", 8), 10)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 7 });
    expect(pressKey(SLOTS, on("JV-2080", 8), 12)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 9 });
    expect(pressKey(SLOTS, on("JV-2080", 8), 11)).toEqual({ kind: "none" }); // the channel, shown
    expect(pressKey(SLOTS, on("SP-404 chromatic"), 12)).toEqual({ kind: "switch", target: named("SP-404 pads ch 1"),
      channel: named("SP-404 pads ch 1").channel });
    expect(pressKey(SLOTS, on("TR-8S"), 10)).toEqual({ kind: "sync", device: SYNC_DEVICES[2], mode: "own" });
    expect(pressKey(SLOTS, { ...on("JV-2080"), row3: "sync" }, 10)).toEqual({ kind: "sync", device: SYNC_DEVICES[1],
      mode: "external" });
  });

  it("sets the Thru5 group's sync from any device behind it, and the iPad's on its own", () => {
    expect(pressKey(SLOTS, on("Volca Kick"), 12)).toEqual({ kind: "sync", device: SYNC_DEVICES[3], mode: "free" });
    expect(pressKey(SLOTS, on("iPad"), 10)).toEqual({ kind: "sync", device: SYNC_DEVICES[6], mode: "own" });
    expect(SYNC_DEVICES[6]!.output).toBe(25); // MIDI Out 2
  });

  it("does nothing on a blank key, past either end, while busy, or before the H12 is ready", () => {
    expect(pressKey(SLOTS, { ...on("JV-2080"), row3: "sync" }, 12)).toEqual({ kind: "none" });
    expect(pressKey(SLOTS, on("JV-2080", 6), 10)).toEqual({ kind: "none" });
    expect(pressKey(SLOTS, { ...on("TB-3"), busy: true }, 5)).toEqual({ kind: "none" });
    expect(pressKey(SLOTS, state({ ready: false }), 5)).toEqual({ kind: "none" });
    expect(pressKey(SLOTS, state({ off: true }), 12)).toEqual({ kind: "none" });
  });
});
