// Patch library: the library folder (packages/ui) with this app's files. Every .syx is parsed up front so invalid
// files can be flagged.
import { useLibraryFolder, type LibraryFolder } from "@synth-editors/ui";
import type { Patch } from "../core/patch";
import { patchFromBytes } from "../core/patchSet";

const ROOT_KEY = "jv2080.libraryRoot";

export interface LibEntry {
  kind: "dir" | "patch" | "set" | "performance";
  name: string;
  path: string;
  children?: LibEntry[];
  patch?: Patch; // valid patches
  error?: string; // patches that don't parse
  created?: number; // files: ms since the epoch
  modified?: number;
}

function parse(nodes: JvLibraryNode[]): LibEntry[] {
  return nodes.map((n) => {
    if (n.kind === "dir") return { kind: n.kind, name: n.name, path: n.path, children: parse(n.children ?? []) };
    const file = { kind: n.kind, name: n.name, path: n.path, created: n.created, modified: n.modified };
    if (n.kind !== "patch") return file;
    try {
      return { ...file, patch: patchFromBytes(n.data ?? []) };
    } catch (e) {
      return { ...file, error: e instanceof Error ? e.message : String(e) };
    }
  });
}

export const useLibrary = (): Library => useLibraryFolder(window.jvFiles, ROOT_KEY, parse);

export type Library = LibraryFolder<LibEntry>;
