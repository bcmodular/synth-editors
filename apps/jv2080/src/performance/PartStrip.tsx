// One part of the performance as a channel strip: what it plays, where it goes (dry, an EFX bus, a direct output, or
// as the patch says), its sends, pan, tuning and key range, MUTE and SOLO, and its level.

import type { DragEvent } from "react";
import { DRUM_PART, RHYTHM_SETS, ROUTE_PATCH, soundLabel, type PartSound, type PerfPart } from "../core/performance";
import { PATCH_DRAG_TYPE } from "../editor/dragTypes";
import { PAN_COLOUR, SECTION_COLOURS } from "../editor/colours";
import { ChannelFader, Knob } from "../ui/Knob";
import { ROUTE_SHORT, routeColour } from "./routes";

const NOTES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const noteName = (n: number) => `${NOTES[n % 12]}${Math.floor(n / 12) - 1}`;
const signed = (n: number) => (n > 0 ? `+${n}` : String(n));
const panText = (v: number) => (v === 64 ? "C" : v < 64 ? `L${64 - v}` : `R${v - 64}`);

export interface PartStripProps {
  number: number; // 6–10
  part: PerfPart;
  colour: string;
  soloed: boolean;
  onChange: (change: Partial<PerfPart>) => void;
  onSolo: () => void;
  onChoose: () => void; // open the patch library for this part
  onFromEditor: () => void; // take the patch on the Patch tab
  onDropPatch: (path: string) => void; // a library patch dragged on from the sidebar
  selected: boolean; // the part a library patch chosen in the sidebar goes to
  onSelect: () => void;
  canUpdate: boolean; // the patch the sound was copied from has changed
  onUpdate: () => void;
}

type Field = Exclude<keyof PerfPart, "on" | "sound">;

interface KnobSpec {
  field: Field;
  label: string;
  max: number;
  reset: number;
  text: (v: number) => string;
  colour?: string;
}

const KNOBS: readonly KnobSpec[] = [
  { field: "send", label: "SEND", max: 127, reset: 127, text: String },
  { field: "pan", label: "PAN", max: 127, reset: 64, text: panText, colour: PAN_COLOUR },
  { field: "chorus", label: "CHORUS", max: 127, reset: 127, text: String, colour: SECTION_COLOURS.chorus },
  { field: "reverb", label: "REVERB", max: 127, reset: 127, text: String, colour: SECTION_COLOURS.reverb },
  { field: "coarse", label: "COARSE", max: 96, reset: 48, text: (v) => signed(v - 48) },
  { field: "fine", label: "FINE", max: 100, reset: 50, text: (v) => signed(v - 50) },
  { field: "keyLow", label: "KEY LOW", max: 127, reset: 0, text: noteName },
  { field: "keyHigh", label: "KEY HIGH", max: 127, reset: 127, text: noteName },
];

// A key range stays the right way up: moving one end past the other takes the other with it.
function rangeChange(part: PerfPart, field: Field, v: number): Partial<PerfPart> {
  if (field === "keyLow") return { keyLow: v, keyHigh: Math.max(v, part.keyHigh) };
  if (field === "keyHigh") return { keyHigh: v, keyLow: Math.min(v, part.keyLow) };
  return { [field]: v };
}

function DrumChoice({ sound, onChange }: { sound: PartSound; onChange: (s: PartSound) => void }) {
  const at = sound.kind === "jv" ? RHYTHM_SETS.findIndex((r) => r.groupId === sound.groupId && r.number === sound.number) : -1;
  return (
    <select className="pick pf-drums" aria-label="Rhythm set" value={at}
      onChange={(e) => onChange({ kind: "jv", ...RHYTHM_SETS[Number(e.target.value)]! })}>
      {RHYTHM_SETS.map((r, i) => <option key={r.name} value={i}>{r.name}</option>)}
    </select>
  );
}

// The part's sound: its name (a click opens the patch library; a library patch can be dropped on it) and where it
// comes from.
function Sound(p: PartStripProps) {
  const { sound } = p.part;
  if (p.number === DRUM_PART) return <DrumChoice sound={sound} onChange={(s) => p.onChange({ sound: s })} />;
  const over = (e: DragEvent) => {
    if (!e.dataTransfer.types.includes(PATCH_DRAG_TYPE)) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = "copy";
  };
  return (
    <>
      <button className="pf-sound" title="Choose one of the JV's patches. A patch from the library can be dropped here."
        onClick={p.onChoose} onDragOver={over} onDrop={(e) => p.onDropPatch(e.dataTransfer.getData(PATCH_DRAG_TYPE))}>
        <b>{sound.name.trim() || "(no name)"}</b>
        <i>{soundLabel(sound)}</i>
      </button>
      <div className="pf-from-row">
        <button className="btn pf-from" title="Use the patch on the Patch tab for this part, as it is now"
          onClick={p.onFromEditor}>FROM EDITOR</button>
        {p.canUpdate && (
          <button className="btn pf-from pf-update" title="The patch this was copied from has changed: take the new one"
            onClick={p.onUpdate}>UPDATE</button>
        )}
      </div>
    </>
  );
}

function Routing({ part, onChange }: Pick<PartStripProps, "part" | "onChange">) {
  return (
    <div className="pf-route" role="group" aria-label="Output">
      {ROUTE_SHORT.map((label, route) => (
        <button key={label} className={`btn ${route === part.route ? "sel" : ""} ${route === ROUTE_PATCH ? "wide" : ""}`}
          style={{ ["--rc" as string]: routeColour(route) }} onClick={() => onChange({ route })}>{label}</button>
      ))}
    </div>
  );
}

export function PartStrip(p: PartStripProps) {
  const { part, onChange } = p;
  const name = p.number === DRUM_PART ? "DRUMS 10" : `PART ${p.number}`;
  return (
    <div className={`strip pf-part ${part.on ? "" : "off"} ${p.selected ? "selected" : ""}`}
      style={{ ["--sc" as string]: p.colour }} role="group" aria-label={name}>
      <button className="st-head pf-select" aria-pressed={p.selected} onClick={p.onSelect}
        title="Select this part: a patch chosen in the library goes to it">{name}</button>
      <Sound {...p} />
      <Routing part={part} onChange={onChange} />
      <div className="pf-knobs">
        {KNOBS.map((k) => (
          <Knob key={k.field} label={k.label} value={part[k.field]} max={k.max} reset={k.reset} text={k.text(part[k.field])}
            color={k.colour} onChange={(v) => onChange(rangeChange(part, k.field, v))} />
        ))}
      </div>
      <div className="ms">
        <button className={`btn mute ${part.on ? "" : "on"}`} onClick={() => onChange({ on: !part.on })}>MUTE</button>
        <button className={`btn solo ${p.soloed ? "on" : ""}`} onClick={p.onSolo}>SOLO</button>
      </div>
      <ChannelFader label="LEVEL" value={part.level} max={127} reset={100} color={p.colour} dim={!part.on}
        onChange={(level) => onChange({ level })} />
      <span className="lv">{part.level}</span>
    </div>
  );
}
