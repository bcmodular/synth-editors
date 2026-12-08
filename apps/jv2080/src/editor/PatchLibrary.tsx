// The patch library: every patch in the JV's banks in a panel over the editor (ui/PickerPanel.tsx), as the wave
// library shows waves, with search, the JV's patch categories (core/patchCategories.ts) and a bank filter. A click
// chooses the patch on the JV and reads it in, so you hear it, and leaves the panel open to try others; a double-click
// chooses and closes.

import { useMemo, useState, type MouseEvent, type ReactNode } from "react";
import { BANKS, PATCHES_PER_BANK } from "../core/banks";
import { allPatches, findPatches, type Known, type PatchEntry } from "../core/patchCategories";
import { PATCH_CATEGORIES } from "../core/paramsMore";
import type { PresetRef } from "../core/presetNames";
import { slotMark, type UserBankState } from "../core/userBank";
import { FilterList, PickerPanel } from "../ui/PickerPanel";
import { MASTER_COLOUR } from "./colours";
import { MarkTag } from "./WriteLibrary";

export interface PatchLibraryProps {
  known: Known;
  current: PresetRef;
  user?: UserBankState; // the USER bank's backup, once there is one: USER slots that have changed are marked
  onMenu?: (p: PatchEntry, e: MouseEvent) => void;
  onPick: (at: PresetRef) => void;
  onClose: () => void;
  tabs?: ReactNode; // where the panel is one of several (the Performance tab's patch chooser)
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

// The list stays as it was while you look at it: a patch whose category a load reveals (useKnownPatches.ts) doesn't
// vanish from the category it was found in, but is tagged with where it belongs. Changing a filter files it anew.
function useSteadyList(known: Known) {
  const [basis, setBasis] = useState(known);
  const listed = useMemo(() => allPatches(basis), [basis]);
  const live = useMemo(() => allPatches(known), [known]);
  const refile = <T,>(set: (v: T) => void) => (v: T) => {
    setBasis(known);
    set(v);
  };
  const now = (p: PatchEntry) => live[p.bank * PATCHES_PER_BANK + p.patch - 1]!;
  return { listed, now, refile };
}

// A USER slot that isn't the original any more (the original ones aren't tagged here: that's nearly all of them).
function changedMark(user: UserBankState | undefined, p: PatchEntry) {
  const mark = user && p.bankName === "USER" ? slotMark(user, p.patch) : undefined;
  return mark === "original" ? undefined : mark;
}

export function PatchLibrary({ known, current, user, onPick, onMenu, onClose, tabs }: PatchLibraryProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const [bank, setBank] = useState(ALL);
  const { listed, now, refile } = useSteadyList(known);
  const shown = findPatches(listed, { query, category: only(category), bank: only(bank) });
  const inBank = findPatches(listed, { query, bank: only(bank) });
  const filters = [ALL, ...CATEGORIES].map((name) => ({
    name,
    count: name === ALL ? inBank.length : inBank.filter((p) => p.category === name).length,
  }));
  const describe = (listedAs: PatchEntry) => {
    const p = now(listedAs);
    return {
      key: `${p.bankName}-${p.patch}`,
      name: p.name,
      current: p.bank === current.bank && p.patch === current.patch,
      tags: (
        <>
          <i>{p.bankName} {String(p.patch).padStart(3, "0")}</i>
          {p.category !== listedAs.category && <i className="pl-moved">→ {p.category}</i>}
          <MarkTag mark={changedMark(user, p)} />
        </>
      ),
    };
  };
  return (
    <PickerPanel title="JV PATCHES" colour={MASTER_COLOUR} className="patchlib"
      search={{ query, onQuery: refile(setQuery), placeholder: "Search patches" }} count={`${shown.length} patches`}
      head={<>{tabs}<BankChips bank={bank} onBank={refile(setBank)} /></>}
      filters={<FilterList filters={filters} on={category} onChoose={refile(setCategory)} />}
      items={shown} describe={describe} onPick={(p) => onPick({ bank: p.bank, patch: p.patch })} onMenu={onMenu}
      onClose={onClose} />
  );
}
