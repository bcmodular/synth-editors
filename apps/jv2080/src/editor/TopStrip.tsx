// Title, MIDI ports, sync with the JV, the patch library and writing to USER (PatchBrowser.tsx) and the MIDI settings. A read that doesn't complete is flagged beside the patch name.

import type { PortInfo } from "@synth-editors/midi";
import type { ReactNode } from "react";
import type { JvLink } from "../link/useJvLink";
import { MidiSettings } from "./MidiSettings";
import { PatchBrowser, type Tell } from "./PatchBrowser";
import { PatchName } from "./PatchName";
import type { JvSession } from "./useJvSession";

function PortSelect(p: { label: string; ports: PortInfo[]; value: string; onChange: (v: string) => void }) {
  return (
    <label className="port">
      {p.label}
      <select className="pick" value={p.value} onChange={(e) => p.onChange(e.target.value)}>
        <option value="">(choose)</option>
        {p.ports.map((port) => <option key={port.id} value={port.name}>{port.name}</option>)}
      </select>
    </label>
  );
}

// UNDO / REDO, each titled with the step it would take back or redo (⌘Z, ⇧⌘Z).
function UndoButtons({ session }: { session: JvSession }) {
  const { undoLabel, redoLabel } = session;
  return (
    <div className="row tight">
      <button className="btn" disabled={!undoLabel} title={undoLabel ? `Undo ${undoLabel} (⌘Z)` : "Nothing to undo"}
        onClick={session.undo}>UNDO</button>
      <button className="btn" disabled={!redoLabel} title={redoLabel ? `Redo ${redoLabel} (⇧⌘Z)` : "Nothing to redo"}
        onClick={session.redo}>REDO</button>
    </div>
  );
}

export interface TopStripProps {
  link: JvLink;
  session: JvSession;
  sideOpen: boolean;
  onToggleSide: () => void;
  cc: ReactNode;
  tell: Tell;
}

export function TopStrip(p: TopStripProps) {
  const { link, session } = p;
  return (
    <header className="top">
      <button className={`btn ${p.sideOpen ? "sel" : ""}`} title="Show or hide the slots and the patch library"
        onClick={p.onToggleSide}>LIBRARY</button>
      <h1>JV-2080</h1>
      <UndoButtons session={session} />
      <PatchName patch={session.patch} onRename={session.setName} />
      {session.readFailed && (
        <span className="read-failed" title="Check the ports and the MIDI settings, and that the JV is on">
          NO REPLY FROM THE JV
        </span>
      )}
      <PortSelect label="OUT" ports={link.outputs} value={link.outName} onChange={link.setOutName} />
      <PortSelect label="IN" ports={link.inputs} value={link.inName} onChange={link.setInName} />
      <button className="btn" disabled={session.busy} onClick={() => void session.syncFromJv()}>SYNC FROM JV</button>
      <button className="btn" disabled={session.busy || !session.patch} onClick={() => void session.syncToJv()}>SYNC TO JV</button>
      <PatchBrowser link={link} session={session} tell={p.tell} />
      <div className="row tight end">
        {p.cc}
        <MidiSettings link={link} />
      </div>
    </header>
  );
}
