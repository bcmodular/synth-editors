// The settings of every loaded effect, read into the cache. The full read of the desk only takes each slot's model
// and mix, so a slot's own parameters are read once its model is known, and again when the model changes; after that
// the desk's notifications keep them current. The Tempo panel and the chat work from them.

import { useEffect } from "react";
import { findEffect } from "../core/effects";
import { fxParam } from "../core/fxPlanner";
import { readAll } from "../core/reader";
import type { Rig } from "../core/rig";
import { deskReady, type Desk } from "../desk/useDesk";

export function useLoadedSettings(desk: Desk, rig: Rig): void {
  const { client } = desk;
  const ready = deskReady(desk); // after the full read, not in its way
  const models = rig.fx.map((f) => f.model).join(",");
  useEffect(() => {
    if (!client || !ready) return;
    const abort = new AbortController();
    const params = models.split(",").flatMap((model, i) => (findEffect(model)?.params ?? []).map((x) => fxParam(i + 1, x)));
    if (params.length) void readAll(client, params, undefined, abort.signal);
    return () => abort.abort();
  }, [client, ready, models]);
}
