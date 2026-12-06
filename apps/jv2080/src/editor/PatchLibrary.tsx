// The patch library: every patch in the JV's banks in a panel over the editor (ui/PickerPanel.tsx), as the wave
// library shows waves, with search, the JV's patch categories (core/patchCategories.ts) and a bank filter. A click
// chooses the patch on the JV and reads it in, so you hear it, and leaves the panel open to try others; a double-click
// chooses and closes.

import { useMemo, useState } from "react";
import { BANKS } from "../core/banks";
import { allPatches, findPatches, type Known, type PatchEntry } from "../core/patchCategories";
import { PATCH_CATEGORIES } from "../core/paramsMore";
import type { PresetRef } from "../core/presetNames";
import { FilterList, PickerPanel } from "../ui/PickerPanel";
import { MASTER_COLOUR } from "./colours";

export interface PatchLibraryProps {
  known: Known;
  current: PresetRef;
  onPick: (at: PresetRef) => void;
  onClose: () => void;
}

const ALL = "All";
const only = (c: string) => (c === ALL ? undefined : c);
const CATEGORIES = PATCH_CATEGORIES.slice(1); // not NO ASSIGN

function BankChips(p: { bank: string; onBank: (b: string) => void }) {
  return (
    <div className="pl-banks" role="group" aria-label="Bank">
      {[ALL, ...BANKS.map((b) => b.name)].map((b) => (
        <button key={b} className={`btn ${b === p.bank ? "sel" : ""}`} onClick={() => p.onBank(b)}>{b}</button>
      ))}
    </div>
  );
}

export function PatchLibrary({ known, current, onPick, onClose }: PatchLibraryProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const [bank, setBank] = useState(ALL);
  const patches = useMemo(() => allPatches(known), [known]);
  const shown = findPatches(patches, { query, category: only(category), bank: only(bank) });
  const inBank = findPatches(patches, { query, bank: only(bank) });
  const filters = [ALL, ...CATEGORIES].map((name) => ({
    name,
    count: name === ALL ? inBank.length : inBank.filter((p) => p.category === name).length,
  }));
  const describe = (p: PatchEntry) => ({
    key: `${p.bankName}-${p.patch}`,
    name: p.name,
    current: p.bank === current.bank && p.patch === current.patch,
    tags: <i>{p.bankName} {String(p.patch).padStart(3, "0")}</i>,
  });
  return (
    <PickerPanel title="JV PATCHES" colour={MASTER_COLOUR} className="patchlib"
      search={{ query, onQuery: setQuery, placeholder: "Search patches" }} count={`${shown.length} patches`}
      head={<BankChips bank={bank} onBank={setBank} />}
      filters={<FilterList filters={filters} on={category} onChoose={setCategory} />}
      items={shown} describe={describe} onPick={(p) => onPick({ bank: p.bank, patch: p.patch })} onClose={onClose} />
  );
}
