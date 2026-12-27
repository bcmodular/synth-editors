// Pure helpers for the library browser: search, hover text, moves and renames.

import { fileStem, joinPath, parentOf } from "./libraryPaths";

// An entry in the library's tree, as the browser needs it. Each app's entries add what a file holds (its patch).
export interface LibraryEntry {
  kind: string; // "dir" for a folder; the app names its kinds of file
  name: string; // file or folder name, with extension
  path: string; // relative to the library root, "/"-separated
  children?: LibraryEntry[]; // folders
  error?: string; // files that don't parse
  created?: number; // files: ms since the epoch
  modified?: number;
}

// Every entry in the tree, depth first.
export function* walk<E extends LibraryEntry>(entries: E[]): Generator<E> {
  for (const e of entries) {
    yield e;
    if (e.children) yield* walk(e.children as E[]);
  }
}

const when = (ms: number | undefined) =>
  ms ? new Date(ms).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "–";

// Hover text: the path, why a file is no patch for `device` ("TB-3"), and for files when they were created and last
// changed.
export const entryTip = (e: LibraryEntry, device: string): string =>
  [
    e.path,
    e.error && `Not a ${device} patch: ${e.error}`,
    e.kind !== "dir" && `Created ${when(e.created)}\nModified ${when(e.modified)}`,
  ]
    .filter(Boolean)
    .join("\n");

// Entries whose name matches `q` (lower case), plus the folders leading to them.
export function filterTree<E extends LibraryEntry>(entries: E[], q: string): E[] {
  const out: E[] = [];
  for (const e of entries) {
    const kids = e.children ? filterTree(e.children as E[], q) : [];
    if (kids.length || e.name.toLowerCase().includes(q)) out.push(e.children ? { ...e, children: kids } : e);
  }
  return out;
}

export interface Move {
  from: string; // library path of what moves
  into: string; // folder it moves into
}

// Where a move puts the entry; null when that is no move (already there, or into itself).
export function moveTarget({ from, into }: Move): string | null {
  const intoItself = into === from || into.startsWith(`${from}/`);
  if (intoItself || parentOf(from) === into) return null;
  return joinPath(into, from.split("/").pop()!);
}

// The name shown and edited: files without their extension.
export const displayName = (e: LibraryEntry): string => (e.kind === "dir" ? e.name : fileStem(e.name));

// Renaming keeps a file's extension whether or not the new name repeats it.
export function renameTarget(e: LibraryEntry, name: string): string {
  const ext = e.kind === "dir" ? "" : e.name.slice(e.name.lastIndexOf("."));
  return joinPath(parentOf(e.path), name.endsWith(ext) ? name : name + ext);
}
