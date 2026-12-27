// Patch library: the sidebar under PATCHES and MORPH, packages/ui's browser with the TB-3's kinds of file.
//   patches: double-click to load into the editor (not the set) · hold ▶ to audition · drag onto a slot
//   sets: double-click to open
import { fileKey, LibraryBrowser as Browser } from "@synth-editors/ui";
import { nameFromPath } from "../core/patchSet";
import { Section } from "../ui/controls";
import { MOVE_DRAG_TYPE, PATCH_DRAG_TYPE } from "./dragTypes";
import type { LibEntry, Library } from "./useLibrary";
import type { Session } from "./useSession";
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
}) {
  const s = p.session;
  const load = (e: LibEntry) => e.patch && s.load(e.patch, nameFromPath(e.name));
  return (
    <Browser<LibEntry>
      library={p.library}
      files={window.tb3Files}
      rememberFile={s.rememberFile}
      kinds={{
        set: { icon: "▦", tag: "SET", item: (e) => ({ label: "Open set", onClick: () => p.actions.openSet(e.path) }) },
        patch: { icon: "♪", item: (e) => ({ label: "Load into editor", onClick: () => load(e), disabled: !e.patch }) },
      }}
      playable={isPlayable}
      audition={{ start: (e) => s.preview(e.patch!, fileKey(e.path), nameFromPath(e.name)), end: s.endPreview }}
      previewKey={s.previewKey}
      dragTypes={DRAG_TYPES}
      device="TB-3"
      empty="This folder has no .syx patches or sets yet."
      Section={Section}
      folder={p.folder}
      onFolder={p.onFolder}
      onError={p.onError}
    />
  );
}
