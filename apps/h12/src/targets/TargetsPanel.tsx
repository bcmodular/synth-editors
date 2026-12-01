// The Deck tab, front and centre: the deck's keys and strip as the AJAZZ deck shows them (deck/DeckGrid.tsx), and
// under them only what needs saying: problems, and what the last press did. The deck's connection, the pedal CC form,
// the backups and the copy to the Mac live on other tabs (status/DeviceStatusTab.tsx, monitor/MonitorPanel.tsx).

import { DeckGrid } from "../deck/DeckGrid";
import type { DeckModel } from "../deck/useDeckModel";
import { Result } from "../settings/WriteResult";
import type { Targets } from "./useTargets";

// Mappers the app wrote before it knew firmware 4.x needs 5A in word 3: switching target rewrites them.
function InitWarning({ t }: { t: Targets }) {
  if (t.withoutInit.length === 0) return null;
  return (
    <div className="problems" role="alert">
      <p>
        <strong>Don't power off the H12 yet.</strong> {t.withoutInit.join(", ")} lack the init byte 5A, so at
        power-up it would reset every setting to factory defaults. Click a target to rewrite them.
      </p>
    </div>
  );
}

function Problems({ t, deck }: { t: Targets; deck: DeckModel }) {
  const all = [...t.listProblems, ...deck.problems, ...(t.readProblem ? [t.readProblem] : [])];
  if (all.length === 0) return null;
  return <ul className="problems" role="alert">{all.map((p) => <li key={p}>{p}</li>)}</ul>;
}

// Whether the H12, read, matches no target (and isn't off): no key is lit.
const unmatched = (t: Targets) => [t.ready, !t.active, !t.off].every(Boolean);

// When the H12 doesn't match any target, say so.
function Unmatched({ t }: { t: Targets }) {
  if (!unmatched(t)) return null;
  return <p className="note">The H12's settings don't match any target yet: press one.</p>;
}

export function TargetsPanel({ t, deck }: { t: Targets; deck: DeckModel }) {
  return (
    <section className="panel targets" aria-busy={!!t.busy}>
      <Problems t={t} deck={deck} />
      <InitWarning t={t} />
      <DeckGrid m={deck} />
      <Unmatched t={t} />
      <Result outcome={t.outcome} />
    </section>
  );
}
