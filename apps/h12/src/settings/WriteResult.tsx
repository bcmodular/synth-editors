// What the Deck and Sync tabs show under their buttons: what the last change did, in a line (not each setting it
// wrote). The backup and Restore are on the Device status tab (status/BackupLine.tsx).

import { summary, type Outcome } from "./useWriter";

export function Result({ outcome }: { outcome?: Outcome }) {
  if (!outcome) return null;
  const r = outcome.report;
  return (
    <div className="result">
      <p className={r.problem ? "bad" : "note"} role={r.problem ? "alert" : "status"}>
        {summary(outcome)}{r.problem && <><br />{r.problem}</>}
      </p>
    </div>
  );
}
