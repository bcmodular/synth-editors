// Extra inputs (docs/x32-spec.md, "Decided 13 Dec"): outputs with no channel of their own, each of which can take over a
// DAW return's channels. A row per pair of choices; pressing the one not on switches the channels at once (fromButton).

import { useState } from "react";
import type { Rig } from "../core/rig";
import { isTakenOver, routingKnown, takeoverPlan } from "../core/takeover";
import { fromButton } from "../plans/fromButton";
import { studioTakeovers } from "../plans/studioShared";
import type { Message, Plans } from "../plans/useOperator";

const channels = (ns: number[]) => `ch ${ns[0]}${ns.length > 1 ? `-${ns[ns.length - 1]}` : ""}`;

// rig is only here so the panel draws again when the desk changes.
export function TakeoverPanel({ plans, connected }: { rig: Rig; plans: Plans; connected: boolean }) {
  const [done, setDone] = useState<Message | null>(null);
  if (!studioTakeovers.length) return null;
  const get = plans.context().get;
  const pick = async (input: string, on: boolean) =>
    setDone(await plans.run(fromButton((ctx) => takeoverPlan(ctx, { input, on }))));
  return (
    <section className="panel takeover">
      <header>
        <h1>Extra inputs</h1>
      </header>
      <ul className="choices">
        {studioTakeovers.map((s) => {
          const known = routingKnown(get, s);
          const taken = isTakenOver(get, s);
          const choice = (name: string, on: boolean) => (
            <button type="button" aria-pressed={known && taken === on} disabled={!connected || !known || plans.busy || taken === on} onClick={() => void pick(name, on)}>
              {name}
            </button>
          );
          return (
            <li key={s.name} aria-label={channels(s.strips.map((x) => x.n))}>
              <span className="where">{channels(s.strips.map((x) => x.n))}</span>
              {choice(s.name, false)}
              {choice(s.takeover.name, true)}
            </li>
          );
        })}
      </ul>
      <p className="note">An extra input isn't recorded on its own while it's on; it's in the main mix.</p>
      {done && <p className={`note outcome ${done.bad ? "bad" : ""}`}>{done.text}</p>}
    </section>
  );
}
