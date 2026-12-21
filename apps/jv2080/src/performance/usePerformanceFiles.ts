// The performance's files in the library (.jvperf), kept as sets are: SAVE writes the open one, SAVE AS… asks for a
// name and folder, and opening or starting another with unsaved changes asks Save / Discard / Cancel first.

import { useCallback } from "react";
import { nameFromPath } from "../core/patchSet";
import { PERFORMANCE_EXT, performanceFromJson, performanceToJson } from "../core/performanceFile";
import type { WriteNew } from "../editor/useWriteNew";
import { useDialog } from "@synth-editors/ui";
import type { Performances } from "./usePerformances";

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

// Saving the open performance: where it is already, or asking where.
function useSaves({ perf, path, markSaved }: Performances, writeNew: WriteNew) {
  const files = window.jvFiles;
  const saveAs = useCallback(async () => {
    const saved = await writeNew("Save performance as", path ? nameFromPath(path) : perf.name.trim(), PERFORMANCE_EXT,
      performanceToJson(perf));
    if (saved) markSaved(saved, perf);
    return Boolean(saved);
  }, [markSaved, path, perf, writeNew]);
  const save = useCallback(async () => {
    if (!files || !path) return saveAs();
    await files.write(path, performanceToJson(perf), true);
    markSaved(path, perf);
    return true;
  }, [files, markSaved, path, perf, saveAs]);
  return { save, saveAs };
}

// Before replacing the performance: Save / Discard / Cancel when it has unsaved changes.
function useOkToLeave(dirty: boolean, save: () => Promise<boolean>) {
  const ask = useDialog();
  return useCallback(async () => {
    if (!dirty) return true;
    const r = await ask({
      title: "Unsaved performance",
      message: "The performance has unsaved changes.",
      buttons: ["SAVE", "DISCARD"],
    });
    return r?.button === "SAVE" ? save() : r?.button === "DISCARD";
  }, [ask, dirty, save]);
}

// Errors go to the toast.
const reporting = (onError: (msg: string) => void) =>
  <A extends unknown[]>(fn: (...a: A) => Promise<unknown>) => (...a: A) => {
    fn(...a).catch((e: unknown) => onError(message(e)));
  };

export function usePerformanceFiles(performances: Performances, writeNew: WriteNew, onError: (msg: string) => void) {
  const { save, saveAs } = useSaves(performances, writeNew);
  const okToLeave = useOkToLeave(performances.dirty, save);

  const open = useCallback(async (file: string) => {
    if (!window.jvFiles || !(await okToLeave())) return;
    const opened = performanceFromJson(new TextDecoder().decode(await window.jvFiles.read(file)));
    if (!opened) throw new Error(`${file} isn't a JV-2080 performance.`);
    performances.open(opened, file);
  }, [okToLeave, performances]);

  const startNew = useCallback(async () => {
    if (await okToLeave()) performances.startNew();
  }, [okToLeave, performances]);

  const guard = reporting(onError);
  return { save: guard(save), saveAs: guard(saveAs), open: guard(open), startNew: guard(startNew) };
}

export type PerformanceFiles = ReturnType<typeof usePerformanceFiles>;
