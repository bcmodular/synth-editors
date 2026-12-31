// Wing chat control (docs/wing-spec.md), a port of the X32 app (tag x32-final): the connection to the desk, then two tabs. Play has what's
// used day to day (the chat, tempo, sends, playback and effects); Setup has the check against the rig file and the rig the app works out from the desk. Both tabs stay mounted, so
// a plan waiting for Apply survives switching between them.

import { useState } from "react";
import { ChatPanel } from "./chat/ChatPanel";
import { useChat } from "./chat/useChat";
import { DeskPanel } from "./desk/DeskPanel";
import { deskReady, useDesk } from "./desk/useDesk";
import { EffectsPanel } from "./effects/EffectsPanel";
import { GuardNotice } from "./guard/GuardNotice";
import { useGuard } from "./guard/useGuard";
import { useLoadedSettings } from "./effects/useLoadedSettings";
import { useOperator } from "./plans/useOperator";
import { PlaybackPanel } from "./playback/PlaybackPanel";
import { RigPanel } from "./rig/RigPanel";
import { useRig } from "./rig/useRig";
import { SetupPanel } from "./setup/SetupPanel";
import { useSetup } from "./setup/useSetup";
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
  const chat = useChat(desk, plans);
  const tempo = useTempoBridge(plans);
  const setup = useSetup(desk);
  const guard = useGuard(desk, setup.state.kind === "applying");
  useLoadedSettings(desk, rig);
  const connected = deskReady(desk); // and read in full: nothing is planned from half a desk
  const [tab, setTab] = useState<Tab>("Play");
  return (
    <main>
      <DeskPanel desk={desk} />
      <GuardNotice guard={guard} />
      <Tabs tab={tab} set={setTab} />
      <div className="tab" role="tabpanel" aria-label="Play" hidden={tab !== "Play"}>
        <ChatPanel chat={chat} connected={connected} />
        <TempoPanel tempo={tempo} plans={plans} connected={connected} />
        <SendsPanel rig={rig} plans={plans} connected={connected} />
        <PlaybackPanel rig={rig} plans={plans} connected={connected} />
        <EffectsPanel desk={desk} rig={rig} plans={plans} />
      </div>
      <div className="tab" role="tabpanel" aria-label="Setup" hidden={tab !== "Setup"}>
        <SetupPanel desk={desk} setup={setup} />
        <RigPanel rig={rig} />
      </div>
    </main>
  );
}
