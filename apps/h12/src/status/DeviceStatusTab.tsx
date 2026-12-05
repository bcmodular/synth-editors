// The Device status tab: the H12 itself (its check, and a backup of what this app writes), the AJAZZ deck's
// connection, the Launchkey's clock, and the read-only dump with its rule check.

import { ClockPanel } from "../clock/ClockPanel";
import type { ClockForward } from "../clock/useClockForward";
import type { Decks } from "../deck/useDeck";
import { DeckStatus } from "../deck/DeckStatus";
import { DumpPanel } from "../dump/DumpPanel";
import type { ClockGuard } from "../dump/useClockGuard";
import type { DumpState } from "../dump/useDump";
import { HubStatus } from "../hub/HubStatus";
import type { HubState } from "../hub/useHub";
import type { Sync } from "../sync/useSync";
import type { Targets } from "../targets/useTargets";
import { BackupLine } from "./BackupLine";

function AjazzDeck({ d }: { d: Decks }) {
  return (
    <section className="panel ajazz">
      <header>
        <h1>AJAZZ deck</h1>
      </header>
      <DeckStatus d={d} />
    </section>
  );
}

export interface DeviceStatusProps {
  hub: { state: HubState; recheck: () => void };
  t: Targets;
  s: Sync;
  deck: Decks;
  clock: ClockForward;
  dump: DumpState;
  guard: ClockGuard;
}

export function DeviceStatusTab({ hub, t, s, deck, clock, dump, guard }: DeviceStatusProps) {
  return (
    <>
      <HubStatus state={hub.state} recheck={hub.recheck}>
        <BackupLine lists={[t, s, guard]} />
      </HubStatus>
      <AjazzDeck d={deck} />
      <ClockPanel c={clock} />
      <DumpPanel d={dump} g={guard} />
    </>
  );
}
