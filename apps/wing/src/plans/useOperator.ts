// The one Operator the panels share: plans, the plan waiting for Apply, and the undo stack. It is made again when the
// connection to the desk is.

import { useCallback, useEffect, useMemo, useState } from "react";
import type { DeskCache } from "../core/cache";
import type { DeskLink } from "../core/link";
import { APP_ALLOWED, Operator, type Outcome } from "../core/operator";
import { describeOutcome } from "../core/outcome";
import { Refused, type Plan, type PlanContext } from "../core/planner";
import { deskReady, type Desk } from "../desk/useDesk";

export interface Message {
  text: string;
  bad: boolean;
  kind: Outcome["kind"] | "refused" | "error" | "none";
}

interface Actions {
  // Plan and propose; returns what happened, in a sentence (also shown as the message).
  run: (make: (ctx: PlanContext) => Plan) => Promise<Message>;
  applyNow: (make: (ctx: PlanContext) => Plan) => Promise<Message>; // no confirmation, no undo
  confirm: () => Promise<Message>;
  cancel: () => void;
  undo: () => Promise<Message>;
}

export interface Plans extends Actions {
  context: () => PlanContext;
  pending: Plan | null;
  lastApplied: Plan | null;
  message: Message | null;
  busy: boolean; // applying a plan, or the desk isn't read in full yet: nothing can be planned
}

const BAD: Outcome["kind"][] = ["mismatch", "offline"];
const READING: Message = { text: "The desk is still being read; try again in a moment.", bad: true, kind: "offline" };
const OFFLINE: Message = { text: "The desk isn't connected, so nothing was sent.", bad: true, kind: "offline" };

function makeOperator(client: DeskLink | null): Operator | null {
  if (!client) return null;
  const io = { read: client.read.bind(client), write: client.write.bind(client), connected: () => client.link === "connected" };
  return new Operator(io, APP_ALLOWED);
}

const contextOf = (cache: DeskCache) => (): PlanContext => ({ get: (a) => cache.get(a) });

// Runs one operator call and turns its outcome, or the reason it was refused, into a message.
async function settled(work: () => Promise<Outcome | null>): Promise<Message> {
  try {
    const outcome = await work();
    if (!outcome) return { text: "Nothing to do.", bad: false, kind: "none" };
    return { text: describeOutcome(outcome), bad: BAD.includes(outcome.kind), kind: outcome.kind };
  } catch (e) {
    const refused = e instanceof Refused;
    return { text: refused ? e.message : `Error: ${(e as Error).message}`, bad: true, kind: refused ? "refused" : "error" };
  }
}

type Report = (work: () => Promise<Outcome | null>) => Promise<Message>;

const idle = (m: Message): Actions => {
  const say = async () => m;
  return { run: say, applyNow: say, confirm: say, undo: say, cancel: () => {} };
};

function actionsFor(operator: Operator | null, context: () => PlanContext, report: Report): Actions {
  if (!operator) return idle(OFFLINE);
  return {
    run: (make) => report(async () => operator.propose(make(context()))),
    applyNow: (make) => report(async () => operator.applyNow(make(context()))),
    confirm: () => report(() => operator.confirm()),
    undo: () => report(() => operator.undo(context())),
    cancel: () => operator.cancel(),
  };
}

export function useOperator(desk: Desk): Plans {
  const operator = useMemo(() => makeOperator(desk.client), [desk.client]);
  const context = useMemo(() => contextOf(desk.cache), [desk.cache]);
  const [, setTick] = useState(0);
  const [message, setMessage] = useState<Message | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => operator?.onChange(() => setTick((t) => t + 1)), [operator]);
  useEffect(() => setMessage(null), [operator]);

  const report = useCallback(async (work: () => Promise<Outcome | null>) => {
    setBusy(true);
    const m = await settled(work);
    setMessage(m);
    setBusy(false);
    return m;
  }, []);
  const ready = deskReady(desk);
  const actions = useMemo(() => (ready || !operator ? actionsFor(operator, context, report) : idle(READING)), [ready, operator, context, report]);
  const cancel = useCallback(() => {
    actions.cancel();
    setMessage({ text: "Cancelled.", bad: false, kind: "none" });
  }, [actions]);

  return { ...actions, cancel, context, pending: operator?.pending ?? null, lastApplied: operator?.lastApplied ?? null, message, busy: busy || !ready };
}
