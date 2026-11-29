// The difference between the rig file and the desk: every target whose desk value differs, grouped by area, plus the
// steps only a person can do (phantom power, gain). Pure: the desk's values come in through a lookup.

import type { DeskValue } from "./cache";
import { formatDb, sameLevel } from "./faderLaw";
import type { RigFile } from "./rigFile";
import { AREAS, type Area, type Target } from "./targets";

export interface Change extends Target {
  from: DeskValue | undefined; // undefined: the desk didn't answer
}

export interface SetupPlan {
  changes: Change[];
  byArea: Record<Area, Change[]>;
  unchanged: number;
  manual: string[];
}

export type Lookup = (address: string) => DeskValue | undefined;

// Levels are floats the desk stores in steps (and sends back as 32-bit floats), so they match on the step.
const isLevel = (v: DeskValue | undefined): v is number => typeof v === "number" && !Number.isInteger(v);
const withinTolerance = (got: number, want: DeskValue, tolerance: number) => typeof want === "number" && Math.abs(got - want) <= tolerance;

export function sameValue(got: DeskValue | undefined, want: DeskValue, tolerance?: number): boolean {
  if (typeof got !== "number") return got === want;
  if (tolerance !== undefined) return withinTolerance(got, want, tolerance);
  return isLevel(want) ? sameLevel(got, want) : got === (want as DeskValue);
}

function phantomSteps(rig: RigFile): string[] {
  return rig.sources
    .filter((s) => s.phantom)
    .map((s) => `${s.name}: phantom power, ${s.phantom} (switch it in X32-Edit; the app never does)`);
}

export function manualSteps(rig: RigFile): string[] {
  return [...phantomSteps(rig), ...rig.manual];
}

export function planSetup(targets: Target[], get: Lookup, manual: string[] = []): SetupPlan {
  const all = targets.map((t) => ({ ...t, from: get(t.param.address) }));
  const moved = new Set(all.filter((c) => !sameValue(c.from, c.value, c.tolerance)).map((c) => c.param.address));
  // A target reset by a change (parameters, when their effect's type changes) is written too, whatever it reads now.
  const changes = all.filter((c) => moved.has(c.param.address) || (c.resetBy !== undefined && moved.has(c.resetBy)));
  const byArea = Object.fromEntries(AREAS.map((a) => [a, changes.filter((c) => c.area === a)])) as Record<Area, Change[]>;
  return { changes, byArea, unchanged: targets.length - changes.length, manual };
}

// The changes in the order they're written: routing first, names last.
export const applyOrder = (changes: Change[]): Change[] => [...changes].sort((a, b) => a.step - b.step);

const showsAsDb = (v: DeskValue, type?: string): v is number => isLevel(v) || (type === "f" && typeof v === "number");

// How a value reads in the plan. Pass the param's type so a fader at 0 reads as -∞, not 0.
export function show(v: DeskValue | undefined, type?: string): string {
  if (v === undefined) return "(no answer)";
  if (showsAsDb(v, type)) return formatDb(v);
  return typeof v === "string" ? `"${v}"` : String(v);
}

// How a value of a change reads: in its own units if it has them ("1.8 s"), else as its address's type.
export const showOf = (w: { param: { type: string }; format?: (v: DeskValue) => string }, v: DeskValue | undefined): string =>
  v !== undefined && w.format ? w.format(v) : show(v, w.param.type);

const AREA_NAME: Record<Area, string> = {
  routing: "input routing", channels: "channels", buses: "buses", outputs: "outputs", fx: "FX", card: "USB card",
};
const EXAMPLES = 3;

// The plan in a few lines, for the chat: what differs by area, with a few examples each.
export function driftText(plan: SetupPlan): string {
  if (!plan.changes.length) return `The desk matches the rig file (${plan.unchanged} settings checked).`;
  const areas = AREAS.filter((a) => plan.byArea[a].length).map((a) => {
    const c = plan.byArea[a];
    const shown = c.slice(0, EXAMPLES).map((x) => `${x.what} (now ${showOf(x, x.from)})`).join("; ");
    return `- ${AREA_NAME[a]}: ${c.length} ${c.length === 1 ? "setting" : "settings"}, e.g. ${shown}`;
  });
  const n = plan.changes.length;
  return `${n} ${n === 1 ? "setting differs" : "settings differ"} from the rig file; ${plan.unchanged} match.\n${areas.join("\n")}\nThe Setup panel's Apply sets them (after a backup scene); the chat doesn't.`;
}
