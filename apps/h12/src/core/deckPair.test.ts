import { describe, expect, it } from "vitest";
import deckJson from "../deck.json";
import list from "../targets.json";
import { parseDeck, type DeckDevice, type DeckState } from "./deckLayout";
import { leftKeys, pairTiles, pressLeft, pressRight, rightKeys } from "./deckPair";
import { h12Tile } from "./deckStrip";
import { SYNC_DEVICES, type SyncState } from "./sync";
import { parseTargets, type Target } from "./targets";

const TARGETS = (parseTargets(list) as { targets: Target[] }).targets;
const parsed = parseDeck(deckJson, TARGETS);
const SLOTS: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
const named = (name: string) => TARGETS.find((t) => t.name === name)!;

const sync = (): SyncState => ({ devices: SYNC_DEVICES.map((device) => ({ device, mode: "external" })), nomeOpen: false });
const state = (over: Partial<DeckState> = {}): DeckState =>
  ({ ready: true, busy: false, off: false, sync: sync(), row3: "variants", pedalCc: 11, ...over });
const on = (name: string, channel = named(name).channel) => state({ active: { target: named(name), channel } });
const at = (label: string) => SLOTS.findIndex((d) => d.label === label);
const labels = (keys: { label: string }[]) => keys.map((k) => k.label);

describe("leftKeys", () => {
  it("has the ten devices, four keys kept for plugins, and DAW bottom right", () => {
    const keys = leftKeys(SLOTS, on("TB-3"));
    expect(labels(keys)).toEqual([...SLOTS.map((d) => d.label), "", "", "", "", "DAW"]);
    expect(keys.flatMap((k, i) => (k.lit ? [i] : []))).toEqual([at("TB-3")]);
  });
});

describe("rightKeys", () => {
  it("shows the JV-2080's ▼ channel ▲, Pedal and Editor in row 1, its sync modes in row 2", () => {
    const keys = rightKeys(SLOTS, on("JV-2080", 8));
    expect(labels(keys)).toEqual(["▼", "ch 8", "▲", "Pedal", "Editor", "External", "Free", "", "", "", "", "", "", "",
      ""]);
    expect(keys[4]).toMatchObject({ kind: "editor", sub: "JV-2080", enabled: true });
  });

  it("leaves ▼ ▲ and Editor out for a device with neither, and shows all three sync modes", () => {
    expect(labels(rightKeys(SLOTS, on("TR-8S")).slice(0, 8))).toEqual(["", "", "", "Pedal", "", "Own seq", "External",
      "Free"]);
  });

  it("steps through the SP-404's modes", () => {
    expect(rightKeys(SLOTS, on("SP-404 pads ch 1")).slice(0, 3).map((k) => k.sub ?? k.label)).toEqual(["Chromatic",
      "Pads 1", "Pads 2"]);
  });

  it("is blank with no synth (DAW), or before the H12 is read", () => {
    expect(rightKeys(SLOTS, state({ off: true })).every((k) => k.kind === "blank")).toBe(true);
    expect(rightKeys(SLOTS, state({ ready: false })).every((k) => k.kind === "blank")).toBe(true);
  });

  it("keeps Editor pressable while the H12 writes", () => {
    expect(rightKeys(SLOTS, { ...on("TB-3"), busy: true })[4]).toMatchObject({ kind: "editor", enabled: true });
  });
});

describe("pressLeft", () => {
  it("switches to another device, on the variant it was last on, and to DAW", () => {
    expect(pressLeft(SLOTS, on("TB-3"), at("JV-2080"))).toEqual({ kind: "switch", target: named("JV-2080"), channel: 6 });
    const last = { "SP-404": "Vocoder" };
    expect(pressLeft(SLOTS, { ...on("TB-3"), last }, at("SP-404"))).toMatchObject({ target: named("SP-404 vocoder") });
    expect(pressLeft(SLOTS, on("TB-3"), 14)).toEqual({ kind: "off" });
  });

  it("opens the lit device's editor when pressed again; one without an editor switches again", () => {
    expect(pressLeft(SLOTS, on("JV-2080", 8), at("JV-2080"))).toEqual({ kind: "editor", editor: "jv2080" });
    expect(pressLeft(SLOTS, on("SP-404 vocoder"), at("SP-404"))).toEqual({ kind: "editor", editor: "sp404" });
    expect(pressLeft(SLOTS, on("TR-8S"), at("TR-8S"))).toEqual({ kind: "switch", target: named("TR-8S"), channel: 10 });
  });

  it("does nothing on the plugin keys, while busy, or before the H12 is ready", () => {
    expect(pressLeft(SLOTS, on("TB-3"), 10)).toEqual({ kind: "none" });
    expect(pressLeft(SLOTS, { ...on("TB-3"), busy: true }, at("S-1"))).toEqual({ kind: "none" });
    expect(pressLeft(SLOTS, state({ ready: false }), at("S-1"))).toEqual({ kind: "none" });
  });
});

describe("pressRight", () => {
  it("steps channels with ▼ ▲, opens the pad from Pedal and the editor from Editor", () => {
    expect(pressRight(SLOTS, on("JV-2080", 8), 0)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 7 });
    expect(pressRight(SLOTS, on("JV-2080", 8), 2)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 9 });
    expect(pressRight(SLOTS, on("JV-2080", 8), 1)).toEqual({ kind: "none" });
    expect(pressRight(SLOTS, on("JV-2080", 8), 3)).toEqual({ kind: "pad" });
    expect(pressRight(SLOTS, { ...on("JV-2080", 8), busy: true }, 4)).toEqual({ kind: "editor", editor: "jv2080" });
  });

  it("sets the device's sync mode from row 2", () => {
    expect(pressRight(SLOTS, on("TR-8S"), 5)).toEqual({ kind: "sync", device: SYNC_DEVICES[2], mode: "own" });
    expect(pressRight(SLOTS, on("JV-2080"), 5)).toEqual({ kind: "sync", device: SYNC_DEVICES[1], mode: "external" });
    expect(pressRight(SLOTS, on("JV-2080"), 7)).toEqual({ kind: "none" }); // the JV-2080 has no Own seq
  });

  it("does nothing with no synth, on ▼ ▲ of a device without variants, or on Editor without an editor", () => {
    expect(pressRight(SLOTS, state({ off: true }), 5)).toEqual({ kind: "none" });
    expect(pressRight(SLOTS, on("TR-8S"), 0)).toEqual({ kind: "none" });
    expect(pressRight(SLOTS, on("TR-8S"), 4)).toEqual({ kind: "none" });
  });
});

describe("pairTiles", () => {
  it("puts channel, sync and the H12 on the right, and keeps the left's free", () => {
    const tiles = pairTiles(SLOTS, on("JV-2080", 8), h12Tile({ ready: true, busy: false }));
    expect(tiles.right.map((t) => t.big)).toEqual(["ch 8", "External", "Ready"]);
    expect(tiles.left.map((t) => t.big)).toEqual(["", "", ""]);
  });
});
