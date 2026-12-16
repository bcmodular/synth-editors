// Sends without chat (docs/wing-spec.md, step 1): pick a source and a destination by the desk's names and send, send
// only this (turning the others down), or stop. The same planner, guard and undo as the chat will use, but no Apply
// step (fromButton).

import { useState } from "react";
import type { Rig } from "../core/rig";
import { removeSend, sendTo, type SendMode } from "../core/sendPlanner";
import { fromButton } from "../plans/fromButton";
import type { Plans } from "../plans/useOperator";

function Picker({ label, value, options, set }: { label: string; value: string; options: string[]; set: (v: string) => void }) {
  return (
    <label>
      {label}{" "}
      <select value={value} onChange={(e) => set(e.target.value)} aria-label={label}>
        <option value="">—</option>
        {options.map((o) => <option key={o} value={o}>{o}</option>)}
      </select>
    </label>
  );
}

export function SendsPanel({ rig, plans, connected }: { rig: Rig; plans: Plans; connected: boolean }) {
  const [source, setSource] = useState("");
  const [destination, setDestination] = useState("");
  const [db, setDb] = useState("0");
  const ready = connected && !plans.busy && !!source && !!destination;
  const send = (mode: SendMode) => void plans.run(fromButton((ctx) => sendTo(ctx, { source, destination, mode, levelDb: Number(db) || 0 })));
  const stop = () => void plans.run(fromButton((ctx) => removeSend(ctx, { source, destination })));
  return (
    <section className="panel sends">
      <header>
        <h1>Sends</h1>
      </header>
      <div className="form">
        <Picker label="From" value={source} options={rig.sources.map((s) => s.name)} set={setSource} />
        <Picker label="To" value={destination} options={rig.destinations.map((d) => d.name)} set={setDestination} />
        <label>
          Level <input type="number" step="1" min="-90" max="10" value={db} onChange={(e) => setDb(e.target.value)} aria-label="Level" /> dB
        </label>
      </div>
      <div className="buttons">
        <button type="button" disabled={!ready} onClick={() => send("add")}>Send</button>
        <button type="button" disabled={!ready} onClick={() => send("replace")}>Send only this</button>
        <button type="button" disabled={!ready} onClick={stop}>Stop sending</button>
      </div>
    </section>
  );
}
