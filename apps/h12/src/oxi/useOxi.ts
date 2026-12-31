// The OXI's routes to the Mac over the H12 link (core/oxi.ts, through settings/useWriter.ts): reads whether OXI 1 and
// OXI 2 go to the Mac and whether Audition drums is on, and changes them. The H12 keeps them with the app closed.

import { useCallback } from "react";
import { OXI_ROUTES, OXI_SETTINGS, oxiState, setDrums, setToMac, type OxiPort } from "../core/oxi";
import { mapperFormatProblem } from "../core/status";
import { planned } from "../core/sync";
import type { HubState } from "../hub/useHub";
import { useWriter, type Wording, type WriterSpec } from "../settings/useWriter";

// The same firmware guard as targets and sync modes.
const SPEC: WriterSpec = { list: OXI_SETTINGS, backupKey: "h12.oxiBackup", guard: (hub) => mapperFormatProblem(hub.firmware) };

const wording = (what: string, on: boolean): Wording => {
  const to = `${what} ${on ? "on" : "off"}`;
  return { doing: `Turning ${to}`, done: `Turned ${to}`, stopped: `Stopped turning ${to}`,
    unchanged: `${what} is already ${on ? "on" : "off"}` };
};

export function useOxi(hub: HubState, note: (text: string) => void) {
  const { current, apply, ready, readProblem, busy, outcome } = useWriter(hub, SPEC, note);
  const sendToMac = useCallback((port: OxiPort, on: boolean) => {
    const { name } = OXI_ROUTES.find((r) => r.port === port)!;
    void apply(wording(`${name} to the Mac`, on), (c) => planned(setToMac(c, port, on)));
  }, [apply]);
  const audition = useCallback((on: boolean) => {
    void apply(wording("Audition drums", on), (c) => planned(setDrums(c, on)));
  }, [apply]);
  return { state: oxiState(current), ready, readProblem, busy, outcome, sendToMac, audition };
}

export type Oxi = ReturnType<typeof useOxi>;
