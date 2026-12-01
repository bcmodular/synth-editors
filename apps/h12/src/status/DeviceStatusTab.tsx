// The Device status tab: the H12 itself (its check, the pedal CC, the backups of what switching wrote), the AJAZZ
// deck's connection, the Launchkey's clock, and the read-only dump with its rule check.

import { ClockPanel } from "../clock/ClockPanel";
import type { ClockForward } from "../clock/useClockForward";
import type { Deck } from "../deck/useDeck";
import { DeckStatus } from "../deck/DeckStatus";
import { DumpPanel } from "../dump/DumpPanel";
import type { DumpState } from "../dump/useDump";
import { HubStatus } from "../hub/HubStatus";
import type { HubState } from "../hub/useHub";
import { BackupLine } from "../settings/WriteResult";
import { PedalCc } from "../targets/PedalCc";
import type { Targets } from "../targets/useTargets";

function Switching({ t }: { t: Targets }) {
  return (
    <section className="panel switching">
      <header>
        <h1>Switching</h1>
      </header>
      <PedalCc t={t} />
      <BackupLine backup={t.backup} restore={t.restore} disabled={!t.ready || !!t.busy}
        what="settings for these inputs and mappers" />
      <p className="note">Close HxMIDI Tools before switching: the H12 should have one writer at a time.</p>
    </section>
  );
}

function AjazzDeck({ d }: { d: Deck }) {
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
  deck: Deck;
  clock: ClockForward;
  dump: DumpState;
}

export function DeviceStatusTab({ hub, t, deck, clock, dump }: DeviceStatusProps) {
  return (
    <>
      <HubStatus state={hub.state} recheck={hub.recheck} />
      <Switching t={t} />
      <AjazzDeck d={deck} />
      <ClockPanel c={clock} />
      <DumpPanel d={dump} />
    </>
  );
}
