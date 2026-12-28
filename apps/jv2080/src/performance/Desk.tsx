// The desk: parts 6–9 and the drums on 10, then the three EFX buses, the chorus and reverb returns and the outputs.
// With `inHelp` it is the working copy beside a help panel, without the (i)s.

import type { ReactNode } from "react";
import { COMMON_SIZE, patchName, setParam } from "../core/patch";
import { param } from "../core/paramValue";
import {
  BUS_NAMES, busFromPatch, PART_NUMBERS, setBus, setPart, type Performance, type PerfPart,
} from "../core/performance";
import { HelpButton } from "../editor/help/HelpPanel";
import { ask } from "../link/ask";
import type { JvLink } from "../link/useJvLink";
import { BusStrip, Outputs, Returns } from "./BusStrip";
import { busPatch } from "./busEditing";
import { busesHelp, deskHelp, returnsHelp } from "./help/content";
import { fileSound, updateFor } from "./partSounds";
import { PartStrip } from "./PartStrip";
import { routeColour } from "./routes";
import type { PerformanceTabProps } from "./PerformanceTab";

const FIRST_BUS_ROUTE = 1;

export type DeskProps = PerformanceTabProps & {
  bus: number; // the bus whose effect is under the desk
  onBus: (b: number) => void;
  onChoose: (part: number) => void;
  inHelp?: boolean;
};

// A part's patch's Common block: ours if the patch was sent whole, else read from the JV's part.
async function partCommon(link: JvLink, part: PerfPart, number: number): Promise<readonly number[] | undefined> {
  if (part.sound.kind === "patch") return part.sound.patch[0];
  return ask(link, { addr: [0x02, number - 1, 0x00, 0x00], size: COMMON_SIZE, label: `part ${number}'s patch` });
}

function usePartActions(p: PerformanceTabProps) {
  const { perf, update } = p.performances;
  const change = (i: number) => (c: Partial<PerfPart>) => update((cur) => setPart(cur, i, c), `part ${PART_NUMBERS[i]}`);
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
  return { change, fromEditor, dropped, newer, updated };
}

function Parts(p: DeskProps) {
  const { perf, solo, toggleSolo } = p.performances;
  const act = usePartActions(p);
  return (
    <>
      {perf.parts.map((part, i) => (
        <PartStrip key={PART_NUMBERS[i]} number={PART_NUMBERS[i]!} part={part} colour={routeColour(part.route)} soloed={solo.has(i)}
          onChange={act.change(i)} onSolo={() => toggleSolo(i)} onChoose={() => p.onChoose(i)}
          onFromEditor={() => act.fromEditor(i)} onDropPatch={(path) => act.dropped(i, path)}
          selected={p.selected === i} onSelect={() => p.onSelect(i)} canUpdate={Boolean(act.newer(i))}
          onUpdate={() => act.updated(i)} />
      ))}
    </>
  );
}

function useBusActions(p: PerformanceTabProps) {
  const { perf, update } = p.performances;
  const copyFrom = async (bus: number, i: number) => {
    const common = await partCommon(p.link, perf.parts[i]!, PART_NUMBERS[i]!);
    if (common) update((cur) => busFromPatch(cur, bus, common), `copy to ${BUS_NAMES[bus]}`);
    else p.onError(`Part ${PART_NUMBERS[i]}'s patch couldn't be read from the JV.`);
  };
  const setOnBus = (bus: number) => (id: string, value: number) =>
    update((cur) => setBus(cur, bus, setParam(busPatch(cur, bus), param(id), value)[0]!), BUS_NAMES[bus]);
  return { copyFrom, setOnBus };
}

// The chorus and reverb returns' (i): the returns beside the explanation.
function ReturnsHelp({ perf, desk }: { perf: Performance; desk: ReactNode }) {
  return (
    <HelpButton label="the chorus and reverb returns" useContent={() => returnsHelp(perf)} stacked
      side={<div className="desk pf-desk">{desk}</div>} />
  );
}

function Buses(p: DeskProps) {
  const { perf } = p.performances;
  const { copyFrom, setOnBus } = useBusActions(p);
  const returns = (help?: ReactNode) => <Returns patch={busPatch(perf, 0)} onSet={setOnBus(0)} help={help} />;
  return (
    <>
      {BUS_NAMES.map((name, b) => (
        <BusStrip key={name} bus={b} patch={busPatch(perf, b)} selected={b === p.bus}
          feeds={perf.parts.filter((x) => x.route === FIRST_BUS_ROUTE + b).length}
          onSelect={() => p.onBus(b)} onSet={setOnBus(b)} onCopyFrom={(i) => void copyFrom(b, i)} />
      ))}
      {returns(p.inHelp ? undefined : <ReturnsHelp perf={perf} desk={returns()} />)}
      <Outputs perf={perf} />
    </>
  );
}

// The bus strips with the returns and outputs, as the working copy beside the buses' help.
export function BusesHelpButton(p: DeskProps) {
  return (
    <HelpButton label="the EFX buses" useContent={() => busesHelp(p.performances.perf)} stacked
      side={<div className="desk pf-desk"><Buses {...p} inHelp /></div>} />
  );
}

export function Desk(p: DeskProps) {
  return (
    <div className="desk pf-desk">
      <Parts {...p} />
      <div className="pf-gap" />
      <Buses {...p} />
    </div>
  );
}

// The desk's (i), for the header: the whole desk beside the explanation.
export function DeskHelpButton(p: DeskProps) {
  return (
    <HelpButton label="the performance desk" useContent={() => deskHelp(p.performances.perf)} stacked
      side={<Desk {...p} inHelp />} />
  );
}
