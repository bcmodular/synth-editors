// The rig file check for the chat (check_rig): read what the rig file covers, then say what differs. Applying stays
// in the Setup panel.

import { driftText } from "../core/setupPlan";
import { deskReady, type Desk } from "../desk/useDesk";
import { loadRigFile, readPlan } from "./useSetup";

export async function checkRigNow(desk: Desk): Promise<{ text: string; kind: string }> {
  const loaded = loadRigFile();
  if ("error" in loaded) return { text: loaded.error, kind: "error" };
  if (!deskReady(desk)) return { text: "The desk isn't connected, or is still being read.", kind: "offline" };
  return { text: driftText(await readPlan(desk, loaded.rig)), kind: "state" };
}
