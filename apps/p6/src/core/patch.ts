// A granular patch: every parameter's CC value. The P-6 can't report its settings, so the app's copy is the
// reference; sending a patch sends every CC.

import { clampCc, isStepped, PARAMS, PARAM_BY_ID } from "./params";

export type Patch = Record<string, number>;

export const initPatch = (): Patch => Object.fromEntries(PARAMS.map((p) => [p.id, p.default]));

// Control change on a 1-based channel.
export const ccMessage = (channel: number, cc: number, value: number): number[] => [0xb0 | ((channel - 1) & 15), cc & 127, clampCc(value)];

export const patchMessages = (patch: Patch, channel: number): number[][] =>
  PARAMS.map((p) => ccMessage(channel, p.cc, patch[p.id] ?? p.default));

// A patch read from a file: unknown keys dropped, missing ones defaulted, values clamped.
export function cleanPatch(raw: unknown): Patch {
  const src = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = initPatch();
  for (const [k, v] of Object.entries(src)) if (PARAM_BY_ID.has(k) && typeof v === "number" && Number.isFinite(v)) out[k] = clampCc(v);
  return out;
}

// `from` blended towards `to` by `amount` (0–1). Stepped values snap at halfway.
export function morph(from: Patch, to: Patch, amount: number): Patch {
  const t = Math.max(0, Math.min(1, amount));
  const out: Patch = {};
  for (const p of PARAMS) {
    const a = from[p.id] ?? p.default;
    const b = to[p.id] ?? p.default;
    out[p.id] = isStepped(p) ? (t < 0.5 ? a : b) : clampCc(a + (b - a) * t);
  }
  return out;
}

// The parameters whose values differ, for sending only what changed.
export const changedIds = (a: Patch, b: Patch) => PARAMS.filter((p) => a[p.id] !== b[p.id]).map((p) => p.id);

export const samePatch = (a: Patch, b: Patch) => changedIds(a, b).length === 0;
