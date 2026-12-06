// Title, MIDI ports, sync with the JV, the bank browser (presets by name; bank select + program change, then read the
// patch) and the MIDI settings. A read that doesn't complete is flagged beside the patch name.

import type { PortInfo } from "@synth-editors/midi";
import { useMemo, useState, type ReactNode } from "react";
import { BANKS, PATCHES_PER_BANK, type Bank } from "../core/banks";
import { patchName } from "../core/patch";
import { findPreset, presetList, presetName, type PresetRef, type UserNames } from "../core/presetNames";
import type { JvLink } from "../link/useJvLink";
import { MidiSettings } from "./MidiSettings";
import { PatchName } from "./PatchName";
import type { JvSession } from "./useJvSession";
import { useUserNames } from "./useUserNames";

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

const PATCH_NUMBERS = Array.from({ length: PATCHES_PER_BANK }, (_, i) => i + 1);

// The patch list's entries: "005 Piano Thang".
const patchOption = (bank: Bank, n: number, seen: UserNames) => {
  const name = presetName(bank, n, seen);
  const num = String(n).padStart(3, "0");
  return name ? `${num} ${name}` : num;
};

// Search every patch by name (or bank and number): picking one from the list chooses it.
function PresetSearch(p: { seen: UserNames; onPick: (at: PresetRef) => void; disabled: boolean }) {
  const [text, setText] = useState("");
  const presets = useMemo(() => presetList(p.seen), [p.seen]);
  const pick = (value: string) => {
    const found = findPreset(presets, value);
    setText(found ? "" : value);
    if (found) p.onPick(found);
  };
  return (
    <>
      <input className="pick find" placeholder="Find a patch…" list="jv-presets" value={text} disabled={p.disabled}
        aria-label="Find a patch" onChange={(e) => pick(e.target.value)} />
      <datalist id="jv-presets">
        {presets.map((at) => <option key={at.label} value={at.label} />)}
      </datalist>
    </>
  );
}

// Choosing a patch (from the list, the arrows, LOAD or the search) sends bank select and a program change, then reads
// the patch in. USER patches show their factory names until a load reads back another (useUserNames.ts).
function BankBrowser({ session }: { session: JvSession }) {
  const [at, setAt] = useState<PresetRef>({ bank: 1, patch: 1 });
  const { seen, saw } = useUserNames();
  const bank = BANKS[at.bank]!;
  const load = async (to: PresetRef) => {
    const patch = ((to.patch - 1 + PATCHES_PER_BANK) % PATCHES_PER_BANK) + 1;
    const chosen = BANKS[to.bank]!;
    setAt({ bank: to.bank, patch });
    const read = await session.loadFromBank(chosen, patch);
    if (read) saw(chosen, patch, patchName(read));
  };
  const busy = session.busy;
  return (
    <div className="row tight bank">
      <span className="lbl">JV BANK</span>
      <select className="pick" value={at.bank} aria-label="Bank"
        onChange={(e) => setAt({ bank: Number(e.target.value), patch: at.patch })}>
        {BANKS.map((b, i) => <option key={b.name} value={i}>{b.name}</option>)}
      </select>
      <select className="pick patch" value={at.patch} disabled={busy} aria-label="Patch"
        onChange={(e) => void load({ bank: at.bank, patch: Number(e.target.value) })}>
        {PATCH_NUMBERS.map((n) => <option key={n} value={n}>{patchOption(bank, n, seen)}</option>)}
      </select>
      <button className="btn" disabled={busy} onClick={() => void load({ ...at, patch: at.patch - 1 })}>‹</button>
      <button className="btn" disabled={busy} onClick={() => void load({ ...at, patch: at.patch + 1 })}>›</button>
      <button className="btn" disabled={busy} onClick={() => void load(at)}>LOAD</button>
      <PresetSearch seen={seen} onPick={(to) => void load(to)} disabled={busy} />
    </div>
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

export function TopStrip(p: { link: JvLink; session: JvSession; sideOpen: boolean; onToggleSide: () => void; cc: ReactNode }) {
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
      <BankBrowser session={session} />
      <div className="row tight end">
        {p.cc}
        <MidiSettings link={link} />
      </div>
    </header>
  );
}
