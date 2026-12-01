// In the H12MIDI Pro box: a backup of every setting this app writes (the keys' and the pedal's routing, mappers
// 18–23, the sync bits of the message filters, the inputs' clock bits), kept in local storage, one backup per list.
// The app keeps one before its first write; Back up now replaces them with what the H12 has now, and Restore writes
// them back (through the same allowed lists and read-back as any change).

import type { Backup } from "../core/backup";

// One list's writer, as far as the backup goes (targets, sync modes, the clock guard).
export interface Backed {
  ready: boolean;
  busy?: string;
  backup?: Backup;
  backupNow: () => void;
  restore: () => void;
}

// The oldest of the lists' backups: what the backup as a whole dates from.
function savedAt(lists: readonly Backed[]): string | undefined {
  const dates = lists.map((l) => l.backup?.savedAt).filter((d): d is string => !!d).sort();
  return dates[0] && new Date(dates[0]).toLocaleString();
}

export function BackupLine({ lists }: { lists: readonly Backed[] }) {
  const busy = lists.some((l) => l.busy);
  const ready = lists.every((l) => l.ready);
  const saved = savedAt(lists);
  return (
    <div className="backup">
      <p className="note">
        Backup of what this app writes (routing, mappers 18–23, sync and clock filter bits):{" "}
        {saved ? <>saved {saved}.</> : <>none yet.</>}
      </p>
      <div className="buttons">
        <button disabled={!ready || busy} onClick={() => lists.forEach((l) => l.backupNow())}>Back up now</button>
        <button disabled={!saved || !ready || busy} onClick={() => lists.forEach((l) => l.restore())}>Restore</button>
      </div>
      <p className="note">Close HxMIDI Tools while the app writes: the H12 should have one writer at a time.</p>
    </div>
  );
}
