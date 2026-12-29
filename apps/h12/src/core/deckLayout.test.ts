import { describe, expect, it } from "vitest";
import editors from "@synth-editors/editor-window/editors.json";
import makersApps from "../../electron/makersApps.json";
import deckJson from "../deck.json";
import list from "../targets.json";
import {
  offKey, parseDeck, pedalKey, pressStep, pressSync, startOf, stepKeys, syncKeys, topKey, type DeckDevice, type DeckState,
} from "./deckLayout";
import { SYNC_DEVICES, type SyncMode, type SyncState } from "./sync";
import { parseTargets, type Target } from "./targets";

const TARGETS = (parseTargets(list) as { targets: Target[] }).targets;
const parsed = parseDeck(deckJson, TARGETS);
const SLOTS: DeckDevice[] = "slots" in parsed ? parsed.slots : [];
const named = (name: string) => TARGETS.find((t) => t.name === name)!;

const sync = (mode: SyncMode | "custom" = "external"): SyncState =>
  ({ devices: SYNC_DEVICES.map((device) => ({ device, mode })), nomeOpen: false });

const state = (over: Partial<DeckState> = {}): DeckState =>
  ({ ready: true, busy: false, off: false, sync: sync(), pedalCc: 11, ...over });

const on = (name: string, channel = named(name).channel) => state({ active: { target: named(name), channel } });
const device = (label: string) => SLOTS.find((d) => d.label === label)!;

describe("parseDeck", () => {
  it("reads src/deck.json: ten devices, the OXI among them", () => {
    expect(parsed).toHaveProperty("slots");
    expect(SLOTS.map((d) => d.label)).toEqual(["Volca Kick", "Volca Bass", "TD-3-MO", "JV-2080", "TB-3", "S-1",
      "TR-8S", "SP-404", "iPad", "OXI"]); // as on the X32
  });

  it("names a missing target and a wrong count", () => {
    expect(parseDeck([{ label: "Nope", target: "Nope" }], TARGETS)).toEqual({ problems: [
      "Nope: no target named Nope", "deck.json has 1 keys, not 10"] });
  });

  it("opens every editor of the one list and every maker's app, and names one that's on neither", () => {
    expect(SLOTS.flatMap((d) => [d.editor ?? [], d.makersApp ?? []].flat()).sort())
      .toEqual([...editors, ...Object.keys(makersApps)].filter((id) => id !== "reaper").sort()); // Reaper: the DAW key
    expect(parseDeck([{ label: "SP-404", target: "TB-3", makersApp: "tb3" }], TARGETS)).toMatchObject({ problems: [
      "SP-404: no maker's app called tb3", "deck.json has 1 keys, not 10"] });
    expect(parseDeck([{ label: "TB-3", target: "TB-3", editor: "tb303" }], TARGETS)).toMatchObject({ problems: [
      "TB-3: no editor called tb303", "deck.json has 1 keys, not 10"] });
  });
});

describe("topKey", () => {
  it("is lit for the device the keys play, with its maker's brand and where it plays", () => {
    expect(topKey(device("JV-2080"), on("JV-2080", 8))).toMatchObject({ kind: "device", label: "JV-2080", brand: "jv",
      lit: true, enabled: true });
    expect(topKey(device("JV-2080"), on("JV-2080", 8)).name).toMatch(/^JV-2080 .*ch 8$/);
    expect(topKey(device("JV-2080"), on("JV-2080", 8)).sub).toBeUndefined(); // the channel is on the strip
    expect(topKey(device("TB-3"), on("JV-2080")).lit).toBe(false);
  });

  it("says where a device the keys don't play would go: the variant it was last on, else its first", () => {
    expect(topKey(device("JV-2080"), on("TB-3")).name).toMatch(/ch 6$/);
    expect(topKey(device("JV-2080"), { ...on("TB-3"), last: { "JV-2080": "ch 9" } }).name).toMatch(/ch 9$/);
  });
});

describe("startOf", () => {
  it("is the variant a device was last on, else its first", () => {
    const last = { "JV-2080": "ch 9", "SP-404": "Vocoder" };
    expect(startOf(device("JV-2080"), on("TB-3"))).toMatchObject({ channel: 6 });
    expect(startOf(device("JV-2080"), { ...on("TB-3"), last })).toMatchObject({ channel: 9 });
    expect(startOf(device("SP-404"), on("TB-3")).target).toBe(named("SP-404 chromatic"));
    expect(startOf(device("SP-404"), { ...on("TB-3"), last }).target).toBe(named("SP-404 vocoder"));
    expect(startOf(device("JV-2080"), { ...on("TB-3"), last: { "JV-2080": "gone" } })).toMatchObject({ channel: 6 });
  });
});

describe("stepKeys", () => {
  it("steps through the JV-2080's channels with ▼ and ▲, each saying where it goes, the channel between them", () => {
    const keys = stepKeys(device("JV-2080"), on("JV-2080", 8));
    expect(keys.map((k) => [k.label, k.sub ?? ""])).toEqual([["▼", "ch 7"], ["ch 8", ""], ["▲", "ch 9"]]);
    expect(keys[1]).toMatchObject({ kind: "now", enabled: false });
    expect(keys.map((k) => k.brand)).toEqual(["jv", "jv", "jv"]);
  });

  it("disables ▼ on the first channel and ▲ on the last", () => {
    const at = (ch: number) => stepKeys(device("JV-2080"), on("JV-2080", ch));
    expect([at(6)[0]!.enabled, at(6)[2]!.enabled]).toEqual([false, true]);
    expect(at(6)[0]!.dead).toBe(true); // greyed on the deck too, not only while busy
    expect([at(10)[0]!.enabled, at(10)[2]!.enabled]).toEqual([true, false]);
  });

  it("steps through the SP-404's modes", () => {
    expect(stepKeys(device("SP-404"), on("SP-404 pads ch 2")).map((k) => k.sub ?? k.label)).toEqual(["Pads 1",
      "Pads 2", "Vocoder"]);
  });

  it("steps from the variant a device is set to when the keys don't play it", () => {
    const keys = stepKeys(device("JV-2080"), { ...on("TB-3"), last: { "JV-2080": "ch 8" } });
    expect(keys.map((k) => k.sub ?? k.label)).toEqual(["ch 7", "ch 8", "ch 9"]);
  });
});

describe("pressStep", () => {
  it("switches to the next variant down or up, and does nothing past either end or between them", () => {
    const jv = device("JV-2080");
    expect(pressStep(0, jv, on("JV-2080", 8))).toEqual({ kind: "switch", target: named("JV-2080"), channel: 7 });
    expect(pressStep(2, jv, on("JV-2080", 8))).toEqual({ kind: "switch", target: named("JV-2080"), channel: 9 });
    expect(pressStep(1, jv, on("JV-2080", 8))).toEqual({ kind: "none" });
    expect(pressStep(0, jv, on("JV-2080", 6))).toEqual({ kind: "none" });
    expect(pressStep(2, device("SP-404"), on("SP-404 chromatic"))).toEqual({ kind: "switch",
      target: named("SP-404 pads ch 1"), channel: named("SP-404 pads ch 1").channel });
  });
});

describe("syncKeys", () => {
  const labels = (d: string, s: DeckState) => syncKeys(device(d), s).map((k) => k.label);
  const lit = (d: string, s: DeckState) => syncKeys(device(d), s).filter((k) => k.lit).map((k) => k.label);

  it("has the modes the device's output takes, the one it's on lit, without its maker's brand", () => {
    expect(labels("TB-3", on("TB-3"))).toEqual(["Own seq", "External", "Free"]);
    expect(labels("JV-2080", on("JV-2080"))).toEqual(["External", "Free"]); // no sequencer
    expect(lit("TB-3", on("TB-3"))).toEqual(["External"]);
    expect(lit("SP-404", { ...on("SP-404 pads ch 2"), sync: sync("free") })).toEqual(["Free"]);
    expect(syncKeys(device("JV-2080"), on("JV-2080"))[0]!.brand).toBeUndefined();
  });

  it("lights none when a device's sync bits are custom (the strip says so), and has none for the OXI", () => {
    expect(lit("S-1", { ...on("S-1"), sync: sync("custom") })).toEqual([]);
    expect(labels("OXI", on("OXI"))).toEqual([]);
  });

  it("is disabled until the H12 is ready, and while it writes", () => {
    expect(syncKeys(device("TB-3"), state({ ready: false })).some((k) => k.enabled)).toBe(false);
    expect(syncKeys(device("TB-3"), { ...on("TB-3"), busy: true }).some((k) => k.enabled)).toBe(false);
  });
});

describe("pressSync", () => {
  it("picks a mode of the device's output: the Thru5 group's from any device behind it, the iPad's on its own", () => {
    expect(pressSync(0, device("TR-8S").sync)).toEqual({ kind: "sync", device: SYNC_DEVICES[2], mode: "own" });
    expect(pressSync(0, device("JV-2080").sync)).toEqual({ kind: "sync", device: SYNC_DEVICES[1], mode: "external" });
    expect(pressSync(2, device("Volca Kick").sync)).toEqual({ kind: "sync", device: SYNC_DEVICES[3], mode: "free" });
    expect(pressSync(0, device("iPad").sync)).toEqual({ kind: "sync", device: SYNC_DEVICES[6], mode: "own" });
    expect(SYNC_DEVICES[6]!.output).toBe(25); // MIDI Out 2
  });

  it("does nothing past the modes a device has, or for a device with no sync row", () => {
    expect(pressSync(2, device("JV-2080").sync)).toEqual({ kind: "none" });
    expect(pressSync(0, device("OXI").sync)).toEqual({ kind: "none" });
  });
});

describe("Pedal and DAW", () => {
  it("shows the pedal's CC, and lights DAW when the keys reach no synth", () => {
    expect(pedalKey(on("TB-3"))).toMatchObject({ label: "Pedal", sub: "CC 11", enabled: true });
    expect(offKey(state({ off: true })).lit).toBe(true);
    expect(offKey(on("TB-3"))).toMatchObject({ label: "DAW", lit: false, enabled: true });
    expect(offKey({ ...on("TB-3"), busy: true }).enabled).toBe(false);
  });
});
