// A bus (EFX A, B or C; the chorus and reverb are kept with bus A) is a Patch Common block, so the patch editor's own
// sections edit it: this gives them the performance's block as a patch to work on.

import { useMemo } from "react";
import { setParam, type Patch } from "../core/patch";
import type { ParamDef } from "../core/params";
import { setBus, type Performance } from "../core/performance";
import { demoPatch } from "../editor/demoPatch";
import type { EditorApi } from "../editor/EditorContext";
import type { Performances } from "./usePerformances";

const TONES = demoPatch().slice(1); // only the Common block means anything
export const busPatch = (perf: Performance, bus: number): Patch => [perf.buses[bus]!, ...TONES];

// The patch editor's controls, working on a bus: an edit to Patch Common changes the bus.
// `what`: the undo step's name.
export function useBusEditor(perf: Performance, bus: number, update: Performances["update"], what: string): EditorApi {
  return useMemo(() => ({
    patch: busPatch(perf, bus),
    setValue: (def: ParamDef, value: number) => {
      if (def.block === "common") update((p) => setBus(p, bus, setParam(busPatch(p, bus), def, value)[0]!), what);
    },
    sendParam: () => {},
    resync: () => {},
  }), [perf, bus, update, what]);
}
