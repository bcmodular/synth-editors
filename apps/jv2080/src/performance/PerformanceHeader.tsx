// Above the desk: the performance's name (it goes to the JV with it) and SEND TO JV, which sends the whole performance
// again. The performance's files are in the sidebar.

import { useState, type KeyboardEvent, type ReactNode } from "react";
import { nameFromPath } from "../core/patchSet";
import { NAME_LENGTH } from "../core/patch";
import type { Performances } from "./usePerformances";

function Name({ name, onRename }: { name: string; onRename: (name: string) => void }) {
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) {
    return (
      <button className="name name-btn" title="Rename the performance" onClick={() => setDraft(name)}>
        {name || "(no name)"}
      </button>
    );
  }
  const done = (keep: boolean) => {
    const renamed = draft.trim();
    const changed = renamed !== "" && renamed !== name;
    if (keep && changed) onRename(renamed);
    setDraft(null);
  };
  const onKey = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter") done(true);
    if (e.key === "Escape") done(false);
  };
  return (
    <input className="name name-edit" autoFocus value={draft} maxLength={NAME_LENGTH} spellCheck={false}
      aria-label="Performance name" onChange={(e) => setDraft(e.target.value.replace(/[^\x20-\x7d]/g, ""))}
      onKeyDown={onKey} onBlur={() => done(true)} />
  );
}

export function PerformanceHeader({ performances: s, help }: { performances: Performances; help: ReactNode }) {
  return (
    <div className="pf-head">
      <Name name={s.perf.name} onRename={(name) => s.update((p) => ({ ...p, name }), "rename")} />
      <span className="pf-file-name" title={s.path ?? undefined}>
        {s.path ? nameFromPath(s.path) : "unsaved"}{s.dirty ? " ●" : ""}
      </span>
      <button className="btn" disabled={!s.inMode} title="Send the whole performance to the JV again" onClick={s.resend}>
        SEND TO JV
      </button>
      {help}
      <span className="pf-note">
        {s.inMode ? "The JV is in Performance mode. Parts 6–9 play on channels 6–9, the drums on 10."
          : "Kept in the editor. The JV's own performances aren't changed."}
      </span>
    </div>
  );
}
