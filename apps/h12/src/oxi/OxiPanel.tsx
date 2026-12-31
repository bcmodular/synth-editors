// The OXI tab: whether OXI 1 and OXI 2 go to the Mac as well as to the synths, and Audition drums (docs/h12-spec.md ›
// OXI to the Mac). While Audition drums is on, a line above every tab says so: the H12 keeps it with the app closed,
// and the TR-8S gets nothing from the OXI until it's off.

import { OXI_ROUTES, type OxiState } from "../core/oxi";
import { Result } from "../settings/WriteResult";
import type { Oxi } from "./useOxi";

const disabled = (o: Oxi) => !o.ready || !!o.busy;

function OnOff({ o, name, on, set }: { o: Oxi; name: string; on: boolean; set: (on: boolean) => void }) {
  return (
    <div className="modes">
      {[false, true].map((to) => (
        <button key={String(to)} className={to === on ? "on" : ""} aria-pressed={to === on} disabled={disabled(o)}
          aria-label={`${name} ${to ? "on" : "off"}`} onClick={() => set(to)}>
          {to ? "On" : "Off"}
        </button>
      ))}
    </div>
  );
}

function Routes({ o, state }: { o: Oxi; state: OxiState }) {
  return (
    <table className="sync-table">
      <tbody>
        {OXI_ROUTES.map((r) => (
          <tr key={r.port}>
            <td>{r.name} to the Mac<br /><span className="dim">{r.macPort}; the synths play too</span></td>
            <td><OnOff o={o} name={`${r.name} to the Mac`} on={state.toMac[r.port]} set={(on) => o.sendToMac(r.port, on)} /></td>
          </tr>
        ))}
        <tr>
          <td>Audition drums<br /><span className="dim">OXI 1 to the Mac instead of the TR-8S, for the Kit Loader</span></td>
          <td><OnOff o={o} name="Audition drums" on={state.drums} set={o.audition} /></td>
        </tr>
      </tbody>
    </table>
  );
}

function Silent({ o }: { o: Oxi }) {
  return (
    <p className="note bad">
      OXI 1 goes to neither the TR-8S nor the Mac, so its drums play nothing.{" "}
      <button disabled={disabled(o)} onClick={() => o.audition(false)}>Send them to the TR-8S</button>
    </p>
  );
}

function Body({ o }: { o: Oxi }) {
  if (o.readProblem) return <p className="bad" role="alert">{o.readProblem}</p>;
  if (!o.state) return <p className="note">Waiting for the H12…</p>;
  return (
    <>
      <Routes o={o} state={o.state} />
      {o.state.silent && <Silent o={o} />}
    </>
  );
}

export function OxiPanel({ o }: { o: Oxi }) {
  return (
    <section className="panel oxi" aria-busy={!!o.busy}>
      <header>
        <h1>OXI</h1>
      </header>
      <Body o={o} />
      <Result outcome={o.outcome} />
    </section>
  );
}

// Above the tabs, whichever is shown: Audition drums is on, or the last change went wrong (it may have been pressed
// on the deck).
export function OxiNotice({ o }: { o: Oxi }) {
  const problem = o.outcome?.report.problem;
  if (!o.state?.drums && !problem) return null;
  return (
    <div className="panel notice">
      {o.state?.drums && (
        <p>
          <strong>Audition drums is on:</strong> the OXI's drums go to the Mac, not to the TR-8S.{" "}
          <button disabled={disabled(o)} onClick={() => o.audition(false)}>Turn off</button>
        </p>
      )}
      {problem && <p className="bad">The OXI's routes: {problem}</p>}
    </div>
  );
}
