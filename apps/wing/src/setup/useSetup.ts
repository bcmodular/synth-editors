// The Setup panel's state: check the desk against the rig file (reads only), then apply the chosen areas through the
// applier, which reads every value back.

import { useCallback, useMemo, useState } from "react";
import studio from "../../rig/studio.json";
import { applyChanges, type ApplyResult } from "../core/applier";
import { readAll } from "../core/reader";
import type { Lookup } from "../core/rig";
import { parseRigFile, type RigFile } from "../core/rigFile";
import { desiredTargets, planSetup, SETUP_ALLOWED, type Area, type SetupPlan } from "../core/setupPlan";
import { deskReady, type Desk } from "../desk/useDesk";

export type SetupState =
  | { kind: "idle" }
  | { kind: "checking"; done: number; total: number }
  | { kind: "planned"; plan: SetupPlan }
  | { kind: "applying"; total: number }
  | { kind: "done"; result: ApplyResult }
  | { kind: "error"; message: string };

export interface Setup {
  state: SetupState;
  check: () => Promise<void>;
  apply: (areas: Area[]) => Promise<void>;
}

export function loadRigFile(): { rig: RigFile } | { error: string } {
  try {
    return { rig: parseRigFile(studio) };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

// Reads everything the rig file covers (some of it isn't in the connect-time read: the input sockets' widths), then
// says what differs.
export async function readPlan(desk: Desk, rig: RigFile, onProgress?: (done: number, total: number) => void): Promise<SetupPlan> {
  const get: Lookup = (a) => desk.cache.get(a);
  const params = desiredTargets(rig, get).map((t) => t.param);
  await readAll(desk.client!, params, (p) => onProgress?.(p.done, p.total));
  return planSetup(desiredTargets(rig, get), get, rig.manual);
}

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

export function useSetup(desk: Desk): Setup {
  const loaded = useMemo(loadRigFile, []);
  const [state, setState] = useState<SetupState>(() => ("error" in loaded ? { kind: "error", message: loaded.error } : { kind: "idle" }));

  const check = useCallback(async () => {
    if ("error" in loaded || !deskReady(desk)) return;
    setState({ kind: "checking", done: 0, total: 0 });
    try {
      setState({ kind: "planned", plan: await readPlan(desk, loaded.rig, (done, total) => setState({ kind: "checking", done, total })) });
    } catch (e) {
      setState({ kind: "error", message: message(e) });
    }
  }, [loaded, desk]);

  const apply = useCallback(async (areas: Area[]) => {
    if (state.kind !== "planned" || !desk.client) return;
    const changes = state.plan.changes.filter((c) => areas.includes(c.area));
    setState({ kind: "applying", total: changes.length });
    try {
      const client = desk.client;
      const io = { read: client.read.bind(client), write: client.write.bind(client) };
      setState({ kind: "done", result: await applyChanges(io, changes, SETUP_ALLOWED) });
    } catch (e) {
      setState({ kind: "error", message: message(e) });
    }
  }, [state, desk.client]);

  return { state, check, apply };
}
