// Title, the PATCH and PERFORMANCE tabs, MIDI ports, sync with the JV, the patch library and writing to USER
// (PatchBrowser.tsx) and the MIDI settings. A read that doesn't complete is flagged beside the patch name.

import type { PortInfo } from "@synth-editors/midi";
import type { ReactNode } from "react";
import type { JvLink } from "../link/useJvLink";
import { MidiSettings } from "./MidiSettings";
import { PatchBrowser, type PatchKnowledge, type Tell } from "./PatchBrowser";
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

// What UNDO and REDO act on: the patch editor's session, or on the Performance tab the performance.
export type Steps = Pick<JvSession, "undo" | "redo" | "undoLabel" | "redoLabel">;

// UNDO / REDO, each titled with the step it would take back or redo (⌘Z, ⇧⌘Z).
function UndoButtons({ steps }: { steps: Steps }) {
  const { undoLabel, redoLabel } = steps;
  return (
    <div className="row tight">
      <button className="btn" disabled={!undoLabel} title={undoLabel ? `Undo ${undoLabel} (⌘Z)` : "Nothing to undo"}
        onClick={steps.undo}>UNDO</button>
      <button className="btn" disabled={!redoLabel} title={redoLabel ? `Redo ${redoLabel} (⇧⌘Z)` : "Nothing to redo"}
        onClick={steps.redo}>REDO</button>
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
  knowledge: PatchKnowledge;
  tab: Tab;
  onTab: (t: Tab) => void;
  steps: Steps;
}

export type Tab = "patch" | "performance";

// PATCH or PERFORMANCE: the JV's mode follows (performance/usePerformances.ts).
function Tabs({ tab, onTab, busy }: { tab: Tab; onTab: (t: Tab) => void; busy: boolean }) {
  const button = (t: Tab, label: string, title: string) => (
    <button className={`btn tab ${tab === t ? "sel" : ""}`} role="tab" aria-selected={tab === t} disabled={busy && tab !== t}
      title={title} onClick={() => onTab(t)}>{label}</button>
  );
  return (
    <div className="seg tabs" role="tablist">
      {button("patch", "PATCH", "Edit one patch: the JV in Patch mode")}
      {button("performance", "PERFORMANCE", "Parts 6–10 on a desk: the JV in Performance mode")}
    </div>
  );
}

// What belongs to the patch being edited: undo, its name, sync, the patch library and WRITE.
function PatchControls({ session, tell, knowledge, steps }: Pick<TopStripProps, "session" | "tell" | "knowledge" | "steps">) {
  return (
    <>
      <UndoButtons steps={steps} />
      <PatchName patch={session.patch} onRename={session.setName} />
      {session.readFailed && (
        <span className="read-failed" title="Check the ports and the MIDI settings, and that the JV is on">
          NO REPLY FROM THE JV
        </span>
      )}
      <button className="btn" disabled={session.busy} onClick={() => void session.syncFromJv()}>SYNC FROM JV</button>
      <button className="btn" disabled={session.busy || !session.patch} onClick={() => void session.syncToJv()}>
        SYNC TO JV
      </button>
      <PatchBrowser session={session} tell={tell} knowledge={knowledge} />
    </>
  );
}

export function TopStrip(p: TopStripProps) {
  const { link, session } = p;
  return (
    <header className="top">
      <button className={`btn ${p.sideOpen ? "sel" : ""}`} title="Show or hide the slots and the patch library"
        onClick={p.onToggleSide}>LIBRARY</button>
      <h1>JV-2080</h1>
      <Tabs tab={p.tab} onTab={p.onTab} busy={session.busy} />
      {p.tab === "patch" ? <PatchControls session={session} tell={p.tell} knowledge={p.knowledge} steps={p.steps} />
        : <UndoButtons steps={p.steps} />}
      <PortSelect label="OUT" ports={link.outputs} value={link.outName} onChange={link.setOutName} />
      <PortSelect label="IN" ports={link.inputs} value={link.inName} onChange={link.setInName} />
      <div className="row tight end">
        {p.cc}
        <MidiSettings link={link} />
      </div>
    </header>
  );
}
