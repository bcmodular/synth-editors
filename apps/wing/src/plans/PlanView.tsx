// The plan waiting for Apply, the latest outcome, and Undo: once, in the Chat panel, for every panel that makes plans.

import { showValue } from "../core/applier";
import type { Plans } from "./useOperator";

function Pending({ plans }: { plans: Plans }) {
  const plan = plans.pending;
  if (!plan) return null;
  return (
    <div className="pending" role="alertdialog" aria-label="Confirm plan">
      <p>
        <strong>{plan.summary}.</strong> <span className="dim">{plan.confirm}.</span>
      </p>
      <ul className="changes">
        {plan.changes.map((c) => (
          <li key={c.param.address}>
            {c.what} <span className="dim">({showValue(c, c.from)} → {showValue(c, c.value)})</span>
          </li>
        ))}
      </ul>
      <div className="buttons">
        <button type="button" disabled={plans.busy} onClick={() => void plans.confirm()}>Apply</button>
        <button type="button" disabled={plans.busy} onClick={plans.cancel}>Cancel</button>
      </div>
    </div>
  );
}

export function PlanView({ plans }: { plans: Plans }) {
  const last = plans.lastApplied;
  const waiting = plans.pending && plans.message?.kind === "waiting";
  return (
    <div className="plan-view">
      <Pending plans={plans} />
      {plans.message && !waiting && <p className={`note outcome ${plans.message.bad ? "bad" : ""}`}>{plans.message.text}</p>}
      {last && (
        <div className="undo">
          <button type="button" disabled={plans.busy} onClick={() => void plans.undo()}>Undo</button>
          <span className="dim"> {last.summary}</span>
        </div>
      )}
    </div>
  );
}
