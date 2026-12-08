// Above the desk: which performance (they are kept by the editor, not in the JV's memory), its name, and making,
// copying and deleting one. SEND TO JV sends the whole performance again.

import { useState, type KeyboardEvent } from "react";
import { NAME_LENGTH } from "../core/patch";
import { confirmed, useDialog } from "../ui/dialogs";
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

export function PerformanceHeader({ performances: s }: { performances: Performances }) {
  const ask = useDialog();
  const remove = async () => {
    const note = "The performance is removed from the editor. The JV's memory isn't touched.";
    if (await confirmed(ask, `Delete ${s.perf.name}?`, note, "DELETE")) s.remove();
  };
  return (
    <div className="pf-head">
      <label className="port">
        PERFORMANCE
        <select className="pick" aria-label="Performance" value={s.at} onChange={(e) => s.choose(Number(e.target.value))}>
          {s.list.map((p, i) => <option key={i} value={i}>{p.name}</option>)}
        </select>
      </label>
      <Name name={s.perf.name} onRename={(name) => s.update((p) => ({ ...p, name }))} />
      <button className="btn" onClick={() => s.add()}>NEW</button>
      <button className="btn" onClick={() => s.add(s.perf)}>DUPLICATE</button>
      <button className="btn" disabled={s.list.length < 2} onClick={() => void remove()}>DELETE</button>
      <button className="btn" disabled={!s.inMode} title="Send the whole performance to the JV again" onClick={s.resend}>
        SEND TO JV
      </button>
      <span className="pf-note">
        {s.inMode ? "The JV is in Performance mode. Parts 6–9 play on channels 6–9, the drums on 10."
          : "Kept in the editor. The JV's own performances aren't changed."}
      </span>
    </div>
  );
}
