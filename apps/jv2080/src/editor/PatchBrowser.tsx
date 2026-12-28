// BROWSE and WRITE in the top strip. BROWSE opens the patch library: choosing a patch there sends bank select and a
// program change, then reads the patch in; what a load reads back is learnt (useKnownPatches.ts). WRITE stores the
// edited patch in one of the JV's USER slots (useUserBank.ts): the first time it reads the whole USER bank as a
// backup, then it opens the slots to choose from. A slot that has changed can have its original back.

import { useMemo, useState, type MouseEvent } from "react";
import { BANKS } from "../core/banks";
import { getParam, patchName, setParam, setPatchName, type Patch } from "../core/patch";
import { PATCH_CATEGORIES } from "../core/paramsMore";
import { param } from "../core/paramValue";
import { knownWithUser, type PatchEntry } from "../core/patchCategories";
import type { PresetRef } from "../core/presetNames";
import { slotMark, USER_SLOTS } from "../core/userBank";
import type { JvLink } from "../link/useJvLink";
import { ContextMenu } from "@synth-editors/ui";
import { confirmed, menuAt, useDialog, type MenuState } from "@synth-editors/ui";
import { PatchLibrary } from "./PatchLibrary";
import type { JvSession } from "./useJvSession";
import { useKnownPatches } from "./useKnownPatches";
import { useUserBank, type UserBank } from "./useUserBank";
import { WriteLibrary } from "./WriteLibrary";

export interface Tell {
  onError: (msg: string) => void;
  onNotice: (msg: string) => void;
}

const BACKUP_FIRST = "Before the editor writes to the JV, it reads all 128 USER patches and keeps them, so any of them "
  + "can be put back later. It takes about a minute and doesn't change the sound.";

const CATEGORY = param("patchCategory");
const slotName = (p: PatchEntry) => `USER ${String(p.patch).padStart(3, "0")} ${p.name.trim()}`;

// The edited patch takes the name and category it is written under, so the editor and the slot agree.
function renameInEditor(session: JvSession, patch: Patch, name: string, category: number) {
  if (name !== patchName(patch)) session.setName(name);
  if (category !== getParam(patch, CATEGORY)) session.setValue(CATEGORY, category);
}

// Writing and restoring, each after asking, with the outcome shown.
function useUserWrites(session: JvSession, user: UserBank, tell: Tell) {
  const ask = useDialog();
  const report = (r: { ok: boolean; message: string }) => (r.ok ? tell.onNotice : tell.onError)(r.message);

  const write = async (slot: PatchEntry, name: string, category: number) => {
    const patch = session.patchNow();
    if (!patch) return;
    const sure = await confirmed(ask, `Replace ${slotName(slot)}?`,
      `"${name.trim()}" (${PATCH_CATEGORIES[category]}) is written to the JV's memory in its place. The original stays in the backup.`, "WRITE");
    if (!sure) return;
    renameInEditor(session, patch, name, category);
    report(await user.write(slot.patch, setParam(setPatchName(patch, name), CATEGORY, category)));
  };

  const restore = async (slot: PatchEntry) => {
    const sure = await confirmed(ask, `Restore the original ${String(slot.patch).padStart(3, "0")}?`,
      `${slotName(slot)} is replaced in the JV's memory by the patch from the first backup.`, "RESTORE");
    if (sure) report(await user.restore(slot.patch));
  };

  // The backup, if there isn't one yet: true once there is.
  const ready = async () => {
    if (user.state) return true;
    if (!(await confirmed(ask, "Back up the USER bank first", BACKUP_FIRST, "BACK UP"))) return false;
    const problem = await user.backup();
    if (problem) tell.onError(problem);
    return !problem;
  };

  // BACK UP AGAIN: the bank read once more, the record brought up to date and a dated copy kept.
  const backupAgain = async () => {
    const problem = await user.backup();
    if (problem) tell.onError(problem);
    else tell.onNotice("The USER bank is backed up again: a dated copy is in the backups folder.");
  };

  return { write, restore, ready, backupAgain };
}

// A right-click on a USER slot: its original back, if it isn't the original now.
function useSlotMenu(user: UserBank, restore: (slot: PatchEntry) => void) {
  const [menu, setMenu] = useState<MenuState | null>(null);
  const open = (p: PatchEntry, e: MouseEvent) => {
    const mark = p.bankName === "USER" && user.state ? slotMark(user.state, p.patch) : undefined;
    if (!mark) return;
    setMenu(menuAt(e, [{ label: "Restore original…", disabled: mark === "original", onClick: () => restore(p) }]));
  };
  return { menu, open, close: () => setMenu(null) };
}

type Open = "browse" | "write" | null;

// BROWSE and WRITE. While the backup runs, WRITE counts the slots read.
function Buttons(p: { open: Open; user: UserBank; canWrite: boolean; onBrowse: () => void; onWrite: () => void }) {
  const { progress, available } = p.user;
  const sel = (which: Open) => `btn ${p.open === which ? "sel" : ""}`;
  return (
    <>
      <button className={sel("browse")} title="Choose one of the JV's patches, by category and bank"
        onClick={p.onBrowse}>BROWSE</button>
      <button className={sel("write")} disabled={!available || !p.canWrite}
        title="Store this patch in one of the JV's USER slots" onClick={p.onWrite}>
        {progress === null ? "WRITE" : `READING USER ${progress}/${USER_SLOTS}`}
      </button>
    </>
  );
}

// What the editor knows of the JV's patches: names and categories learnt from loads, and the USER bank's backup.
export function usePatchKnowledge(link: JvLink, session: JvSession) {
  const { known: learnt, saw } = useKnownPatches();
  const user = useUserBank({ link, guard: session.guard, offline: session.offline });
  const known = useMemo(() => knownWithUser(learnt, user.state?.record), [learnt, user.state]);
  return { known, saw, user };
}

export type PatchKnowledge = ReturnType<typeof usePatchKnowledge>;

export function PatchBrowser({ session, tell, knowledge }: { session: JvSession; tell: Tell; knowledge: PatchKnowledge }) {
  const [at, setAt] = useState<PresetRef>({ bank: 1, patch: 1 });
  const [open, setOpen] = useState<Open>(null);
  const { known, saw, user } = knowledge;
  const writes = useUserWrites(session, user, tell);
  const slotMenu = useSlotMenu(user, (p) => void writes.restore(p));
  const close = () => setOpen(null);

  const load = async (to: PresetRef) => {
    const bank = BANKS[to.bank]!;
    setAt(to);
    const read = await session.loadFromBank(bank, to.patch);
    if (read) saw(bank, to.patch, read);
  };
  const openWrite = async () => {
    if (await writes.ready()) setOpen("write");
  };
  return (
    <>
      <Buttons open={open} user={user} canWrite={Boolean(session.patch) && !session.busy}
        onBrowse={() => setOpen("browse")} onWrite={() => void openWrite()} />
      {open === "browse" && (
        <PatchLibrary known={known} current={at} user={user.state} onPick={(to) => void load(to)} onMenu={slotMenu.open}
          onClose={close} />
      )}
      {open === "write" && user.state && session.patch && (
        <WriteLibrary bank={user.state} known={known} name={patchName(session.patch)}
          category={getParam(session.patch, CATEGORY)} onMenu={slotMenu.open}
          onBackup={() => void writes.backupAgain()} progress={user.progress}
          onWrite={(slot, name, category) => void writes.write(slot, name, category)} onClose={close} />
      )}
      <ContextMenu menu={slotMenu.menu} onClose={slotMenu.close} />
    </>
  );
}
