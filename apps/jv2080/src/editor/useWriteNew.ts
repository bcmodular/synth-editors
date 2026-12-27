// Write a new library file, asking for its name and folder (starting at the folder selected in the library), and
// before replacing one with the same name. Shared by the set, patch and performance "Save as".

import { useCallback } from "react";
import { confirmed, useDialog } from "@synth-editors/ui";
import { joinPath } from "@synth-editors/ui";

const isExists = (e: unknown) => (e instanceof Error ? e.message : String(e)).includes("EXISTS:");

type Ask = ReturnType<typeof useDialog>;

// The file written, or not if it exists and the user would rather it wasn't replaced.
async function writeOrReplace(files: NonNullable<Window["jvFiles"]>, ask: Ask, path: string, data: Uint8Array | string) {
  try {
    await files.write(path, data);
  } catch (e) {
    if (!isExists(e)) throw e;
    if (!(await confirmed(ask, "File exists", `Replace ${path}?`))) return false;
    await files.write(path, data, true);
  }
  return true;
}

// The name and folder chosen, as a path in the library ("" for the library folder itself); null if cancelled.
async function askWhere(ask: Ask, what: { title: string; initial: string; ext: string }, where: { folder: string; folders: string[] }) {
  const { title, initial, ext } = what;
  const r = await ask({
    title,
    input: initial,
    choice: {
      label: "FOLDER",
      options: where.folders.map((f) => ({ value: f, label: `/${f}` })),
      value: where.folders.includes(where.folder) ? where.folder : "",
    },
    buttons: ["SAVE"],
  });
  const name = r?.value;
  return name ? joinPath(r.choice, name.endsWith(ext) ? name : name + ext) : null;
}

// folders: every folder in the library, "" for the library folder itself.
export function useWriteNew(folder: string, folders: string[]) {
  const ask = useDialog();
  const files = window.jvFiles;
  return useCallback(
    async (title: string, initial: string, ext: string, data: Uint8Array | string): Promise<string | null> => {
      if (!files) return null;
      const path = await askWhere(ask, { title, initial, ext }, { folder, folders });
      return path && (await writeOrReplace(files, ask, path, data)) ? path : null;
    },
    [ask, files, folder, folders],
  );
}

export type WriteNew = ReturnType<typeof useWriteNew>;
