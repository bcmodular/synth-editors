import { describe, expect, it } from "vitest";
import deckJson from "../deck.json";
import list from "../targets.json";
import { parseDeck, type DeckDevice, type DeckState } from "./deckLayout";
import { DAW, pressLeft, pressRight, rightKeys } from "./deckPair";
import { SYNC_DEVICES, type SyncState } from "./sync";
import { parseTargets, type Target } from "./targets";

const TARGETS = (parseTargets(list) as { targets: Target[] }).targets;
const parsed = parseDeck(deckJson, TARGETS);
const SLOTS: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
const named = (name: string) => TARGETS.find((t) => t.name === name)!;

const sync = (): SyncState => ({ devices: SYNC_DEVICES.map((device) => ({ device, mode: "external" })), nomeOpen: false });
const state = (over: Partial<DeckState> = {}): DeckState =>
  ({ ready: true, busy: false, off: false, sync: sync(), pedalCc: 11, ...over });
const on = (name: string, channel = named(name).channel) => state({ active: { target: named(name), channel } });
const at = (label: string) => SLOTS.findIndex((d) => d.label === label);

describe("DAW chosen", () => {
  const daw = { ...state({ off: true }), chosen: DAW };

  it("moves the keys only from Keys → here, unless they're there already or the H12 is busy", () => {
    const fromTb3 = { ...on("TB-3"), chosen: DAW };
    expect(rightKeys(SLOTS, fromTb3)[1]).toMatchObject({ label: "Keys", sub: undefined, dot: false, lit: false, name: "Keys to DAW" });
    expect(pressRight(SLOTS, fromTb3, 1)).toEqual({ kind: "off" });
    expect(pressRight(SLOTS, { ...fromTb3, busy: true }, 1)).toEqual({ kind: "none" });
    expect(rightKeys(SLOTS, daw)[1]).toMatchObject({ dot: true, lit: true, name: "Keys play DAW" });
    expect(pressRight(SLOTS, daw, 1)).toEqual({ kind: "none" });
  });
});

describe("pressLeft", () => {
  it("chooses a device, writing nothing, even while busy or before the H12 is ready", () => {
    expect(pressLeft(SLOTS, on("TB-3"), at("JV-2080"))).toEqual({ kind: "choose", device: "JV-2080" });
    expect(pressLeft(SLOTS, on("JV-2080"), at("JV-2080"))).toEqual({ kind: "choose", device: "JV-2080" });
    expect(pressLeft(SLOTS, { ...on("TB-3"), busy: true }, at("S-1"))).toEqual({ kind: "choose", device: "S-1" });
    expect(pressLeft(SLOTS, state({ ready: false }), at("S-1"))).toEqual({ kind: "choose", device: "S-1" });
  });

  it("chooses DAW the same way; does nothing on the plugin keys", () => {
    expect(pressLeft(SLOTS, on("TB-3"), 14)).toEqual({ kind: "choose", device: DAW });
    expect(pressLeft(SLOTS, { ...on("TB-3"), busy: true }, 14)).toEqual({ kind: "choose", device: DAW });
    expect(pressLeft(SLOTS, on("TB-3"), 10)).toEqual({ kind: "none" });
  });
});

