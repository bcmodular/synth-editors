// An effect on one source as an insert: the app picks a free FX slot, loads the effect and puts it on the source's
// insert point (after Apply). Taking it off leaves the slot free, with its effect still loaded.

import { useState } from "react";
import { insertEffect, removeInsert } from "../core/insertPlanner";
import type { Rig } from "../core/rig";
import type { Plans } from "../plans/useOperator";
import { EffectChoice } from "./EffectChoice";

export function InsertForm({ rig, plans }: { rig: Rig; plans: Plans }) {
  const [source, setSource] = useState("");
  const [code, setCode] = useState("");
  const inserted = rig.fx.some((f) => f.role === "insert" && f.on.includes(source));
  const add = () => void plans.run((ctx) => insertEffect(ctx, { source, effect: code }));
  const remove = () => void plans.run((ctx) => removeInsert(ctx, { source }));
  return (
    <div className="inserts">
      <span>Insert on</span>
      <select aria-label="Insert on" value={source} onChange={(e) => setSource(e.target.value)}>
        <option value="">—</option>
        {rig.sources.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
      </select>
      <EffectChoice label="Effect to insert" code={code} choose={setCode} />
      <button type="button" disabled={!source || !code || plans.busy} onClick={add}>Insert</button>
      <button type="button" disabled={!inserted || plans.busy} onClick={remove}>Take off</button>
    </div>
  );
}
