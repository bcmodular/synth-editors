// The H12 target switcher (docs/h12-spec.md), in four tabs: the Deck (the AJAZZ deck's keys and strip, as on the
// deck, docs/h12-deck.md), Sync (every device's sync mode, and the Nome II's Start/Stop), the MIDI monitor, and
// Device status (the H12 check, the deck's connection, the Launchkey's clock and the read-only dump). Every hook runs
// whichever tab is shown, and every tab stays mounted (hidden), so nothing is lost by switching.

import { useCallback, useRef, useState } from "react";
import { useClockForward } from "./clock/useClockForward";
import { MONITOR_PORT } from "./core/targets";
import { useDeckFaces, useDecks } from "./deck/useDeck";
import { useDeckModel } from "./deck/useDeckModel";
import type { FaceRole } from "./mainProcess";
import type { Sync } from "./sync/useSync";
import { useClockGuard } from "./dump/useClockGuard";
import { useDump } from "./dump/useDump";
import { useHub } from "./hub/useHub";
import { useMidi } from "./midi/useMidi";
import { usePlayback } from "./playback/usePlayback";
import { MonitorPanel } from "./monitor/MonitorPanel";
import { useMonitor } from "./monitor/useMonitor";
import { DeviceStatusTab } from "./status/DeviceStatusTab";
import { SyncPanel } from "./sync/SyncPanel";
import { useSync } from "./sync/useSync";
import { TargetsPanel } from "./targets/TargetsPanel";
import { useTargets, type Targets } from "./targets/useTargets";

const TABS = ["Deck", "Sync", "MIDI monitor", "Device status"] as const;
type Tab = (typeof TABS)[number];
const TAB_KEY = "h12.tab";

function savedTab(): Tab {
  try {
    const t = localStorage.getItem(TAB_KEY);
    return TABS.find((x) => x === t) ?? "Deck";
  } catch {
    return "Deck";
  }
}

function useTab() {
  const [tab, setTab] = useState<Tab>(savedTab);
  const choose = (t: Tab) => {
    setTab(t);
    try {
      localStorage.setItem(TAB_KEY, t);
    } catch {
      // only a convenience
    }
  };
  return [tab, choose] as const;
}

// The copy to the Mac goes with a target's routing, so there's none to change without a synth picked.
function whyNot(t: Targets): string | undefined {
  if (!t.ready) return "Waiting for the H12…";
  if (!t.active) return "Pick a synth on the Deck tab first";
  return t.busy ? "Writing…" : undefined;
}

// The AJAZZ decks and what they show: the layout follows how many are connected (one, or left and right), and a press
// on a deck goes to the model, which needs that layout first; hence the press through a ref.
function useDeckWiring(targets: Targets, sync: Sync) {
  const press = useRef<(role: FaceRole, index: number) => void>(() => undefined);
  const decks = useDecks(useCallback((role: FaceRole, index: number) => press.current(role, index), []));
  const wing = usePlayback();
  const model = useDeckModel(targets, sync, decks.pair, wing);
  press.current = model.press;
  useDeckFaces(decks, model.faces, model.ready);
  return { model, decks };
}

const copyOf = (t: Targets) => ({ on: t.active?.monitor ?? false, why: whyNot(t), set: t.setMonitor, port: MONITOR_PORT });

export function App() {
  const midi = useMidi();
  const hub = useHub(midi);
  const monitor = useMonitor(midi);
  const targets = useTargets(hub.state, monitor.note);
  const sync = useSync(hub.state, monitor.note);
  const { model: deck, decks: hardware } = useDeckWiring(targets, sync);
  const dump = useDump(hub.state);
  const guard = useClockGuard(hub.state, monitor.note);
  const clock = useClockForward(midi);
  const [tab, setTab] = useTab();
  const panels: Record<Tab, React.ReactNode> = {
    Deck: <TargetsPanel t={targets} deck={deck} />,
    Sync: <SyncPanel s={sync} />,
    "MIDI monitor": <MonitorPanel m={monitor} copy={copyOf(targets)} />,
    "Device status": <DeviceStatusTab hub={hub} t={targets} s={sync} deck={hardware} clock={clock} dump={dump}
      guard={guard} />,
  };
  return (
    <main>
      <nav className="tabs" role="tablist">
        {TABS.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} className={tab === t ? "on" : ""} onClick={() => setTab(t)}>
            {t}
          </button>
        ))}
      </nav>
      {TABS.map((t) => (
        <div key={t} role="tabpanel" aria-label={t} hidden={tab !== t}>{panels[t]}</div>
      ))}
    </main>
  );
}
