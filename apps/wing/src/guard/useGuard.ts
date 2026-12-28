// The routing guard's state: once the desk is read, it reads the routing the rig file asks for, then looks again
// whenever the desk says something changed (and every so often, in case a change went unannounced). What has moved
// can be put back through the applier, which writes only what Setup may and reads every value back.

import { useCallback, useEffect, useMemo, useState } from "react";
import { applyChanges } from "../core/applier";
import type { DeskCache } from "../core/cache";
import type { DeskLink } from "../core/link";
import { readAll } from "../core/reader";
import type { RigFile } from "../core/rigFile";
import { driftKey, routingDrift, routingTargets } from "../core/routingGuard";
import { desiredTargets, SETUP_ALLOWED, showOf, type Change } from "../core/setupPlan";
import { deskReady, type Desk } from "../desk/useDesk";
import { loadRigFile } from "../setup/useSetup";

export interface Guard {
  drift: Change[]; // what to show: empty when nothing has moved, or what moved was ignored
  busy: boolean;
  failure: string | null; // why the last "put back" stopped
  restore: () => Promise<void>;
  ignore: () => void;
}

const SETTLE_MS = 300; // a change on the desk often arrives as several values
export const REREAD_MS = 60_000;

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

function studioRig(): RigFile | null {
  const loaded = loadRigFile();
  return "rig" in loaded ? loaded.rig : null;
}

const driftNow = (rig: RigFile, cache: DeskCache): Change[] => routingDrift(desiredTargets(rig, (a) => cache.get(a)), (a) => cache.get(a));

// Reads the guarded settings now and every minute, and looks again a moment after any value changes. Returns how to
// stop.
function watch(rig: RigFile, client: DeskLink, cache: DeskCache, look: () => void): () => void {
  let stopped = false;
  let settle: ReturnType<typeof setTimeout> | undefined;
  const read = async () => {
    await readAll(client, routingTargets(desiredTargets(rig, (a) => cache.get(a))).map((t) => t.param));
    if (!stopped) look();
  };
  void read();
  const every = setInterval(() => void read(), REREAD_MS);
  const off = cache.onChange(() => {
    clearTimeout(settle);
    settle = setTimeout(look, SETTLE_MS);
  });
  return () => {
    stopped = true;
    clearInterval(every);
    clearTimeout(settle);
    off();
  };
}

// What has moved, while `active`; the second value looks again now.
function useDrift(rig: RigFile | null, client: DeskLink | null, cache: DeskCache, active: boolean): [Change[], () => void] {
  const [drift, setDrift] = useState<Change[]>([]);
  const look = useCallback(() => {
    if (rig) setDrift(driftNow(rig, cache));
  }, [rig, cache]);
  const watching = active ? client : null;
  useEffect(() => (rig && watching ? watch(rig, watching, cache, look) : undefined), [rig, watching, cache, look]);
  return [drift, look];
}

// Writes the rig file's values back; says why it stopped, or null when every value read back.
async function putBack(client: DeskLink, drift: Change[]): Promise<string | null> {
  try {
    const io = { read: client.read.bind(client), write: client.write.bind(client) };
    const first = (await applyChanges(io, drift, SETUP_ALLOWED)).mismatches[0];
    return first ? `${first.change.what} reads back as ${showOf(first.change, first.got)}, not ${showOf(first.change, first.change.value)}.` : null;
  } catch (e) {
    return message(e);
  }
}

// `paused` while something else is writing the routing (Setup's Apply), so half-written settings aren't called drift.
export function useGuard(desk: Desk, paused: boolean): Guard {
  const rig = useMemo(studioRig, []);
  const { client } = desk;
  const active = deskReady(desk) && !paused;
  const [drift, look] = useDrift(rig, client, desk.cache, active);
  const [ignored, setIgnored] = useState("");
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);

  const restore = useCallback(async () => {
    if (!client) return;
    setBusy(true);
    setFailure(await putBack(client, drift));
    setBusy(false);
    look();
  }, [client, drift, look]);

  const ignore = useCallback(() => setIgnored(driftKey(drift)), [drift]);
  const shown = active && driftKey(drift) !== ignored ? drift : [];
  return { drift: shown, busy, failure, restore, ignore };
}
