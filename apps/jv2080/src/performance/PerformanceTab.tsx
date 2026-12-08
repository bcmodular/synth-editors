// The Performance tab (docs/jv2080-performance-design.md): the performances the editor keeps, and the one being
// worked on as a desk: parts 6–9 and the drums on 10, the three EFX buses, chorus and reverb, and the outputs. Under
// the desk, the chosen bus's effect and the chorus and reverb, in the patch editor's own sections.

import { useMemo, useState } from "react";
import { BANKS } from "../core/banks";
import { COMMON_SIZE, getParam, patchName, setParam, type Patch } from "../core/patch";
import type { Known } from "../core/patchCategories";
import { param } from "../core/paramValue";
import type { ParamDef } from "../core/params";
import {
  BUS_NAMES, busFromPatch, PART_NUMBERS, setBus, setPart, type PartSound, type Performance, type PerfPart,
} from "../core/performance";
import { presetName, type PresetRef } from "../core/presetNames";
import { Chorus, Efx, Reverb } from "../editor/CommonRow";
import { demoPatch } from "../editor/demoPatch";
import { EditorContext, type EditorApi } from "../editor/EditorContext";
import { ask } from "../link/ask";
import type { LibEntry } from "../editor/useLibrary";
import { fileSound, slotSound, updateFor, type OpenSet } from "./partSounds";
import { PartPicker } from "./PartPicker";
import type { JvLink } from "../link/useJvLink";
import { BusStrip, Outputs, Returns } from "./BusStrip";
import { PartStrip } from "./PartStrip";
import { PerformanceHeader } from "./PerformanceHeader";
import { PART_COLOURS } from "./routes";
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

const TONES = demoPatch().slice(1); // a bus is edited as a patch; only its Common block means anything
const busPatch = (perf: Performance, bus: number): Patch => [perf.buses[bus]!, ...TONES];
const FIRST_BUS_ROUTE = 1;

// The patch editor's controls, working on a bus: an edit to Patch Common changes the bus.
function useBusEditor(perf: Performance, bus: number, update: Performances["update"]): EditorApi {
  return useMemo(() => ({
    patch: busPatch(perf, bus),
    setValue: (def: ParamDef, value: number) => {
      if (def.block === "common") update((p) => setBus(p, bus, setParam(busPatch(p, bus), def, value)[0]!));
    },
    sendParam: () => {},
    resync: () => {},
  }), [perf, bus, update]);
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

// A part's patch's Common block: ours if the patch was sent whole, else read from the JV's part.
async function partCommon(link: JvLink, part: PerfPart, number: number): Promise<readonly number[] | undefined> {
  if (part.sound.kind === "patch") return part.sound.patch[0];
  return ask(link, { addr: [0x02, number - 1, 0x00, 0x00], size: COMMON_SIZE, label: `part ${number}'s patch` });
}

function Desk(p: PerformanceTabProps & { bus: number; onBus: (b: number) => void; onChoose: (part: number) => void }) {
  const { perf, update, solo, toggleSolo } = p.performances;
  const change = (i: number) => (c: Partial<PerfPart>) => update((cur) => setPart(cur, i, c));
  const fromEditor = (i: number) => {
    const patch = p.editorPatch();
    if (patch) change(i)({ sound: { kind: "patch", name: patchName(patch), patch } });
  };
  const dropped = (i: number, path: string) => {
    const patch = p.findLibraryPatch(path);
    if (patch) change(i)({ sound: fileSound(path, patch) });
  };
  const newer = (i: number) => updateFor(perf.parts[i]!.sound, p.libraryTree, p.openSet);
  const updated = (i: number) => {
    const sound = perf.parts[i]!.sound;
    const patch = newer(i);
    if (sound.kind === "patch" && patch) change(i)({ sound: { ...sound, patch } });
  };
  const copyFrom = async (bus: number, i: number) => {
    const common = await partCommon(p.link, perf.parts[i]!, PART_NUMBERS[i]!);
    if (common) update((cur) => busFromPatch(cur, bus, common));
    else p.onError(`Part ${PART_NUMBERS[i]}'s patch couldn't be read from the JV.`);
  };
  const setOnBus = (bus: number) => (id: string, value: number) =>
    update((cur) => setBus(cur, bus, setParam(busPatch(cur, bus), param(id), value)[0]!));
  return (
    <div className="desk pf-desk">
      {perf.parts.map((part, i) => (
        <PartStrip key={PART_NUMBERS[i]} number={PART_NUMBERS[i]!} part={part} colour={PART_COLOURS[i]!} soloed={solo.has(i)}
          onChange={change(i)} onSolo={() => toggleSolo(i)} onChoose={() => p.onChoose(i)}
          onFromEditor={() => fromEditor(i)} onDropPatch={(path) => dropped(i, path)}
          selected={p.selected === i} onSelect={() => p.onSelect(i)} canUpdate={Boolean(newer(i))}
          onUpdate={() => updated(i)} />
      ))}
      <div className="pf-gap" />
      {BUS_NAMES.map((name, b) => (
        <BusStrip key={name} bus={b} patch={busPatch(perf, b)} selected={b === p.bus}
          feeds={perf.parts.filter((x) => x.route === FIRST_BUS_ROUTE + b).length}
          onSelect={() => p.onBus(b)} onSet={setOnBus(b)} onCopyFrom={(i) => void copyFrom(b, i)} />
      ))}
      <Returns patch={busPatch(perf, 0)} onSet={setOnBus(0)} />
      <Outputs perf={perf} />
    </div>
  );
}

// Under the desk: the chosen bus's effect, and the performance's chorus and reverb (kept with bus A).
function Effects({ perf, bus, update }: { perf: Performance; bus: number; update: Performances["update"] }) {
  const busApi = useBusEditor(perf, bus, update);
  const sharedApi = useBusEditor(perf, 0, update);
  return (
    <div className="pf-fx">
      <div className="pf-fx-bus" aria-label={`${BUS_NAMES[bus]} effect`}>
        <span className="pf-fx-name">{BUS_NAMES[bus]}</span>
        <EditorContext.Provider value={busApi}>
          <Efx inHelp />
        </EditorContext.Provider>
      </div>
      <EditorContext.Provider value={sharedApi}>
        <Chorus inHelp />
        <Reverb inHelp />
      </EditorContext.Provider>
    </div>
  );
}

export function PerformanceTab(p: PerformanceTabProps) {
  const { perf, update } = p.performances;
  const [bus, setBus_] = useState(0);
  const [choosing, setChoosing] = useState<number | null>(null); // the part whose patch is being chosen
  const pick = (at: PresetRef) => {
    if (choosing !== null) update((cur) => setPart(cur, choosing, { sound: soundOf(p.known, at) }));
  };
  const pickSlot = (slot: number) => {
    const s = p.openSet.slots[slot];
    if (choosing !== null && s) update((cur) => setPart(cur, choosing, { sound: slotSound(p.openSet.path, slot, s.name, s.patch) }));
  };
  const reverbIsDelay = getParam(busPatch(perf, 0), param("reverbType")) >= 6;
  return (
    <div className={`perf ${reverbIsDelay ? "delay" : ""}`}>
      <PerformanceHeader performances={p.performances} />
      <Desk {...p} bus={bus} onBus={setBus_} onChoose={setChoosing} />
      <Effects perf={perf} bus={bus} update={update} />
      {choosing !== null && (
        <PartPicker known={p.known} current={currentRef(perf.parts[choosing]!.sound)} slots={p.openSet.slots}
          onJv={pick} onSlot={pickSlot} onClose={() => setChoosing(null)} />
      )}
    </div>
  );
}
