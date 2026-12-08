// The patch chooser for a part (opened from its name): the JV's patches in the patch library's panel, or the open
// set's slots on a SET tab. A click chooses and leaves the panel open to try others; a double-click chooses and closes.

import { useState, type ReactNode } from "react";
import type { Known } from "../core/patchCategories";
import type { PresetRef } from "../core/presetNames";
import type { Slots } from "../core/patchSet";
import { PatchLibrary } from "../editor/PatchLibrary";
import { MASTER_COLOUR } from "../editor/colours";
import { FilterList, PickerPanel } from "../ui/PickerPanel";

type Tab = "jv" | "set";

function Tabs({ tab, onTab }: { tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <div className="pl-banks" role="tablist" aria-label="Patches from">
      <button role="tab" aria-selected={tab === "jv"} className={`btn ${tab === "jv" ? "sel" : ""}`} onClick={() => onTab("jv")}>JV</button>
      <button role="tab" aria-selected={tab === "set"} className={`btn ${tab === "set" ? "sel" : ""}`} onClick={() => onTab("set")}>SET</button>
    </div>
  );
}

interface SlotItem {
  slot: number; // from 0
  name: string;
}

function SetSlots(p: { slots: Slots; tabs: ReactNode; onPick: (slot: number) => void; onClose: () => void }) {
  const [query, setQuery] = useState("");
  const filled: SlotItem[] = p.slots.flatMap((s, slot) => (s ? [{ slot, name: s.name }] : []));
  const shown = filled.filter((s) => s.name.toLowerCase().includes(query.trim().toLowerCase()));
  return (
    <PickerPanel title="PATCH SET" colour={MASTER_COLOUR} className="patchlib setlib"
      search={{ query, onQuery: setQuery, placeholder: "Search the set" }} count={`${shown.length} of ${filled.length} slots`}
      head={p.tabs} filters={<FilterList filters={[{ name: "All", count: shown.length }]} on="All" onChoose={() => {}} />}
      items={shown} describe={(s) => ({ key: String(s.slot), name: s.name, current: false, tags: <i>SLOT {s.slot + 1}</i> })}
      onPick={(s) => p.onPick(s.slot)} onClose={p.onClose} />
  );
}

export interface PartPickerProps {
  known: Known;
  current: PresetRef;
  slots: Slots; // the open set
  onJv: (at: PresetRef) => void;
  onSlot: (slot: number) => void;
  onClose: () => void;
}

export function PartPicker(p: PartPickerProps) {
  const [tab, setTab] = useState<Tab>("jv");
  const tabs = <Tabs tab={tab} onTab={setTab} />;
  return tab === "jv"
    ? <PatchLibrary known={p.known} current={p.current} onPick={p.onJv} onClose={p.onClose} tabs={tabs} />
    : <SetSlots slots={p.slots} tabs={tabs} onPick={p.onSlot} onClose={p.onClose} />;
}
