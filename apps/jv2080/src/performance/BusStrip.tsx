// The desk's right-hand side: the three EFX buses, the chorus and reverb returns, and the outputs. A bus strip shows
// its effect, where it goes and its level and sends; choosing it puts its effect in the editor under the desk.

import type { ReactNode } from "react";
import { getParam, type Patch } from "../core/patch";
import { efxType } from "../core/efx";
import { param } from "../core/paramValue";
import { BUS_NAMES, PART_NUMBERS, type Performance } from "../core/performance";
import { SECTION_COLOURS } from "../editor/colours";
import { ChannelFader, Knob } from "../ui/Knob";
import { Segmented } from "../ui/controls";
import { BUS_COLOURS, OUTPUTS } from "./routes";

const EFX_OUTPUTS = ["MIX", "D1", "D2"].map((label, value) => ({ label, value }));
const FIRST_BUS_ROUTE = 1; // ROUTES: DRY, then the buses

export interface BusStripProps {
  bus: number; // 0–2
  patch: Patch; // the bus as a patch (its Patch Common block holds the effect)
  selected: boolean;
  feeds: number; // how many parts are routed to it
  onSelect: () => void;
  onSet: (id: string, value: number) => void;
  onCopyFrom: (partIndex: number) => void;
}

function BusKnob(p: { patch: Patch; id: string; label: string; colour?: string; onSet: BusStripProps["onSet"] }) {
  const def = param(p.id);
  const value = getParam(p.patch, def);
  return <Knob label={p.label} value={value} max={def.max} reset={def.max} text={def.display(value)} color={p.colour}
    onChange={(v) => p.onSet(p.id, v)} />;
}

export function BusStrip(p: BusStripProps) {
  const colour = BUS_COLOURS[p.bus]!;
  const name = BUS_NAMES[p.bus]!;
  const type = efxType(getParam(p.patch, param("efxType")))?.name ?? "EFX";
  const level = getParam(p.patch, param("efxMixSend"));
  return (
    <div className={`strip pf-bus ${p.selected ? "sel" : ""} ${p.feeds ? "" : "idle"}`} role="group" aria-label={name}
      style={{ ["--sc" as string]: colour }}>
      <div className="st-head">{name}</div>
      <button className="pf-sound" title="Show this bus's effect under the desk" onClick={p.onSelect}>
        <b>{type}</b>
        <i>{p.feeds ? `${p.feeds} part${p.feeds > 1 ? "s" : ""}` : "nothing routed here"}</i>
      </button>
      <select className="pick pf-copy" aria-label={`Copy an effect to ${name}`} value=""
        title="Take a part's patch's own effect" onChange={(e) => e.target.value !== "" && p.onCopyFrom(Number(e.target.value))}>
        <option value="">COPY FROM…</option>
        {PART_NUMBERS.slice(0, 4).map((n, i) => <option key={n} value={i}>PART {n}'s patch</option>)}
      </select>
      <Segmented options={EFX_OUTPUTS} value={getParam(p.patch, param("efxOutput"))}
        onChange={(v) => p.onSet("efxOutput", v)} />
      <div className="pf-knobs one">
        <BusKnob patch={p.patch} id="efxChorusSend" label="CHORUS" colour={SECTION_COLOURS.chorus} onSet={p.onSet} />
        <BusKnob patch={p.patch} id="efxReverbSend" label="REVERB" colour={SECTION_COLOURS.reverb} onSet={p.onSet} />
      </div>
      <ChannelFader label="LEVEL" value={level} max={127} reset={127} color={colour} dim={!p.feeds}
        onChange={(v) => p.onSet("efxMixSend", v)} />
      <span className="lv">{level}</span>
    </div>
  );
}

// Chorus and reverb levels, as the patch mixer's returns.
export function Returns({ patch, onSet, help }: Pick<BusStripProps, "patch" | "onSet"> & { help?: ReactNode }) {
  const fader = (id: string, title: string, colour: string) => {
    const value = getParam(patch, param(id));
    return (
      <div className="lvf" style={{ ["--sc" as string]: colour }}>
        <span className="st-head">{title}</span>
        <ChannelFader label={title} value={value} max={127} color={colour} onChange={(v) => onSet(id, v)} />
        <span className="lv">{value}</span>
      </div>
    );
  };
  return (
    <div className="strip ret pf-ret">
      {fader("chorusLevel", "CHORUS", SECTION_COLOURS.chorus)}
      {fader("reverbLevel", "REVERB", SECTION_COLOURS.reverb)}
      {help && <div className="pf-ret-help">{help}</div>}
    </div>
  );
}

// What reaches an output: the parts routed straight to it, and the buses whose Output is it (if anything feeds them).
function feeding(perf: Performance, output: number): string[] {
  const parts = perf.parts.flatMap((p, i) => (p.on && p.route === OUTPUTS[output]!.route ? [String(PART_NUMBERS[i])] : []));
  const buses = perf.buses.flatMap((common, b) => {
    const fed = perf.parts.some((p) => p.on && p.route === FIRST_BUS_ROUTE + b);
    return fed && common[param("efxOutput").offset] === output ? [BUS_NAMES[b]!.slice(-1)] : [];
  });
  return [...parts, ...buses];
}

// The JV's outputs: lit when something is routed to them. Chorus and reverb come out of MIX.
export function Outputs({ perf }: { perf: Performance }) {
  return (
    <div className="strip pf-outs" role="group" aria-label="Outputs">
      <div className="st-head">OUTPUTS</div>
      {OUTPUTS.map((o, i) => {
        const from = feeding(perf, i);
        const lit = from.length > 0 || i === 0;
        return (
          <div key={o.name} className={`pf-out ${lit ? "lit" : ""}`} style={{ ["--sc" as string]: o.colour }}>
            <b>{o.name}</b>
            <i>{[...from, ...(i === 0 ? ["CHO", "REV"] : [])].join(" ") || "nothing"}</i>
          </div>
        );
      })}
    </div>
  );
}
