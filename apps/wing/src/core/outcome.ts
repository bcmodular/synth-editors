// What happened to a plan, in a sentence, for the panels (and, later, the chat).

import { showValue } from "./applier";
import type { Outcome } from "./operator";

export function describeOutcome(o: Outcome): string {
  switch (o.kind) {
    case "applied":
      return `Done: ${o.plan.summary} (${o.result.written} ${o.result.written === 1 ? "value" : "values"}, all read back).`;
    case "nothing":
      return `Nothing to change: ${o.plan.summary} is already so.`;
    case "waiting":
      return `Waiting for you to confirm: ${o.plan.summary}. ${o.plan.confirm}.`;
    case "mismatch": {
      const { change, got } = o.mismatch;
      const read = got === undefined ? "doesn't read back" : `reads back as ${showValue(change, got)}`;
      return `Stopped: ${change.what} ${read}, not ${showValue(change, change.value)}.`;
    }
    case "offline":
      return "The desk isn't reachable, so nothing was sent.";
  }
}
