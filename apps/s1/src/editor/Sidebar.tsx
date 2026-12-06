// The left sidebar: the pattern being shown, the 64 patterns (8 × 8, two rows per bank, as on the Launchpad) and the
// library of backups.
import { patternName, PATTERNS } from "../core/prm";
import { counts, currentTone, editedSinceBackup, type Session } from "../core/session";
import type { Library } from "../link/useLibrary";
import type { Editing } from "./useEditing";

// One colour per bank, from the TB-3's slot row colours (apps/tb3/src/editor/slotColours.ts).
const BANK_COLOURS = ["#4cc9f0", "#6f8cff", "#b483ff", "#ff72c4"];

function PatternBlock({ session, editing }: { session: Session; editing: Editing }) {
  const c = counts(currentTone(session));
  const name = session.current === null ? "?" : patternName(session.current);
  return (
    <section className="sec">
      <header><h2>PATTERN</h2></header>
      <div className="row baseline">
        <span className="big" data-testid="pattern">{name}</span>
        <span className="lbl push">{session.current === null ? "change pattern on the S-1, or choose one" : "PLAYING"}</span>
      </div>
      <div className="counts" data-testid="counts">
        <div><span className="lbl">LIVE</span><b data-count="live">{c.live}</b></div>
        <div><span className="lbl">BACKUP</span><b data-count="backup">{c.backup}</b></div>
        <div><span className="lbl">?</span><b data-count="unknown" className="dim">{c.unknown}</b></div>
      </div>
      <span className="note">
        {session.backupName ? `Backup: ${session.backupName}. ` : "No backup in use. "}
        LIVE = heard from or sent to the S-1 since it was switched on.
      </span>
      <div className="row actions">
        <button className="btn" disabled={!editing.canUndo} onClick={editing.undo} title="Undo (⌘Z)">UNDO</button>
        <button className="btn" disabled={!editing.canRedo} onClick={editing.redo} title="Redo (⇧⌘Z)">REDO</button>
        <button className="btn push" onClick={editing.sendAll}
          title="Send every known value that has a CC, so the S-1 matches what's shown">SEND ALL</button>
      </div>
    </section>
  );
}

function PatternGrid({ session, onSelect }: { session: Session; onSelect: (i: number) => void }) {
  return (
    <section className="sec">
      <header><h2>PATTERNS</h2></header>
      <div className="slotgrid">
        {Array.from({ length: PATTERNS }, (_, i) => {
          const cls = [
            "slot",
            i === session.current ? "active" : session.backup[i] ? "filled" : "nobk",
            editedSinceBackup(session, i) ? "modified" : "",
          ];
          return (
            <button key={i} className={cls.join(" ")} style={{ ["--row" as string]: BANK_COLOURS[Math.floor(i / 16)] }}
              onClick={() => onSelect(i)} title={`Pattern ${patternName(i)}`}>
              {patternName(i)}
            </button>
          );
        })}
      </div>
      <span className="note">Click: the S-1 changes pattern (at the end of the current one while playing). Corner: edited on the S-1 since the backup; dashed: not in the backup.</span>
    </section>
  );
}

function BackupList({ library }: { library: Library }) {
  const { backups, inUse } = library;
  return (
    <div className="tree" data-testid="backups">
      {backups.map((b) => (
        <button key={b.path} className={`librow ${b === inUse ? "sel" : ""}`} onClick={() => library.choose(b.path)} title={b.path}>
          <span>{b.path}</span>
          <span className="d">{b.files.length === 64 ? "" : `${b.files.length} patterns`}{b === inUse ? " · IN USE" : ""}</span>
        </button>
      ))}
      {root(library) && !backups.length && <span className="note">No backups in this folder yet. IMPORT copies one from the S-1.</span>}
    </div>
  );
}

function LibraryBlock({ library }: { library: Library }) {
  const { changes } = library;
  return (
    <section className="sec grow">
      <header><h2>BACKUPS</h2><div className="extra"><button className="btn" onClick={library.chooseRoot}>FOLDER…</button></div></header>
      <span className="note path" title={library.root}>{library.root || "No folder chosen: backups are kept in a folder of your choice."}</span>
      {library.error && <span className="note err">{library.error}</span>}
      <BackupList library={library} />
      {changes && <span className="note" data-testid="changes">Since {changes.against}: {changes.sound} patterns' sound and {changes.sequence} sequences changed.</span>}
      {library.loaded?.bad ? <span className="note err">{library.loaded.bad} files in this backup couldn't be read.</span> : null}
    </section>
  );
}

const root = (l: Library) => Boolean(l.root);

interface SidebarProps {
  session: Session;
  library: Library;
  editing: Editing;
  onSelect: (i: number) => void;
}

export function Sidebar({ session, library, editing, onSelect }: SidebarProps) {
  return (
    <aside className="side">
      <PatternBlock session={session} editing={editing} />
      <PatternGrid session={session} onSelect={onSelect} />
      <LibraryBlock library={library} />
    </aside>
  );
}
