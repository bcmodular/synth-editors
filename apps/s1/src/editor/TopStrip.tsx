// The top strip: the links (MIDI, clock, the S-1's drive with IMPORT and EJECT), then settings.
import type { ReactNode } from "react";
import type { Library } from "../link/useLibrary";
import type { S1Link } from "../link/useS1Link";

const Status = (p: { on: boolean; label: string; value: string; detail?: string; children?: ReactNode }) => (
  <span className="status">
    <span className={`dot ${p.on ? "" : "off"}`} />{p.label} <b className={p.on ? "" : "off"}>{p.value}</b>
    {p.detail && <span className="lbl">{p.detail}</span>}
    {p.children}
  </span>
);

// The S-1's backup drive: whether it's mounted, and IMPORT / EJECT.
function DriveStatus({ library }: { library: Library }) {
  const drive = library.drive;
  const canImport = Boolean(drive?.patterns && library.root && !library.busy);
  return (
    <Status on={Boolean(drive)} label="DRIVE" value={drive ? `${drive.patterns} patterns` : "not mounted"}
      detail={drive ? library.busy : "save on the S-1, then hold ▶ at power-on"}>
      <button className="btn sm" disabled={!canImport} onClick={library.importBackup}
        title={library.root ? "Copy the S-1's backup into the backups folder" : "Choose a backups folder first"}>IMPORT</button>
      <button className="btn sm" disabled={!drive || Boolean(library.busy)} onClick={library.eject}>EJECT</button>
    </Status>
  );
}

export function TopStrip(p: { link: S1Link; library: Library; tempo: number | null; onSettings: () => void }) {
  const { link } = p;
  return (
    <section className="sec top">
      <header className="topbar">
        <h2>S-1</h2>
        <Status on={link.connected} label="MIDI" value={link.inName || "no port"} detail={`ch ${link.channel} · PC ${link.pcChannel}`} />
        <Status on={p.tempo !== null} label="CLOCK" value={p.tempo === null ? "—" : p.tempo.toFixed(1)} />
        <DriveStatus library={p.library} />
        <span className="grow" />
        <button className="btn" onClick={p.onSettings}>SETTINGS</button>
      </header>
    </section>
  );
}
