// WRITE's panel: the JV's USER slots in the patch library's panel, to choose the one a patch is written to, with the
// name it gets at the top. A click asks first. Each slot says how it stands against the backup (core/userBank.ts);
// a right-click on one that has changed offers the original back.

import { useMemo, useState, type MouseEvent } from "react";
import { NAME_LENGTH } from "../core/patch";
import { allPatches, findPatches, type Known, type PatchEntry } from "../core/patchCategories";
import { PATCH_CATEGORIES } from "../core/paramsMore";
import { slotMark, USER_SLOTS, type SlotMark, type UserBankState } from "../core/userBank";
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
  category: number; // and its category (raw, 0 = NO ASSIGN)
  onWrite: (slot: PatchEntry, name: string, category: number) => void;
  onMenu: (slot: PatchEntry, e: MouseEvent) => void;
  onBackup: () => void; // read the USER bank again, eg. after a WRITE on the JV's own panel
  progress: number | null; // slots read so far, while a backup runs
  onClose: () => void;
}

// BACK UP AGAIN: the bank read again, so the slots show what the JV holds now; kept as a dated copy.
function BackupAgain({ progress, onBackup }: Pick<WriteLibraryProps, "progress" | "onBackup">) {
  return (
    <button className="btn pl-backup" disabled={progress !== null} onClick={onBackup}
      title="Read all 128 USER patches again and keep a dated copy: the slots then show what the JV holds now">
      {progress === null ? "BACK UP AGAIN" : `READING ${progress}/${USER_SLOTS}`}
    </button>
  );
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

// The category the patch is filed under in the slot: the JV's list, as the Patch tab's Category.
function CategoryField(p: { category: number; onCategory: (c: number) => void }) {
  return (
    <label className="pl-name">
      CATEGORY
      <select className="pick" value={p.category} aria-label="Category to write"
        onChange={(e) => p.onCategory(Number(e.target.value))}>
        {PATCH_CATEGORIES.map((c, i) => <option key={c} value={i}>{c}</option>)}
      </select>
    </label>
  );
}

export function WriteLibrary(p: WriteLibraryProps) {
  const { bank, known, name: initial, category: initialCategory, onWrite, onMenu, onClose } = p;
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState(ALL);
  const [name, setName] = useState(initial);
  const [category, setCategory] = useState(initialCategory);
  const slots = useMemo(() => allPatches(known).filter((p) => p.bankName === "USER"), [known]);
  const found = findPatches(slots, { query });
  const shown = filter === ALL ? found : found.filter((p) => p.category === filter);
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
      head={(
        <>
          <NameField name={name} onName={setName} />
          <CategoryField category={category} onCategory={setCategory} />
          <BackupAgain progress={p.progress} onBackup={p.onBackup} />
        </>
      )}
      filters={<FilterList filters={filters} on={filter} onChoose={setFilter} />}
      items={shown} describe={describe} onPick={(p) => onWrite(p, name, category)} onMenu={onMenu} onClose={onClose} />
  );
}
