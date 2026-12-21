// The fake desk's FX slots: a slot has its model, its mix, and the loaded model's own parameters, which are replaced
// when the model changes (from the app's effects catalogue; each starts at the bottom of its range, or its first
// choice). Loaded by plain Node as well, so it imports with .ts extensions and uses only erasable TypeScript.

import effectsCatalog from "../src/core/effectsCatalog.json" with { type: "json" };
import type { OscArg } from "@synth-editors/osc";

type Values = Map<string, OscArg>;
interface CatalogParam {
  name: string;
  type: string;
  min?: number;
  choices?: string[];
}
const CATALOG = effectsCatalog.effects as { code: string; params: CatalogParam[] }[];

const MODEL = /^\/fx\/(\d+)\/mdl$/;
const KEPT = new Set(["mdl", "fxmix"]);
const leaf = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

const paramsOf = (model: string): CatalogParam[] => CATALOG.find((e) => e.code === model)?.params ?? [];

function startValue(x: CatalogParam): OscArg {
  if (x.type === "choice") return { type: "s", value: x.choices?.[0] ?? "" };
  if (x.type === "int") return { type: "i", value: x.min ?? 0 };
  return { type: "f", value: x.type === "level" ? 0 : (x.min ?? 0) };
}

// The slot whose model this address is, if it is one.
export function modelSlot(address: string): number | null {
  const m = MODEL.exec(address);
  return m ? Number(m[1]) : null;
}

// Replace a slot's parameters with its model's.
export function loadModel(values: Values, slot: number): void {
  const base = `/fx/${slot}/`;
  for (const path of [...values.keys()]) if (path.startsWith(base) && !KEPT.has(leaf(path))) values.delete(path);
  const model = String(values.get(`${base}mdl`)?.value ?? "");
  for (const x of paramsOf(model)) values.set(base + x.name, startValue(x));
}

// A parameter's choices, if the address is a choice of the model its slot holds.
export function fxChoices(values: Values, path: string): string[] | undefined {
  const m = /^\/fx\/(\d+)\/([^/]+)$/.exec(path);
  if (!m || KEPT.has(m[2]!)) return undefined;
  const model = String(values.get(`/fx/${m[1]}/mdl`)?.value ?? "");
  return paramsOf(model).find((x) => x.name === m[2])?.choices;
}
