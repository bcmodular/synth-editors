// The JV's USER bank as the editor knows it (core/userBank.ts), kept in the app's USER backups folder: the original
// (all 128 patches as first read, written once), the record (each slot as last read or written) and which slots the
// editor wrote. Nothing is written to the JV before the original exists. A write reads the slot first (a patch stored
// from the JV's panel since is kept as a file before it's replaced) and reads it back after.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { Patch } from "../core/patch";
import {
  afterBackup, afterRead, afterWrite, decodeBank, emptyBank, encodeBank, samePatch, USER_SLOTS, withSlot,
  type UserBankState,
} from "../core/userBank";
import { readUserBank, readUserPatch, writeUserPatch } from "../link/userBank";
import type { JvLink } from "../link/useJvLink";

const ORIGINAL = "USER original.syx";
const RECORD = "USER record.syx";
const WRITTEN = "USER written.json";

type Files = NonNullable<Window["jvBackups"]>;
type Guard = <T>(fn: () => Promise<T>) => Promise<T>;

const stamp = (d = new Date()) => {
  const two = (n: number) => String(n).padStart(2, "0");
  const day = `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())}`;
  return `${day} ${two(d.getHours())}${two(d.getMinutes())}${two(d.getSeconds())}`;
};

const slotLabel = (slot: number) => `USER ${String(slot).padStart(3, "0")}`;

function writtenFrom(bytes: Uint8Array | null): number[] {
  try {
    const json: unknown = JSON.parse(new TextDecoder().decode(bytes ?? new Uint8Array()));
    return Array.isArray(json) ? json.filter((n): n is number => Number.isInteger(n) && n >= 1 && n <= USER_SLOTS) : [];
  } catch {
    return [];
  }
}

const whole = (bank: readonly (Patch | undefined)[]) => bank.every(Boolean);

// What the folder holds: undefined until there's a whole original.
async function load(files: Files): Promise<UserBankState | undefined> {
  const original = decodeBank((await files.read(ORIGINAL)) ?? []);
  if (!whole(original)) return undefined;
  const record = decodeBank((await files.read(RECORD)) ?? []);
  return {
    original,
    record: original.map((p, i) => record[i] ?? p),
    written: writtenFrom(await files.read(WRITTEN)),
  };
}

async function keep(files: Files, s: UserBankState) {
  await files.write(RECORD, encodeBank(s.record));
  await files.write(WRITTEN, JSON.stringify(s.written));
}

export interface UserBankOptions {
  link: JvLink;
  guard: Guard; // marks the editor busy, so what the JV sends meanwhile isn't taken for edits
  offline: boolean;
}

// The slot as the JV has it now. If that isn't what the record says, it was stored from the JV's panel: it is kept as
// a file of its own, since it is about to be replaced.
async function noteSlotNow(files: Files, link: JvLink, s: UserBankState, slot: number) {
  const now = await readUserPatch(link, slot);
  if (!now) return undefined;
  const changed = !samePatch(now, s.record[slot - 1]);
  const copy = `${slotLabel(slot)} before ${stamp()}.syx`;
  if (changed) await files.write(copy, encodeBank(withSlot(emptyBank(), slot, now)));
  return { state: afterRead(s, slot, now), changed };
}

// What the steps below work with: the folder, the JV, and the state as it is now.
interface Ctx {
  files: Files;
  link: JvLink;
  now: () => UserBankState | undefined;
  set: (s: UserBankState) => void;
}

export interface Outcome {
  ok: boolean;
  message: string;
}

const reason = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Reads all 128 slots. The first time, that is the original; after that it brings the record up to date and is kept
// as a dated copy. Resolves to null, or to what went wrong.
async function backupBank(ctx: Ctx | undefined, onProgress: (done: number) => void): Promise<string | null> {
  if (!ctx) return "Backups need the desktop app.";
  const { files, link, now, set } = ctx;
  try {
    const bank = await readUserBank(link, onProgress);
    if ("failedAt" in bank) return `The JV didn't answer for ${slotLabel(bank.failedAt)}. Nothing was kept.`;
    await files.write(now() ? `USER ${stamp()}.syx` : ORIGINAL, encodeBank(bank));
    const next = afterBackup(now(), bank);
    await keep(files, next);
    set(next);
    return null;
  } catch (e) {
    return `The backup couldn't be saved: ${reason(e)}`;
  }
}

// The slot read (and kept, if it changed on the JV), written, and read back.
async function writeChecked(ctx: Ctx, s: UserBankState, slot: number, patch: Patch): Promise<Outcome> {
  const { files, link, set } = ctx;
  const before = await noteSlotNow(files, link, s, slot);
  if (!before) return { ok: false, message: `The JV didn't answer for ${slotLabel(slot)}. Nothing was written.` };
  if (!(await writeUserPatch(link, slot, patch))) {
    set(before.state);
    const message = `${slotLabel(slot)} didn't read back as written: it may be half-written. Write it again.`;
    return { ok: false, message };
  }
  const next = afterWrite(before.state, slot, patch);
  await keep(files, next);
  set(next);
  const kept = before.changed ? " What was there had changed on the JV: a copy is in the backups folder." : "";
  return { ok: true, message: `Written to ${slotLabel(slot)}.${kept}` };
}

// Writes `patch` to the slot. Resolves to what to tell the user; `ok` is false if the JV doesn't hold it afterwards.
async function writeSlot(ctx: Ctx | undefined, slot: number, patch: Patch): Promise<Outcome> {
  const s = ctx?.now();
  if (!ctx || !s) return { ok: false, message: "Back up the USER bank first." };
  return writeChecked(ctx, s, slot, patch).catch((e: unknown) => ({ ok: false, message: `The write failed: ${reason(e)}` }));
}

// The first backup's patch back in the slot.
async function restoreSlot(ctx: Ctx | undefined, slot: number): Promise<Outcome> {
  const original = ctx?.now()?.original[slot - 1];
  if (!original) return { ok: false, message: "There's no backup of that slot." };
  const done = await writeSlot(ctx, slot, original);
  return done.ok ? { ok: true, message: `${slotLabel(slot)} is the original again.` } : done;
}

export function useUserBank({ link, guard, offline }: UserBankOptions) {
  const files = offline ? undefined : window.jvBackups;
  const [state, setState] = useState<UserBankState>();
  const [progress, setProgress] = useState<number | null>(null); // slots read so far, while a backup runs
  const latest = useRef<UserBankState | undefined>(undefined);
  const set = useCallback((s: UserBankState) => {
    latest.current = s;
    setState(s);
  }, []);
  const ctx = useMemo<Ctx | undefined>(() => files && { files, link, now: () => latest.current, set }, [files, link, set]);

  useEffect(() => {
    if (files) void load(files).then((s) => s && set(s)).catch((e: unknown) => console.error("USER backups:", e));
  }, [files, set]);

  const backup = useCallback(() => guard(() => {
    setProgress(0);
    return backupBank(ctx, setProgress).finally(() => setProgress(null));
  }), [ctx, guard]);
  const write = useCallback((slot: number, patch: Patch) => guard(() => writeSlot(ctx, slot, patch)), [ctx, guard]);
  const restore = useCallback((slot: number) => guard(() => restoreSlot(ctx, slot)), [ctx, guard]);

  return { state, progress, available: Boolean(files), backup, write, restore, reveal: files?.reveal };
}

export type UserBank = ReturnType<typeof useUserBank>;
