// Patch library: the sidebar's browser, packages/ui's with the JV-2080's kinds of file.
//   patches: double-click to load into the editor (not the set) · hold ▶ to audition · drag onto a slot
//   sets and performances: double-click to open
import { fileKey, LibraryBrowser as Browser } from "@synth-editors/ui";
import { nameFromPath } from "../core/patchSet";
import { Section } from "../ui/controls";
import { MOVE_DRAG_TYPE, PATCH_DRAG_TYPE } from "./dragTypes";
import type { LibEntry, Library } from "./useLibrary";
import type { JvSession as Session } from "./useJvSession";
import type { SetActions } from "./useSetActions";

const DRAG_TYPES = { move: MOVE_DRAG_TYPE, patch: PATCH_DRAG_TYPE };
const isPlayable = (e: LibEntry) => e.kind === "patch" && Boolean(e.patch);

export function LibraryBrowser(p: {
  library: Library;
  session: Session;
  actions: SetActions;
  folder: string;
  onFolder: (dir: string) => void;
  onError: (msg: string) => void;
  onOpenPerformance: (path: string) => void;
  // On the Performance tab a patch's double-click puts it on the selected part instead of in the editor, and patches
  // have no ▶: the JV isn't playing the editor's patch there.
  onPatch?: (e: LibEntry) => void;
}) {
  const s = p.session;
  const load = p.onPatch ?? ((e: LibEntry) => e.patch && s.load(e.patch, nameFromPath(e.name)));
  const loadLabel = p.onPatch ? "Use on the selected part" : "Load into editor";
  const audition = { start: (e: LibEntry) => s.preview(e.patch!, fileKey(e.path), nameFromPath(e.name)), end: s.endPreview };
  return (
    <Browser<LibEntry>
      library={p.library}
      files={window.jvFiles}
      rememberFile={s.rememberFile}
      kinds={{
        set: { icon: "▦", tag: "SET", item: (e) => ({ label: "Open set", onClick: () => p.actions.openSet(e.path) }) },
        performance: { icon: "▤", tag: "PERF",
          item: (e) => ({ label: "Open performance", onClick: () => p.onOpenPerformance(e.path) }) },
        patch: { icon: "♪", item: (e) => ({ label: loadLabel, onClick: () => load(e), disabled: !e.patch }) },
      }}
      playable={isPlayable}
      audition={p.onPatch ? undefined : audition}
      previewKey={s.previewKey}
      dragTypes={DRAG_TYPES}
      device="JV-2080"
      empty="This folder has no .syx patches, sets or performances yet."
      Section={Section}
      folder={p.folder}
      onFolder={p.onFolder}
      onError={p.onError}
    />
  );
}
