// X32 chat control (docs/x32-spec.md): the connection to the desk, then two tabs. Play has what's used day to day (the
// chat, tempo, sends and extra inputs); Setup has setting the desk up from the rig file, and the rig the app works out from the desk.
// Both tabs stay mounted, so a setup plan or the chat survives switching between them.

import { useState } from "react";
import { ChatPanel } from "./chat/ChatPanel";
import { useChat } from "./chat/useChat";
import { DeskPanel } from "./desk/DeskPanel";
import { useDesk } from "./desk/useDesk";
import { useOperator } from "./plans/useOperator";
import { RigPanel } from "./rig/RigPanel";
import { useRig } from "./rig/useRig";
import { SetupPanel } from "./setup/SetupPanel";
import { useSetup } from "./setup/useSetup";
import { SendsPanel } from "./sends/SendsPanel";
import { TakeoverPanel } from "./takeover/TakeoverPanel";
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
  const setup = useSetup(desk);
  const plans = useOperator(desk);
  const chat = useChat(desk, plans);
  const tempo = useTempoBridge(plans);
  const connected = desk.link === "connected";
  const [tab, setTab] = useState<Tab>("Play");
  return (
    <main>
      <DeskPanel desk={desk} />
      <Tabs tab={tab} set={setTab} />
      <div className="tab" role="tabpanel" aria-label="Play" hidden={tab !== "Play"}>
        <ChatPanel chat={chat} connected={connected} />
        <TempoPanel tempo={tempo} plans={plans} connected={connected} />
        <SendsPanel rig={rig} plans={plans} connected={connected} />
        <TakeoverPanel rig={rig} plans={plans} connected={connected} />
      </div>
      <div className="tab" role="tabpanel" aria-label="Setup" hidden={tab !== "Setup"}>
        <SetupPanel desk={desk} setup={setup} />
        <RigPanel rig={rig} />
      </div>
    </main>
  );
}
