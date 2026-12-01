// In the H12MIDI Pro box: a backup of every setting this app writes (the keys' and the pedal's routing, mappers
// 18–23, the sync bits of the message filters), kept in local storage. The app keeps one before its first write;
// Back up now replaces it with what the H12 has now, and Restore writes it back (through the same allowed lists and
// read-back as any change).

import type { Sync } from "../sync/useSync";
import type { Targets } from "../targets/useTargets";

const when = (iso?: string) => (iso ? new Date(iso).toLocaleString() : undefined);

// The older of the two lists' backups: what the backup as a whole dates from.
function savedAt(t: Targets, s: Sync): string | undefined {
  const dates = [t.backup?.savedAt, s.backup?.savedAt].filter((d): d is string => !!d).sort();
  return when(dates[0]);
}

export function BackupLine({ t, s }: { t: Targets; s: Sync }) {
  const busy = !!t.busy || !!s.busy;
  const saved = savedAt(t, s);
  return (
    <div className="backup">
      <p className="note">
        Backup of what this app writes (routing, mappers 18–23, sync filters):{" "}
        {saved ? <>saved {saved}.</> : <>none yet.</>}
      </p>
      <div className="buttons">
        <button disabled={!t.ready || !s.ready || busy} onClick={() => { t.backupNow(); s.backupNow(); }}>
          Back up now
        </button>
        <button disabled={!saved || !t.ready || busy} onClick={() => { t.restore(); s.restore(); }}>Restore</button>
      </div>
      <p className="note">Close HxMIDI Tools while the app writes: the H12 should have one writer at a time.</p>
    </div>
  );
}
