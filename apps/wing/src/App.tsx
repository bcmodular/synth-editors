// Wing chat control (docs/wing-spec.md), a port of apps/x32: the connection to the desk, then two tabs. Play has what's
// used day to day (tempo, sends and effects); Setup has the rig the app works out from the desk. Both tabs stay mounted, so
// a plan waiting for Apply survives switching between them.

import { useState } from "react";
import { DeskPanel } from "./desk/DeskPanel";
import { useDesk } from "./desk/useDesk";
import { EffectsPanel } from "./effects/EffectsPanel";
import { useLoadedSettings } from "./effects/useLoadedSettings";
import { PlanView } from "./plans/PlanView";
import { useOperator } from "./plans/useOperator";
import { RigPanel } from "./rig/RigPanel";
import { useRig } from "./rig/useRig";
import { SendsPanel } from "./sends/SendsPanel";
import { TempoPanel } from "./tempo/TempoPanel";
import { useTempoBridge } from "./tempo/useTempoBridge";

const TABS = ["Play", "Setup"] as const;
type Tab = (typeof TABS)[number];

function Tabs({ tab, set }: { tab: Tab; set: (t: Tab) => void }) {
  return (
    <nav className="tabs" role="tablist">
      {TABS.map((t) => (
        <button key={t} type="button" role="tab" aria-selected={t === tab} onClick={() => set(t)}>{t}</button>
      ))}
    </nav>
  );
}

export function App() {
  const desk = useDesk();
  const rig = useRig(desk.cache);
  const plans = useOperator(desk);
  const tempo = useTempoBridge(plans);
  useLoadedSettings(desk, rig);
  const connected = desk.link === "connected";
  const [tab, setTab] = useState<Tab>("Play");
  return (
    <main>
      <DeskPanel desk={desk} />
      <Tabs tab={tab} set={setTab} />
      <div className="tab" role="tabpanel" aria-label="Play" hidden={tab !== "Play"}>
        <PlanView plans={plans} />
        <TempoPanel tempo={tempo} plans={plans} connected={connected} />
        <SendsPanel rig={rig} plans={plans} connected={connected} />
        <EffectsPanel desk={desk} rig={rig} plans={plans} />
      </div>
      <div className="tab" role="tabpanel" aria-label="Setup" hidden={tab !== "Setup"}>
        <RigPanel rig={rig} />
      </div>
    </main>
  );
}
