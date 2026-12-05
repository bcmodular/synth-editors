// The library of S-1 backups (main.cjs finds them: folders of pattern files) and the S-1's drive. One backup is
// "in use": the newest, unless another is chosen. Its patterns are parsed here for the session.

import { useCallback, useEffect, useState } from "react";
import { fileName, parsePrm, patternChanges, PATTERNS, type Pattern } from "../core/prm";
import { useStored } from "./stored";

const files = () => window.s1Files;

export interface LoadedBackup {
  path: string;
  name: string;
  patterns: (Pattern | null)[]; // null: no file, or one that didn't parse
  texts: Record<string, string>;
  bad: number; // files that didn't parse
}

export interface BackupChanges {
  against: string; // the older backup's name
  sound: number; // patterns whose sound changed
  sequence: number; // patterns whose sequence changed
}

async function loadBackupFolder(b: BackupFolder): Promise<LoadedBackup> {
  const texts = await files()!.readBackup(b.path);
  let bad = 0;
  const patterns = Array.from({ length: PATTERNS }, (_, i) => {
    const text = texts[fileName(i)];
    if (text === undefined) return null;
    try {
      return parsePrm(text);
    } catch {
      bad++;
      return null;
    }
  });
  return { path: b.path, name: b.name, patterns, texts, bad };
}

function countChanges(older: Record<string, string>, newer: Record<string, string>) {
  let sound = 0;
  let sequence = 0;
  for (let i = 0; i < PATTERNS; i++) {
    const c = patternChanges(older[fileName(i)] ?? "", newer[fileName(i)] ?? "");
    if (c.sound) sound++;
    if (c.sequence) sequence++;
  }
  return { sound, sequence };
}

// Newest first: by folder name (imports are named by date and time), then by modification time.
const newestFirst = (a: BackupFolder, b: BackupFolder) =>
  b.name.localeCompare(a.name, undefined, { numeric: true }) || b.modified - a.modified;

function useBackupList(root: string) {
  const [backups, setBackups] = useState<BackupFolder[]>([]);
  const [error, setError] = useState<string>();
  const refresh = useCallback(async () => {
    if (!files() || !root) return setBackups([]);
    try {
      await files()!.open(root);
      setBackups((await files()!.backups()).sort(newestFirst));
      setError(undefined);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setBackups([]);
    }
  }, [root]);
  useEffect(() => {
    void refresh();
    return files()?.onChanged(() => void refresh());
  }, [refresh]);
  return { backups, error, refresh };
}

function useDrive() {
  const [drive, setDrive] = useState<DriveState | null>(null);
  useEffect(() => {
    void files()?.driveState().then(setDrive);
    return files()?.onDrive(setDrive);
  }, []);
  return drive;
}

export function useLibrary() {
  const [root, setRoot] = useStored("s1.libraryRoot", "");
  const [chosen, setChosen] = useStored("s1.backup", "");
  const { backups, error, refresh } = useBackupList(root);
  const drive = useDrive();
  const [loaded, setLoaded] = useState<LoadedBackup | null>(null);
  const [changes, setChanges] = useState<BackupChanges | null>(null);
  const [busy, setBusy] = useState<string>();

  const inUse = backups.find((b) => b.path === chosen) ?? backups[0];

  useEffect(() => {
    if (!inUse) return setLoaded(null);
    let live = true;
    void (async () => {
      const b = await loadBackupFolder(inUse);
      if (!live) return;
      setLoaded(b);
      const older = backups[backups.indexOf(inUse) + 1];
      setChanges(older ? { against: older.name, ...countChanges((await loadBackupFolder(older)).texts, b.texts) } : null);
    })();
    return () => {
      live = false;
    };
  }, [inUse?.path, inUse?.modified]); // backups is read, not watched: the list changing alone needs no reload

  const chooseRoot = useCallback(async () => {
    const dir = await files()?.choose();
    if (dir) setRoot(dir);
  }, [setRoot]);

  const importBackup = useCallback(async () => {
    setBusy("Importing…");
    try {
      const path = await files()!.importBackup();
      setChosen(path);
      await refresh();
    } finally {
      setBusy(undefined);
    }
  }, [refresh, setChosen]);

  const eject = useCallback(async () => {
    setBusy("Ejecting…");
    try {
      await files()!.eject();
    } finally {
      setBusy(undefined);
    }
  }, []);

  return { root, chooseRoot, backups, error, inUse, choose: setChosen, loaded, changes, drive, importBackup, eject, busy };
}

export type Library = ReturnType<typeof useLibrary>;
