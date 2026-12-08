// A performance read back from where it's kept (the editor's storage, or a file): checked field by field, since what
// comes back goes to the JV as bytes.

import { COMMON_SIZE, type Patch } from "./patch";
import { PART_NUMBERS, ROUTES, type PartSound, type PartSource, type Performance, type PerfPart } from "./performance";

type Json = Partial<Record<string, unknown>>;

const isObject = (v: unknown): v is Json => typeof v === "object" && v !== null;
const isByte = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 127;
const isBytes = (v: unknown): v is number[] => Array.isArray(v) && v.every(isByte);
const isPatch = (v: unknown): v is Patch => Array.isArray(v) && v.length === 5 && v.every(isBytes);
const isBus = (v: unknown) => isBytes(v) && v.length === COMMON_SIZE;

function jvSound(s: Json, name: string): PartSound | undefined {
  const { groupId, number } = s;
  return isByte(groupId) && isByte(number) ? { kind: "jv", groupId, number, name } : undefined;
}

// Where a patch came from, if it says so sensibly; anything else is no source.
function sourceFrom(v: unknown): PartSource | undefined {
  if (!isObject(v)) return undefined;
  if (v.kind === "file") return typeof v.path === "string" ? { kind: "file", path: v.path } : undefined;
  const slot = v.slot;
  const inSet = v.kind === "set" && (v.path === null || typeof v.path === "string") && Number.isInteger(slot);
  return inSet ? { kind: "set", path: v.path as string | null, slot: slot as number } : undefined;
}

function soundFrom(v: unknown): PartSound | undefined {
  if (!isObject(v) || typeof v.name !== "string") return undefined;
  if (v.kind === "jv") return jvSound(v, v.name);
  if (v.kind !== "patch" || !isPatch(v.patch)) return undefined;
  const source = sourceFrom(v.source);
  return { kind: "patch", name: v.name, patch: v.patch, ...(source && { source }) };
}

const NUMBER_FIELDS = ["level", "pan", "coarse", "fine", "route", "send", "chorus", "reverb", "keyLow", "keyHigh"] as const;
type Numbers = Pick<PerfPart, (typeof NUMBER_FIELDS)[number]>;

function numbersFrom(p: Json): Numbers | undefined {
  const allBytes = NUMBER_FIELDS.every((f) => isByte(p[f]));
  const numbers = Object.fromEntries(NUMBER_FIELDS.map((f) => [f, p[f]])) as unknown as Numbers;
  return allBytes && numbers.route < ROUTES.length ? numbers : undefined;
}

function partFrom(v: unknown): PerfPart | undefined {
  if (!isObject(v)) return undefined;
  const sound = soundFrom(v.sound);
  const numbers = numbersFrom(v);
  return sound && numbers ? { ...numbers, on: v.on !== false, sound } : undefined;
}

function partsFrom(v: unknown): PerfPart[] | undefined {
  if (!Array.isArray(v) || v.length !== PART_NUMBERS.length) return undefined;
  const parts = v.map(partFrom);
  return parts.every(Boolean) ? (parts as PerfPart[]) : undefined;
}

const busesFrom = (v: unknown) => (Array.isArray(v) && v.length === 3 && v.every(isBus) ? (v as number[][]) : undefined);

// A performance, or undefined if it isn't one.
export function performanceFrom(json: unknown): Performance | undefined {
  if (!isObject(json) || typeof json.name !== "string") return undefined;
  const parts = partsFrom(json.parts);
  const buses = busesFrom(json.buses);
  return parts && buses ? { name: json.name, parts, buses } : undefined;
}

export const PERFORMANCE_EXT = ".jvperf";

// The text of a performance. Always the same text for the same performance (the fields in the order they are read
// back in), so what is in a file can be compared with what is open.
export const performanceToJson = (perf: Performance) => JSON.stringify(performanceFrom(perf) ?? perf);

// A file's text as a performance; undefined if it isn't one.
export function performanceFromJson(text: string): Performance | undefined {
  try {
    return performanceFrom(JSON.parse(text));
  } catch {
    return undefined;
  }
}
