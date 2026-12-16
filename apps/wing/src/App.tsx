// Wing chat control (docs/wing-spec.md), a port of apps/x32 in progress: so far the connection to the desk and the
// rig the app works out from it, and loading and setting effects. Sends, the chat, setup from a rig file and the rest
// follow in the spec's build order.

import { DeskPanel } from "./desk/DeskPanel";
import { EffectsPanel } from "./effects/EffectsPanel";
import { useOperator } from "./plans/useOperator";
import { useDesk } from "./desk/useDesk";
import { RigPanel } from "./rig/RigPanel";
import { useRig } from "./rig/useRig";

export function App() {
  const desk = useDesk();
  const rig = useRig(desk.cache);
  const plans = useOperator(desk);
  return (
    <main>
      <DeskPanel desk={desk} />
      <RigPanel rig={rig} />
      <EffectsPanel desk={desk} rig={rig} plans={plans} />
    </main>
  );
}
