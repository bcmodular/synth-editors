import { describe, expect, it } from "vitest";
import editors from "@synth-editors/editor-window/editors.json";
import makersApps from "../../electron/makersApps.json";
import deckJson from "../deck.json";
import list from "../targets.json";
import { parseDeck, type DeckDevice } from "./deckLayout";
import { parseTargets, type Target } from "./targets";

const TARGETS = (parseTargets(list) as { targets: Target[] }).targets;
const parsed = parseDeck(deckJson, TARGETS);
const SLOTS: DeckDevice[] = "slots" in parsed ? parsed.slots : [];

describe("parseDeck", () => {
  it("opens every editor of the one list and every maker's app, and names one that's on neither", () => {
    expect(SLOTS.flatMap((d) => [d.editor ?? [], d.makersApp ?? []].flat()).sort())
      .toEqual([...editors, ...Object.keys(makersApps)].filter((id) => id !== "reaper").sort()); // Reaper: the DAW key
    expect(parseDeck([{ label: "SP-404", target: "TB-3", makersApp: "tb3" }], TARGETS)).toMatchObject({ problems: [
      "SP-404: no maker's app called tb3", "deck.json has 1 keys, not 10"] });
    expect(parseDeck([{ label: "TB-3", target: "TB-3", editor: "tb303" }], TARGETS)).toMatchObject({ problems: [
      "TB-3: no editor called tb303", "deck.json has 1 keys, not 10"] });
  });
});

