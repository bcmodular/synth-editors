// The read-only dump: reads every routing, filter and mapper of the current preset, shows the rule check, and saves
// the dump as JSON. Under it, the clock guard: the one write here, blocking clock on every input but the Nome II's.

import { portName } from "../core/ports";
import { Result } from "../settings/WriteResult";
import type { ClockGuard } from "./useClockGuard";
import type { DumpState } from "./useDump";

function Rules({ d }: { d: DumpState }) {
  if (!d.dump) return null;
  return (
    <ul className="rules">
      {d.rules.map((r) => (
        <li key={r.rule} className={r.ok ? "" : "bad"}>
          {r.ok ? "✓" : "✗"} {r.rule}{r.detail && <><br /><span className="dim">{r.detail}</span></>}
        </li>
      ))}
    </ul>
  );
}

// Whether clock gets in anywhere but MIDI In 1, and a button to block it; the dump is read again afterwards, so the
// rule check shows the result.
function ClockGuardLine({ g, d }: { g: ClockGuard; d: DumpState }) {
  if (!g.open) return null;
  const block = async () => {
    await g.block();
    if (d.dump) await d.read();
  };
  return (
    <div className="clock-guard">
      {g.open.length === 0
        ? <p className="note">✓ Clock is blocked on every input but MIDI In 1 (the Nome II).</p>
        : (
          <p className="note">
            Clock gets in on {g.open.length} inputs besides MIDI In 1: {g.open.map((i) => portName(i, "In")).join(", ")}.{" "}
            <button disabled={!g.ready || !!g.busy} onClick={() => void block()}>Block clock on them</button>
          </p>
        )}
      <Result outcome={g.outcome} />
    </div>
  );
}

export function DumpPanel({ d, g }: { d: DumpState; g: ClockGuard }) {
  return (
    <section className="panel dump" aria-busy={d.reading}>
      <header>
        <h1>Dump and rule check</h1>
        <div className="buttons">
          <button disabled={!d.ready || d.reading} onClick={() => void d.read()}>{d.reading ? "Reading…" : "Read all"}</button>
          <button disabled={!d.dump} onClick={d.save}>Save JSON</button>
        </div>
      </header>
      <p className="note">
        Reads every routing, channel filter, message filter and mapper of the current preset (read-only, about 170
        requests), and checks the rig's rules against them.
      </p>
      {d.problem && <p className="bad" role="alert">{d.problem}</p>}
      {d.dump && <p className="note">Read at {new Date(d.dump.savedAt).toLocaleTimeString()}.</p>}
      <Rules d={d} />
      <ClockGuardLine g={g} d={d} />
    </section>
  );
}
