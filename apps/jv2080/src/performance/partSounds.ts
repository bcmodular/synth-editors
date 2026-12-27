// A library patch or a set slot as a part's sound, and the patch a sound came from, found again.

import { patchName, type Patch } from "../core/patch";
import { samePatch } from "../core/userBank";
import { nameFromPath, type Slots } from "../core/patchSet";
import type { PartSound, PartSource } from "../core/performance";
import { walk } from "@synth-editors/ui";
import type { LibEntry } from "../editor/useLibrary";

const NAME_MAX = 12;

export const fileSound = (path: string, patch: Patch): PartSound => ({
  kind: "patch", name: nameFromPath(path).slice(0, NAME_MAX), patch, source: { kind: "file", path },
});

export const slotSound = (setPath: string | null, slot: number, name: string, patch: Patch): PartSound => ({
  kind: "patch", name: (name || patchName(patch)).slice(0, NAME_MAX), patch, source: { kind: "set", path: setPath, slot },
});

export interface OpenSet {
  path: string | null;
  slots: Slots;
}

// The patch a part's copy came from, as the library or the open set holds it now; undefined if it has gone.
export function sourcePatch(source: PartSource | undefined, tree: LibEntry[], set: OpenSet): Patch | undefined {
  if (source?.kind === "file") return Array.from(walk(tree)).find((e) => e.path === source.path)?.patch;
  if (source?.kind === "set" && source.path === set.path) return set.slots[source.slot]?.patch;
  return undefined;
}

// The newer patch the strip offers to take over, if its source's differs from the copy.
export function updateFor(sound: PartSound, tree: LibEntry[], set: OpenSet): Patch | undefined {
  if (sound.kind !== "patch") return undefined;
  const now = sourcePatch(sound.source, tree, set);
  return now && !samePatch(now, sound.patch) ? now : undefined;
}
