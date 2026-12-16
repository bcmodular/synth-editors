// Wing chat control (docs/wing-spec.md), a port of apps/x32 in progress: so far the connection to the desk and the
// rig the app works out from it. Sends, the chat, setup from a rig file and the rest follow in the spec's build order.

import { DeskPanel } from "./desk/DeskPanel";
import { useDesk } from "./desk/useDesk";
import { RigPanel } from "./rig/RigPanel";
import { useRig } from "./rig/useRig";

export function App() {
  const desk = useDesk();
  const rig = useRig(desk.cache);
  return (
    <main>
      <DeskPanel desk={desk} />
      <RigPanel rig={rig} />
    </main>
  );
}
