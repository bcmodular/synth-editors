// WRITE's panel: the JV's USER slots in the patch library's panel, to choose the one a patch is written to, with the
// name it gets at the top. A click asks first. Each slot says how it stands against the backup (core/userBank.ts);
// a right-click on one that has changed offers the original back.

import { useMemo, useState, type MouseEvent } from "react";
import { NAME_LENGTH } from "../core/patch";
import { allPatches, findPatches, type Known, type PatchEntry } from "../core/patchCategories";
import { PATCH_CATEGORIES } from "../core/paramsMore";
import { slotMark, type SlotMark, type UserBankState } from "../core/userBank";
import { FilterList, PickerPanel } from "../ui/PickerPanel";
import { MASTER_COLOUR } from "./colours";

const ALL = "All";
const CATEGORIES = PATCH_CATEGORIES.slice(1); // not NO ASSIGN

const MARKS: Record<SlotMark, string> = { original: "ORIGINAL", written: "WRITTEN", changed: "CHANGED ON JV" };

export function MarkTag({ mark }: { mark: SlotMark | undefined }) {
  return mark ? <i className={`pl-mark ${mark}`}>{MARKS[mark]}</i> : null;
}

export interface WriteLibraryProps {
  bank: UserBankState;
  known: Known;
  name: string; // the edited patch's name, to start from
  onWrite: (slot: PatchEntry, name: string) => void;
  onMenu: (slot: PatchEntry, e: MouseEvent) => void;
  onClose: () => void;
}

function NameField(p: { name: string; onName: (n: string) => void }) {
  return (
    <label className="pl-name">
      NAME
      <input className="pick" value={p.name} maxLength={NAME_LENGTH} spellCheck={false} aria-label="Name to write"
        onChange={(e) => p.onName(e.target.value.replace(/[^\x20-\x7d]/g, ""))} />
    </label>
  );
}

export function WriteLibrary({ bank, known, name: initial, onWrite, onMenu, onClose }: WriteLibraryProps) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState(ALL);
  const [name, setName] = useState(initial);
  const slots = useMemo(() => allPatches(known).filter((p) => p.bankName === "USER"), [known]);
  const found = findPatches(slots, { query });
  const shown = category === ALL ? found : found.filter((p) => p.category === category);
  const filters = [ALL, ...CATEGORIES].map((c) => ({
    name: c,
    count: c === ALL ? found.length : found.filter((p) => p.category === c).length,
  }));
  const describe = (p: PatchEntry) => ({
    key: String(p.patch),
    name: p.name,
    current: false,
    tags: (
      <>
        <i>USER {String(p.patch).padStart(3, "0")}</i>
        <MarkTag mark={slotMark(bank, p.patch)} />
      </>
    ),
  });
  return (
    <PickerPanel title="WRITE TO USER" colour={MASTER_COLOUR} className="patchlib writelib" staysOpen
      search={{ query, onQuery: setQuery, placeholder: "Search USER slots" }} count="Click the slot to replace"
      head={<NameField name={name} onName={setName} />}
      filters={<FilterList filters={filters} on={category} onChoose={setCategory} />}
      items={shown} describe={describe} onPick={(p) => onWrite(p, name)} onMenu={onMenu} onClose={onClose} />
  );
}
