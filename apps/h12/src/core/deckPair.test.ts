import { describe, expect, it } from "vitest";
import deckJson from "../deck.json";
import list from "../targets.json";
import { parseDeck, type DeckDevice, type DeckState } from "./deckLayout";
import { chosenDevice, DAW, leftKeys, pairTiles, pressLeft, pressRight, rightKeys } from "./deckPair";
import { h12Tile } from "./deckStrip";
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
const labels = (keys: { label: string }[]) => keys.map((k) => k.label);

const lit = (keys: { lit: boolean }[]) => keys.flatMap((k, i) => (k.lit ? [i] : []));
const KEYS_HERE = 1;

describe("leftKeys", () => {
  it("has the ten devices, four keys kept for plugins, and DAW bottom right", () => {
    const keys = leftKeys(SLOTS, on("TB-3"));
    expect(labels(keys)).toEqual([...SLOTS.map((d) => d.label), "", "", "", "", "DAW"]);
    expect(lit(keys)).toEqual([at("TB-3")]);
  });

  it("lights the chosen device and marks the one the keys play", () => {
    const keys = leftKeys(SLOTS, { ...on("TB-3"), chosen: "JV-2080" });
    expect(lit(keys)).toEqual([at("JV-2080")]);
    expect(keys[at("TB-3")]).toMatchObject({ dot: true, lit: false });
    expect(keys[at("JV-2080")]?.sub).toBeUndefined();
  });

  it("lets a device be chosen while the H12 writes or before it's read (choosing writes nothing)", () => {
    expect(leftKeys(SLOTS, state({ ready: false }))[at("S-1")]?.enabled).toBe(true);
  });
});

describe("chosenDevice", () => {
  it("is the one chosen, else the one the keys play", () => {
    expect(chosenDevice(SLOTS, { ...on("TB-3"), chosen: "S-1" })?.label).toBe("S-1");
    expect(chosenDevice(SLOTS, on("TB-3"))?.label).toBe("TB-3");
    expect(chosenDevice(SLOTS, state({ off: true }))).toBeUndefined();
  });
});

describe("rightKeys", () => {
  it("shows the JV-2080's ▼, Keys → here on its channel, ▲, Pedal and Launch App in row 1, its sync modes in row 2", () => {
    const keys = rightKeys(SLOTS, on("JV-2080", 8));
    expect(labels(keys)).toEqual(["▼", "ch 8", "▲", "Pedal", "Launch App", "External", "Free", "", "", "", "", "", "", "",
      ""]);
    expect(keys[4]).toMatchObject({ kind: "editor", sub: undefined, name: "Open the JV-2080 editor", enabled: true });
    expect(keys[1]).toMatchObject({ kind: "keys", dot: true, lit: true, name: "Keys play JV-2080, ch 8" });
  });

  it("shows the chosen device, with Keys → here unlit on the channel it was last on, between ▼ and ▲", () => {
    const keys = rightKeys(SLOTS, { ...on("TB-3"), chosen: "JV-2080", last: { "JV-2080": "ch 8" } });
    expect(labels(keys.slice(0, 3))).toEqual(["▼", "ch 8", "▲"]);
    expect(keys[1]).toMatchObject({ kind: "keys", sub: "→ here", dot: false, lit: false, name: "Keys to JV-2080, ch 8" });
  });

  it("puts Keys → here in the same place for a device without variants, between two blank keys", () => {
    const keys = rightKeys(SLOTS, { ...on("JV-2080"), chosen: "TR-8S" });
    expect(keys[KEYS_HERE]).toMatchObject({ kind: "keys", label: "Keys", lit: false, name: "Keys to TR-8S" });
    expect(rightKeys(SLOTS, on("TR-8S"))[KEYS_HERE]).toMatchObject({ lit: true, name: "Keys play TR-8S" });
  });

  it("leaves ▼ ▲ and Launch App out for a device with neither, and shows all three sync modes", () => {
    expect(labels(rightKeys(SLOTS, on("Volca Bass")).slice(0, 8))).toEqual(["", "Keys", "", "Pedal", "", "Own seq",
      "External", "Free"]);
  });

  it("has Launch App for a device with only its maker's app, and a key for that app beside our editor", () => {
    expect(rightKeys(SLOTS, on("TR-8S"))[4]).toMatchObject({ kind: "editor", label: "Launch App", enabled: true });
    expect(rightKeys(SLOTS, on("TR-8S"))[9]).toMatchObject({ kind: "blank" });
    const both = rightKeys(SLOTS, on("SP-404 chromatic")).slice(4, 10);
    expect(labels(both)).toEqual(["Launch App", "Own seq", "External", "Free", "", "Launch App"]);
    expect([both[0]!.sub, both[5]!.sub]).toEqual(["ours", "maker's"]);
  });

  it("steps through the SP-404's modes", () => {
    expect(rightKeys(SLOTS, on("SP-404 pads ch 1")).slice(0, 3).map((k, i) => (i === 1 ? k.label : k.sub)))
      .toEqual(["Chromatic", "Pads 1", "Pads 2"]);
  });

  it("is blank before the H12 is read, with nothing chosen", () => {
    expect(rightKeys(SLOTS, state({ ready: false })).every((k) => k.kind === "blank")).toBe(true);
  });

  it("keeps Launch App pressable while the H12 writes", () => {
    expect(rightKeys(SLOTS, { ...on("TB-3"), busy: true })[4]).toMatchObject({ kind: "editor", enabled: true });
  });
});

describe("DAW chosen", () => {
  const daw = { ...state({ off: true }), chosen: DAW };

  it("has Keys → here and Launch App on the right, which opens Reaper", () => {
    expect(labels(rightKeys(SLOTS, daw)).slice(0, 5)).toEqual(["", "Keys", "", "", "Launch App"]);
    expect(pressRight(SLOTS, daw, 4)).toEqual({ kind: "editor", editor: "reaper" });
    expect(labels(rightKeys(SLOTS, state({ off: true }))).filter(Boolean)).toEqual(["Keys", "Launch App"]); // nothing chosen yet
  });

  it("moves the keys only from Keys → here, unless they're there already or the H12 is busy", () => {
    const fromTb3 = { ...on("TB-3"), chosen: DAW };
    expect(rightKeys(SLOTS, fromTb3)[1]).toMatchObject({ label: "Keys", sub: "→ here", dot: false, lit: false, name: "Keys to DAW" });
    expect(pressRight(SLOTS, fromTb3, 1)).toEqual({ kind: "off" });
    expect(pressRight(SLOTS, { ...fromTb3, busy: true }, 1)).toEqual({ kind: "none" });
    expect(rightKeys(SLOTS, daw)[1]).toMatchObject({ dot: true, lit: true, name: "Keys play DAW" });
    expect(pressRight(SLOTS, daw, 1)).toEqual({ kind: "none" });
  });

  it("lights DAW only while it's chosen, with a dot while the keys go there", () => {
    expect(leftKeys(SLOTS, daw)[14]).toMatchObject({ lit: true, dot: true });
    const elsewhere = leftKeys(SLOTS, { ...daw, chosen: "TB-3" });
    expect(elsewhere[14]).toMatchObject({ lit: false, dot: true });
    expect(elsewhere.filter((k) => k.lit).map((k) => k.label)).toEqual(["TB-3"]);
    expect(leftKeys(SLOTS, on("TB-3"))[14]).toMatchObject({ lit: false, dot: false });
  });

  it("stays on Reaper if the keys go to a synth from elsewhere, until one is chosen", () => {
    expect(chosenDevice(SLOTS, { ...on("TB-3"), chosen: DAW })).toBeUndefined();
    expect(pressRight(SLOTS, { ...daw, chosen: "TB-3" }, 4)).toEqual({ kind: "editor", editor: "tb3" });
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

describe("pressRight", () => {
  it("steps channels with ▼ ▲, opens the pad from Pedal and the editor from Launch App", () => {
    expect(pressRight(SLOTS, on("JV-2080", 8), 0)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 7 });
    expect(pressRight(SLOTS, on("JV-2080", 8), 2)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 9 });
    expect(pressRight(SLOTS, on("JV-2080", 8), 1)).toEqual({ kind: "none" }); // Keys → here: already there
    expect(pressRight(SLOTS, on("JV-2080", 8), 3)).toEqual({ kind: "pad" });
    expect(pressRight(SLOTS, { ...on("JV-2080", 8), busy: true }, 4)).toEqual({ kind: "editor", editor: "jv2080" });
    expect(pressRight(SLOTS, on("S-1"), 4)).toEqual({ kind: "editor", editor: "s1" });
  });

  it("opens the makers' apps", () => {
    for (const [name, editor] of [["TD-3-MO", "synthtribe"], ["TR-8S", "tr-editor"], ["OXI", "oxi"], ["SP-404 chromatic", "sp404"]]) {
      expect(pressRight(SLOTS, on(name!), 4)).toEqual({ kind: "editor", editor });
    }
    expect(pressRight(SLOTS, on("SP-404 chromatic"), 9)).toEqual({ kind: "editor", editor: "sp404-roland" });
    expect(pressRight(SLOTS, on("TR-8S"), 9)).toEqual({ kind: "none" });
  });

  it("on a chosen device the keys don't play: ▼ ▲ pick the channel, and Keys → here switches to it", () => {
    const s = { ...on("TB-3"), chosen: "JV-2080", last: { "JV-2080": "ch 8" } };
    expect(pressRight(SLOTS, s, 2)).toEqual({ kind: "pick", device: "JV-2080", variant: "ch 9" });
    expect(pressRight(SLOTS, s, 1)).toEqual({ kind: "switch", target: named("JV-2080"), channel: 8 });
    expect(pressRight(SLOTS, { ...on("JV-2080"), chosen: "TR-8S" }, KEYS_HERE)).toEqual({ kind: "switch",
      target: named("TR-8S"), channel: 10 });
  });

  it("sets the device's sync mode from row 2", () => {
    expect(pressRight(SLOTS, on("TR-8S"), 5)).toEqual({ kind: "sync", device: SYNC_DEVICES[2], mode: "own" });
    expect(pressRight(SLOTS, on("JV-2080"), 5)).toEqual({ kind: "sync", device: SYNC_DEVICES[1], mode: "external" });
    expect(pressRight(SLOTS, on("JV-2080"), 7)).toEqual({ kind: "none" }); // the JV-2080 has no Own seq
  });

  it("does nothing with no synth, on ▼ ▲ of a device without variants, or on Launch App without an editor", () => {
    expect(pressRight(SLOTS, state({ off: true }), 5)).toEqual({ kind: "none" });
    expect(pressRight(SLOTS, on("TR-8S"), 0)).toEqual({ kind: "none" });
    expect(pressRight(SLOTS, on("Volca Bass"), 4)).toEqual({ kind: "none" });
  });
});

describe("playback on the Wing", () => {
  const TB3 = { channel: 11, name: "TB-3", from: "USB 39", playing: false };
  const JV = { channel: 3, name: "JV-2080", from: "USB 27", playing: true };

  it("has no keys while the Wing isn't found, or for a synth with no recording", () => {
    expect(labels(rightKeys(SLOTS, on("TB-3"))).slice(10)).toEqual(["", "", "", "", ""]);
    expect(labels(rightKeys(SLOTS, { ...on("TB-3"), playback: [] })).slice(10)).toEqual(["", "", "", "", ""]);
    expect(labels(rightKeys(SLOTS, { ...on("S-1"), playback: [TB3] })).slice(10)).toEqual(["", "", "", "", "All"]);
  });

  it("shows the chosen synth's recording bottom left and All bottom right, whatever the H12 is doing", () => {
    const keys = rightKeys(SLOTS, { ...on("S-1"), ready: false, chosen: "TB-3", playback: [JV, TB3] });
    expect(keys[10]).toMatchObject({ label: "Playback", sub: "live", lit: false, enabled: true, name: "TB-3 plays its recording" });
    expect(keys[14]).toMatchObject({ label: "All", sub: "→ live", lit: true, enabled: true, name: "All channels back to live" });
    expect(rightKeys(SLOTS, { ...on("JV-2080"), playback: [JV] })[10]).toMatchObject({ sub: "recording", lit: true });
    expect(rightKeys(SLOTS, { ...on("TB-3"), playback: [TB3] })[14]).toMatchObject({ sub: "→ playback", lit: false });
  });

  it("keeps All with no synth chosen", () => {
    const s = state({ off: true, playback: [TB3] });
    expect(labels(rightKeys(SLOTS, s)).filter(Boolean)).toEqual(["Keys", "Launch App", "All"]);
    expect(pressRight(SLOTS, s, 14)).toEqual({ kind: "playback", channel: null, on: true });
  });

  it("a press switches the synth's channel, or all of them", () => {
    const s = { ...on("TB-3"), busy: true, playback: [JV, TB3] };
    expect(pressRight(SLOTS, s, 10)).toEqual({ kind: "playback", channel: 11, on: true });
    expect(pressRight(SLOTS, { ...s, chosen: "JV-2080" }, 10)).toEqual({ kind: "playback", channel: 3, on: false });
    expect(pressRight(SLOTS, s, 14)).toEqual({ kind: "playback", channel: null, on: false }); // one is playing: all live
    expect(pressRight(SLOTS, { ...s, playback: [TB3] }, 14)).toEqual({ kind: "playback", channel: null, on: true });
    expect(pressRight(SLOTS, on("TB-3"), 10)).toEqual({ kind: "none" });
    expect(pressRight(SLOTS, { ...on("S-1"), playback: [TB3] }, 10)).toEqual({ kind: "none" });
  });

  it("says on the right strip what the chosen synth's channel hears", () => {
    const tiles = (s: DeckState) => pairTiles(SLOTS, s, h12Tile({ ready: true, busy: false })).right.map((t) => t.big);
    expect(tiles({ ...on("TB-3"), playback: [JV, TB3] })).toEqual(["Live", "", ""]);
    expect(tiles({ ...on("TB-3"), chosen: "JV-2080", playback: [JV, TB3] })).toEqual(["Playback", "", ""]);
  });

  it("says on the right strip when the last switch didn't take in Reaper, and nothing when it did", () => {
    const second = (reaper: DeckState["reaper"]) =>
      pairTiles(SLOTS, { ...on("TB-3"), playback: [TB3], reaper }, h12Tile({ ready: true, busy: false })).right[1];
    expect(second(undefined)!.big).toBe("");
    expect(second("ok")!.big).toBe("");
    expect(second("no-answer")).toMatchObject({ top: "Reaper", big: "No answer", tone: "warn" });
    expect(second("not-run")!.big).toBe("No script");
    expect(second("no-tracks")!.big).toBe("No tracks");
    expect(second("problem")!.big).toBe("Problem");
  });
});

describe("pairTiles", () => {
  it("puts channel, sync and the H12 on the left, with the synths, and keeps the right's free", () => {
    const tiles = pairTiles(SLOTS, { ...on("JV-2080", 8), chosen: "TB-3" }, h12Tile({ ready: true, busy: false }));
    expect(tiles.left.map((t) => t.big)).toEqual(["ch 8", "External", "Ready"]);
    expect(tiles.right.map((t) => t.big)).toEqual(["", "", ""]);
  });
});
