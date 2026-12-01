import { describe, expect, it } from "vitest";
import deckJson from "../deck.json";
import list from "../targets.json";
import { parseDeck, type DeckDevice, type DeckState } from "./deckLayout";
import { h12Tile, stripTiles } from "./deckStrip";
import { SYNC_DEVICES, type SyncMode } from "./sync";
import { parseTargets, type Target } from "./targets";

const TARGETS = (parseTargets(list) as { targets: Target[] }).targets;
const parsed = parseDeck(deckJson, TARGETS);
const SLOTS: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
const named = (name: string) => TARGETS.find((t) => t.name === name)!;
const READY = h12Tile({ ready: true, busy: false });

const state = (mode: SyncMode | "custom", over: Partial<DeckState> = {}): DeckState => ({ ready: true, busy: false,
  off: false, row3: "variants", pedalCc: 11, sync: { devices: SYNC_DEVICES.map((device) => ({ device, mode })), nomeOpen: false }, ...over });
const on = (name: string, channel = named(name).channel, mode: SyncMode | "custom" = "external") =>
  stripTiles(SLOTS, state(mode, { active: { target: named(name), channel } }), READY);

describe("stripTiles", () => {
  it("shows the channel large, then the sync mode, then the H12", () => {
    const [ch, sync, h12] = on("JV-2080", 8);
    expect(ch).toMatchObject({ top: "JV-2080", big: "ch 8", tone: "accent", brand: "jv" });
    expect(sync).toMatchObject({ top: "sync", big: "External", tone: "sync" });
    expect(h12).toMatchObject({ big: "Ready" });
  });

  it("shows the SP-404's mode large, with its channel below", () => {
    expect(on("SP-404 pads ch 2")[0]).toMatchObject({ top: "SP-404", big: "Pads 2", bottom: "ch 2" });
  });

  it("shows Off, and no sync for the OXI", () => {
    expect(stripTiles(SLOTS, state("external", { off: true }), READY)[0]).toMatchObject({ big: "Off" });
    expect(on("OXI")[1]).toMatchObject({ big: "" });
    expect(on("TB-3", 2, "custom")[1]).toMatchObject({ big: "Custom", tone: "warn" });
  });
});

describe("h12Tile", () => {
  it("says what the H12 is doing", () => {
    expect(h12Tile({ ready: false, busy: false }).big).toBe("Waiting");
    expect(h12Tile({ ready: true, busy: true }).big).toBe("Writing");
    expect(h12Tile({ problem: "x", ready: true, busy: false })).toMatchObject({ big: "Problem", tone: "warn" });
  });
});
