// The Performance tab (docs/jv2080-performance-design.md): the performance being worked on as a desk (Desk.tsx): parts
// 6–9 and the drums on 10, the three EFX buses, chorus and reverb, and the outputs. Under the desk, the chosen bus's
// effect and the chorus and reverb, in the patch editor's own sections.

import { useState, type ReactNode } from "react";
import { BANKS } from "../core/banks";
import { getParam, type Patch } from "../core/patch";
import type { Known } from "../core/patchCategories";
import { param } from "../core/paramValue";
import { BUS_NAMES, PART_NUMBERS, setPart, type PartSound, type Performance } from "../core/performance";
import { presetName, type PresetRef } from "../core/presetNames";
import { Chorus, Efx, Reverb } from "../editor/CommonRow";
import { EditorContext } from "../editor/EditorContext";
import type { LibEntry } from "../editor/useLibrary";
import type { JvLink } from "../link/useJvLink";
import { busPatch, useBusEditor } from "./busEditing";
import { BusesHelpButton, Desk, DeskHelpButton } from "./Desk";
import { slotSound, type OpenSet } from "./partSounds";
import { PartPicker } from "./PartPicker";
import { PerformanceHeader } from "./PerformanceHeader";
import type { Performances } from "./usePerformances";

export interface PerformanceTabProps {
  link: JvLink;
  performances: Performances;
  known: Known;
  editorPatch: () => Patch | null; // the patch on the Patch tab, as it is now
  findLibraryPatch: (path: string) => Patch | undefined;
  libraryTree: LibEntry[];
  openSet: OpenSet; // the set open on the Patch tab, a source for parts and a tab of the patch chooser
  selected: number | null; // the part a library patch chosen in the sidebar goes to
  onSelect: (part: number) => void;
  onError: (msg: string) => void;
}

// The part's JV patch as the patch library names it.
const currentRef = (sound: PartSound): PresetRef => {
  if (sound.kind !== "jv") return { bank: -1, patch: 0 };
  return { bank: BANKS.findIndex((b) => b.groupId === sound.groupId), patch: sound.number };
};

function soundOf(known: Known, at: PresetRef): PartSound {
  const bank = BANKS[at.bank]!;
  return { kind: "jv", groupId: bank.groupId, number: at.patch, name: presetName(bank, at.patch, known.names) ?? "" };
}

// An undo step's name for a new sound on a part.
const partSound = (i: number) => `part ${PART_NUMBERS[i]}'s patch`;

// Under the desk: the chosen bus's effect, and the performance's chorus and reverb (kept with bus A).
function Effects({ perf, bus, update, help }: { perf: Performance; bus: number; update: Performances["update"]; help: ReactNode }) {
  const busApi = useBusEditor(perf, bus, update, `${BUS_NAMES[bus]}'s effect`);
  const sharedApi = useBusEditor(perf, 0, update, "chorus and reverb");
  return (
    <div className="pf-fx">
      <div className="pf-fx-bus" aria-label={`${BUS_NAMES[bus]} effect`}>
        <span className="pf-fx-name">{BUS_NAMES[bus]}{help}</span>
        <EditorContext.Provider value={busApi}>
          <Efx />
        </EditorContext.Provider>
      </div>
      <EditorContext.Provider value={sharedApi}>
        <Chorus />
        <Reverb />
      </EditorContext.Provider>
    </div>
  );
}

export function PerformanceTab(p: PerformanceTabProps) {
  const { perf, update } = p.performances;
  const [bus, setBus_] = useState(0);
  const [choosing, setChoosing] = useState<number | null>(null); // the part whose patch is being chosen
  const pick = (at: PresetRef) => {
    if (choosing !== null) update((cur) => setPart(cur, choosing, { sound: soundOf(p.known, at) }), partSound(choosing));
  };
  const pickSlot = (slot: number) => {
    const s = p.openSet.slots[slot];
    if (choosing !== null && s) update((cur) => setPart(cur, choosing, { sound: slotSound(p.openSet.path, slot, s.name, s.patch) }), partSound(choosing));
  };
  const desk = { ...p, bus, onBus: setBus_, onChoose: setChoosing };
  const reverbIsDelay = getParam(busPatch(perf, 0), param("reverbType")) >= 6;
  return (
    <div className={`perf ${reverbIsDelay ? "delay" : ""}`}>
      <PerformanceHeader performances={p.performances} help={<DeskHelpButton {...desk} />} />
      <Desk {...desk} />
      <Effects perf={perf} bus={bus} update={update} help={<BusesHelpButton {...desk} />} />
      {choosing !== null && (
        <PartPicker known={p.known} current={currentRef(perf.parts[choosing]!.sound)} slots={p.openSet.slots}
          onJv={pick} onSlot={pickSlot} onClose={() => setChoosing(null)} />
      )}
    </div>
  );
}
