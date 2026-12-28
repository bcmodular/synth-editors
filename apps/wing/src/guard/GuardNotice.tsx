// The routing guard's notice, above the tabs: what has moved from the rig file's routing, with a button to put it
// back. Nothing shows while the desk matches.

import { RESTORE_LIMIT } from "../core/routingGuard";
import { ChangeList } from "../setup/SetupPanel";
import type { Guard } from "./useGuard";

export function GuardNotice({ guard }: { guard: Guard }) {
  const n = guard.drift.length;
  if (!n && !guard.failure) return null;
  const few = n <= RESTORE_LIMIT;
  return (
    <section className="panel guard" role="status">
      {n > 0 && (
        <>
          <header>
            <h1>{n === 1 ? "A routing setting has" : `${n} routing settings have`} moved from the rig file</h1>
            <div className="actions">
              {few && <button type="button" disabled={guard.busy} onClick={() => void guard.restore()}>Put {n === 1 ? "it" : "them"} back</button>}
              <button type="button" disabled={guard.busy} onClick={guard.ignore}>Ignore</button>
            </div>
          </header>
          {few ? <ChangeList changes={guard.drift} /> : <p className="note">Too many to put back from here: check and apply them in the Setup tab.</p>}
        </>
      )}
      {guard.failure && <p className="note bad">Stopped: {guard.failure}</p>}
    </section>
  );
}
