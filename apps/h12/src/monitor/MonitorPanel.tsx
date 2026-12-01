// The MIDI monitor log, newest first. With Enable on (the H12 copies to the Mac), "H12 → Mac" shows what the H12 sends
// the target, so it can be read against what the Launchkey and the pedal send it.

import type { LogEntry, Monitor } from "./useMonitor";

function Sources({ m }: { m: Monitor }) {
  return (
    <p className="note">
      Listening to{" "}
      {m.connected.map((s, i) => (
        <span key={s.label} className={s.port ? "" : "dim"} title={s.port ?? "not connected"}>
          {i > 0 && ", "}{s.label}{!s.port && " (not connected)"}
        </span>
      ))}
      . Tick <em>Enable</em> to see what the H12 sends.
    </p>
  );
}

function Row({ e }: { e: LogEntry }) {
  return (
    <tr>
      <td className="mono">{e.at.toFixed(3)}</td>
      <td>{e.source}</td>
      <td>{e.channel ?? ""}</td>
      <td>{e.text}</td>
    </tr>
  );
}

// Enable: the H12 also sends what the keys and the pedal play to the Mac (after the mappers), so the monitor shows
// it. A write to the H12: the target's routing.
export interface Copy {
  on: boolean;
  why?: string; // why it can't be changed now, if it can't
  set: (on: boolean) => void;
  port: string;
}

function Enable({ copy }: { copy: Copy }) {
  return (
    <div className="enable">
      {copy.why && <span className="dim">{copy.why}</span>}
      <label className="check" title={`The H12 copies what the keys and the pedal play to the Mac (${copy.port})`}>
        <input type="checkbox" checked={copy.on} disabled={!!copy.why} onChange={(e) => copy.set(e.target.checked)} />
        {" "}Enable
      </label>
    </div>
  );
}

export function MonitorPanel({ m, copy }: { m: Monitor; copy: Copy }) {
  return (
    <section className="panel monitor">
      <header>
        <h1>MIDI monitor</h1>
        <Enable copy={copy} />
        <div className="buttons">
          <button className={m.paused ? "on" : ""} onClick={() => m.setPaused(!m.paused)}>
            {m.paused ? "Resume" : "Pause"}
          </button>
          <button onClick={m.clear}>Clear</button>
        </div>
      </header>
      <Sources m={m} />
      <div className="log">
        <table>
          <thead><tr><th>Time (s)</th><th>From</th><th>Ch</th><th>Message</th></tr></thead>
          <tbody>{m.entries.map((e) => <Row key={e.id} e={e} />)}</tbody>
        </table>
      </div>
    </section>
  );
}
