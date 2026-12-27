// The patch library's browser: a sidebar section with the library folder's tree.
//   folders: click to select (the default folder for saves) · triangle or double-click to open · drop files and folders on them to move
//   patches: double-click to load (what that means is the app's) · hold ▶ to audition · drag onto a slot ·
//            right-click for load / rename / trash
//   other files (sets, …): double-click to open
// The app gives the folder (useLibraryFolder), its file calls, what each kind of file does, and its own Section frame;
// the styles are the app's too (.library, .libbar, .libtree, .librow, …).
import { useMemo, useRef, useState } from "react";
import type { ComponentType, DragEvent, MouseEvent as ReactMouseEvent, ReactNode } from "react";
import { ContextMenu } from "./Dialog";
import { askName, confirmed, menuAt, useDialog } from "./dialogs";
import type { MenuItem, MenuState } from "./dialogs";
import { fileStem, joinPath, parentOf } from "./libraryPaths";
import { displayName, entryTip, filterTree, moveTarget, renameTarget } from "./libraryTree";
import type { LibraryEntry, Move } from "./libraryTree";
import { REVEAL_LABEL } from "./platform";
import type { FileAction } from "./undoHistory";
import type { LibraryFiles, LibraryFolder } from "./useLibraryFolder";

// One kind of file: how its rows look, and the first item of its menu, which a double-click does too.
export interface LibraryKind<E> {
  icon: string;
  tag?: string; // a small label after the name ("SET")
  item: (e: E) => MenuItem;
}

// The key an auditioned library file goes by (the app's preview key while it plays).
export const fileKey = (path: string): string => `file:${path}`;

export interface LibraryBrowserProps<E extends LibraryEntry> {
  library: LibraryFolder<E>;
  files: LibraryFiles | undefined;
  rememberFile: (label: string, action: FileAction) => void; // renames, moves and new folders, for undo
  kinds: Record<Exclude<E["kind"], "dir">, LibraryKind<E>>;
  playable: (e: E) => boolean; // a valid patch: it can be dragged onto a slot and auditioned
  audition?: { start: (e: E) => void; end: () => void }; // patches have a ▶ to hold; none without it
  previewKey: string | null; // what is being auditioned (fileKey), to mark its row
  dragTypes: { move: string; patch: string }; // the app's own, so nothing drops into another editor
  device: string; // "TB-3", for the texts
  empty: string; // shown in a folder with nothing in it
  Section: ComponentType<{ title: ReactNode; extra?: ReactNode; className?: string; children: ReactNode }>;
  folder: string;
  onFolder: (dir: string) => void;
  onError: (msg: string) => void;
}

const ROOT = ""; // the library folder itself

// Undo and redo of a file step run against the library it was done in: if another library folder
// has been chosen since, they fail rather than touch it.
function fileAction(root: { current: string | null }, run: FileAction): FileAction {
  const at = root.current;
  const guard = (fn: () => Promise<void>) => () =>
    root.current === at ? fn() : Promise.reject(new Error("the library folder has changed"));
  return { undo: guard(run.undo), redo: guard(run.redo) };
}

// File operations on the library, reporting failures through `onError`. Renames, moves and new
// folders go into the undo history; Move to Trash doesn't (the Trash can put things back).
function useLibraryOps<E extends LibraryEntry>(p: LibraryBrowserProps<E>) {
  const ask = useDialog();
  const { files } = p;
  const root = useRef(p.library.root);
  root.current = p.library.root;
  const run = (fn: (f: LibraryFiles) => Promise<unknown>) => {
    if (!files) return;
    void fn(files).catch((e: unknown) => p.onError(e instanceof Error ? e.message : String(e)));
  };
  // Rename or move `from` to `to`, undoably.
  const renameFile = async (f: LibraryFiles, label: string, from: string, to: string) => {
    await f.rename(from, to);
    p.rememberFile(label, fileAction(root, { undo: () => f.rename(to, from), redo: () => f.rename(from, to) }));
  };
  return {
    newFolder: (dir: string) =>
      run(async (f) => {
        const name = await askName(ask, "New folder", "New folder");
        if (!name) return;
        const path = joinPath(dir, name);
        await f.mkdir(path);
        p.rememberFile(`New folder ${name}`, fileAction(root, { undo: () => f.rmdir(path), redo: () => f.mkdir(path) }));
        p.onFolder(path);
      }),
    rename: (e: LibraryEntry) =>
      run(async (f) => {
        const name = await askName(ask, `Rename ${e.kind === "dir" ? "folder" : "file"}`, displayName(e));
        if (name) await renameFile(f, `Rename ${displayName(e)}`, e.path, renameTarget(e, name));
      }),
    trash: (e: LibraryEntry) =>
      run(async (f) => {
        if (await confirmed(ask, "Move to Trash?", e.path, "MOVE TO TRASH")) await f.trash(e.path);
      }),
    move: (m: Move) => {
      const to = moveTarget(m);
      if (to) run((f) => renameFile(f, `Move ${fileStem(m.from)}`, m.from, to));
    },
    reveal: (path: string) => void files?.reveal(path),
  };
}

type Ops = ReturnType<typeof useLibraryOps>;
type DragTypes = LibraryBrowserProps<LibraryEntry>["dragTypes"];

// Folders accept moves of anything in the library. The innermost folder wins over the tree (the
// root) around it.
function useDropTargets(move: Ops["move"], moveType: string) {
  const [dropOn, setDropOn] = useState<string | null>(null);
  const dropTarget = (dir: string) => ({
    onDragOver: (e: DragEvent) => {
      if (!e.dataTransfer.types.includes(moveType)) return;
      e.preventDefault();
      e.stopPropagation();
      e.dataTransfer.dropEffect = "move";
      setDropOn(dir);
    },
    onDragLeave: () => setDropOn((d) => (d === dir ? null : d)),
    onDrop: (e: DragEvent) => {
      setDropOn(null);
      const from = e.dataTransfer.getData(moveType);
      if (!from) return;
      e.preventDefault();
      e.stopPropagation();
      move({ from, into: dir });
    },
  });
  return { dropOn, dropTarget };
}

// Everything a row needs from the browser.
interface RowCtx<E extends LibraryEntry> {
  browser: LibraryBrowserProps<E>;
  isOpen: (path: string) => boolean;
  toggle: (path: string) => void;
  folder: string;
  dropOn: string | null;
  dropTarget: ReturnType<typeof useDropTargets>["dropTarget"];
  activate: (e: E) => void; // double-click
  openMenu: (ev: ReactMouseEvent, e: E) => void;
}

const classes = (...names: (string | false | null | undefined)[]) => names.filter(Boolean).join(" ");

// Expanding is the disclosure triangle (or double-click); clicking the row picks the save folder.
function Twist(p: { open: boolean; onToggle: () => void }) {
  return (
    <span
      className="twist open-toggle"
      onClick={(ev) => {
        ev.stopPropagation();
        p.onToggle();
      }}
      onDoubleClick={(ev) => ev.stopPropagation()}
    >
      {p.open ? "▾" : "▸"}
    </span>
  );
}

// Hold to audition a patch file.
function PlayButton(p: { onStart: () => void; onEnd: () => void }) {
  return (
    <button
      className="btn mini play"
      title="Hold to audition"
      aria-label="Audition"
      onClick={(ev) => ev.stopPropagation()}
      onPointerDown={(ev) => {
        if (ev.button !== 0) return;
        ev.stopPropagation();
        p.onStart();
        window.addEventListener("pointerup", () => p.onEnd(), { once: true });
      }}
    >
      <svg className="playicon" width={8} height={9} viewBox="0 0 8 9" aria-hidden>
        <path d="M0 0 L8 4.5 L0 9 Z" />
      </svg>
    </button>
  );
}

function EntryLabel(p: { entry: LibraryEntry; kind?: LibraryKind<never> }) {
  const e = p.entry;
  return (
    <>
      {p.kind && <span className="icon">{p.kind.icon}</span>}
      <span className="name">{displayName(e)}</span>
      {p.kind?.tag && <span className="tag">{p.kind.tag}</span>}
      {e.error && <span className="tag bad">INVALID</span>}
    </>
  );
}

// How a kind of file looks and what it does; nothing for a folder.
const kindOf = <E extends LibraryEntry>(p: LibraryBrowserProps<E>, e: E): LibraryKind<E> | undefined =>
  e.kind === "dir" ? undefined : (p.kinds as Record<string, LibraryKind<E>>)[e.kind];

const rowClass = <E extends LibraryEntry>(e: E, ctx: RowCtx<E>) =>
  classes(
    "librow",
    e.kind,
    e.error && "bad",
    e.kind === "dir" && ctx.folder === e.path && "current",
    ctx.dropOn === e.path && "drop",
    ctx.browser.previewKey === fileKey(e.path) && "preview",
  );

// Anything can move to another folder; valid patches can also be dropped on a slot.
function startDrag(ev: DragEvent, path: string, playable: boolean, types: DragTypes) {
  ev.dataTransfer.setData(types.move, path);
  if (playable) ev.dataTransfer.setData(types.patch, path);
  ev.dataTransfer.effectAllowed = "copyMove";
}

// Folders: the disclosure triangle and drops. Files: an empty gutter.
function folderParts<E extends LibraryEntry>(e: E, ctx: RowCtx<E>) {
  if (e.kind !== "dir") return { open: false, twist: <span className="twist" />, drop: {} };
  const open = ctx.isOpen(e.path);
  return {
    open,
    twist: <Twist open={open} onToggle={() => ctx.toggle(e.path)} />,
    drop: ctx.dropTarget(e.path),
  };
}

function LibRow<E extends LibraryEntry>(p: { entry: E; depth: number; ctx: RowCtx<E> }) {
  const { entry: e, ctx } = p;
  const b = ctx.browser;
  const { open, twist, drop } = folderParts(e, ctx);
  const playable = b.playable(e);
  const audition = playable ? b.audition : undefined;
  return (
    <div>
      <div
        className={rowClass(e, ctx)}
        style={{ paddingLeft: 8 + p.depth * 16 }}
        draggable
        onDragStart={(ev) => startDrag(ev, e.path, playable, b.dragTypes)}
        onClick={() => b.onFolder(e.kind === "dir" ? e.path : parentOf(e.path))}
        onDoubleClick={() => ctx.activate(e)}
        onContextMenu={(ev) => ctx.openMenu(ev, e)}
        {...drop}
        title={entryTip(e, b.device)}
      >
        {twist}
        <EntryLabel entry={e} kind={kindOf(b, e)} />
        {audition && <PlayButton onStart={() => audition.start(e)} onEnd={audition.end} />}
      </div>
      {open && (e.children as E[] | undefined)?.map((c) => <LibRow key={c.path} entry={c} depth={p.depth + 1} ctx={ctx} />)}
    </div>
  );
}

// What shows in place of the tree when there is none.
function libraryStatus(lib: LibraryFolder<unknown>, device: string): { text: string; err?: boolean } | null {
  if (!lib.available) return { text: "The patch library needs the desktop app." };
  if (lib.error) return { text: lib.error, err: true };
  if (!lib.root) return { text: `Choose a folder of ${device} .syx patches to start.` };
  return null;
}

function useCollapsed() {
  const [collapsed, setCollapsed] = useState<Set<string>>(() => new Set());
  const toggle = (path: string) =>
    setCollapsed((c) => {
      const n = new Set(c);
      if (!n.delete(path)) n.add(path);
      return n;
    });
  return { collapsed, toggle };
}

// What an entry's menu holds and what a double-click on it does. The first item and the double-click depend on the
// kind of entry: a folder opens or closes, a file does what its kind says.
function entryActions<E extends LibraryEntry>(p: LibraryBrowserProps<E>, ops: Ops, toggle: (path: string) => void) {
  const firstItem = (e: E): MenuItem =>
    kindOf(p, e)?.item(e) ?? { label: "New folder…", onClick: () => ops.newFolder(e.path) };
  const menuItems = (e: E): MenuItem[] => [
    firstItem(e),
    { label: "Rename…", onClick: () => ops.rename(e) },
    { label: "Move to Trash", onClick: () => ops.trash(e) },
    { label: REVEAL_LABEL, onClick: () => ops.reveal(e.path) },
  ];
  const activate = (e: E) => {
    const item = kindOf(p, e)?.item(e);
    if (!item) toggle(e.path);
    else if (!item.disabled) item.onClick();
  };
  return { menuItems, activate };
}

export function LibraryBrowser<E extends LibraryEntry>(p: LibraryBrowserProps<E>) {
  const { library: lib, Section } = p;
  const ops = useLibraryOps(p);
  const [query, setQuery] = useState("");
  const { collapsed, toggle } = useCollapsed();
  const [menu, setMenu] = useState<MenuState | null>(null);
  const { dropOn, dropTarget } = useDropTargets(ops.move, p.dragTypes.move);
  const q = query.trim().toLowerCase();
  const tree = useMemo(() => (q ? filterTree(lib.tree, q) : lib.tree), [lib.tree, q]);

  const { menuItems, activate } = entryActions(p, ops, toggle);

  const ctx: RowCtx<E> = {
    browser: p,
    isOpen: (path) => Boolean(q) || !collapsed.has(path),
    toggle,
    folder: p.folder,
    dropOn,
    dropTarget,
    activate,
    openMenu: (ev, e) => setMenu(menuAt(ev, menuItems(e))),
  };
  const rootMenu = (ev: ReactMouseEvent) =>
    setMenu(
      menuAt(ev, [
        { label: "New folder…", onClick: () => ops.newFolder(ROOT) },
        { label: REVEAL_LABEL, onClick: () => ops.reveal(ROOT) },
      ]),
    );
  const status = libraryStatus(lib, p.device);
  const chooseLabel = lib.root ? "CHANGE…" : "CHOOSE…";

  return (
    <Section
      title="LIBRARY"
      className="library"
      extra={
        <button className="btn" disabled={!lib.available} onClick={() => void lib.choose()}>
          {chooseLabel}
        </button>
      }
    >
      <div className="libbar">
        <input
          className="search"
          placeholder="Search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          spellCheck={false}
        />
        <button className="btn mini" disabled={!lib.root} onClick={() => ops.newFolder(p.folder)}>
          + SUB-FOLDER
        </button>
      </div>
      <div className={classes("libtree", dropOn === ROOT && "drop")} {...dropTarget(ROOT)}>
        {status ? (
          <p className={classes("status", status.err && "err")}>{status.text}</p>
        ) : (
          <LibraryTree root={lib.root!} tree={tree} empty={q ? "Nothing matches." : p.empty} ctx={ctx} onRootMenu={rootMenu} />
        )}
      </div>
      <ContextMenu menu={menu} onClose={() => setMenu(null)} />
    </Section>
  );
}

// The library folder itself at the top of the tree (a save folder and a drop target like any
// other), then its contents.
function LibraryTree<E extends LibraryEntry>(p: {
  root: string;
  tree: E[];
  empty: string;
  ctx: RowCtx<E>;
  onRootMenu: (ev: ReactMouseEvent) => void;
}) {
  const { ctx } = p;
  const open = ctx.isOpen(ROOT);
  return (
    <>
      <div
        className={classes("librow dir root", ctx.folder === ROOT && "current", ctx.dropOn === ROOT && "drop")}
        style={{ paddingLeft: 8 }}
        title={p.root}
        onClick={() => ctx.browser.onFolder(ROOT)}
        onDoubleClick={() => ctx.toggle(ROOT)}
        onContextMenu={p.onRootMenu}
        {...ctx.dropTarget(ROOT)}
      >
        <Twist open={open} onToggle={() => ctx.toggle(ROOT)} />
        <span className="name">{p.root.split("/").pop()}</span>
      </div>
      {open && p.tree.map((e) => <LibRow key={e.path} entry={e} depth={1} ctx={ctx} />)}
      {open && !p.tree.length && <p className="status">{p.empty}</p>}
    </>
  );
}
