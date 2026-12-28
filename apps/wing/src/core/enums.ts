// The desk's lists the rig needs, from "WING Remote Protocols" (V3.0.5). Choices from a list are read and written by
// name. All to check on a real Wing Rack (docs/wing-spec.md); a correction should only need a change here.

// `/…/col`: 1–12.
export const COLOURS = [
  "gray blue", "medium blue", "dark blue", "turquoise", "green", "olive green", "yellow", "orange", "red", "coral", "pink", "mauve",
];
export const colourName = (n: number): string => COLOURS[n - 1] ?? `colour ${n}`;
export const colourNumber = (name: string): number | null => {
  const i = COLOURS.indexOf(name.trim().toLowerCase());
  return i < 0 ? null : i + 1;
};

// `/…/send/N/mode`: where a send is taken from. "GRP" makes the bus a subgroup.
export type Tap = "pre" | "post" | "group";
export const TAP_MODE: Record<Tap, string> = { pre: "PRE", post: "POST", group: "GRP" };
export const tapName = (mode: string): Tap => (Object.keys(TAP_MODE) as Tap[]).find((t) => TAP_MODE[t] === mode.toUpperCase()) ?? "post";

// `/…/preins/ins` and `/…/postins/ins`: "NONE" or "FX1" … "FX16".
export const NO_INSERT = "NONE";
export const insertName = (slot: number): string => `FX${slot}`;
export const insertSlot = (ins: string): number | null => {
  const m = /^FX(\d+)$/i.exec(ins.trim());
  return m ? Number(m[1]) : null;
};

// `/fx/N/mdl` when the slot is empty. The reverbs, delays and modulation effects only load in slots 1–8.
export const NO_MODEL = "NONE";
export const PREMIUM_FX_SLOTS = 8;

// Groups of sockets a channel can take its input from (`/…/in/conn/grp`), with how many each has.
export const SOURCE_GROUPS: Record<string, number> = {
  OFF: 0, LCL: 24, AUX: 8, A: 48, B: 48, C: 48, SC: 32, USB: 48, CRD: 64, MOD: 64, PLAY: 4, AES: 2, USR: 48, OSC: 2,
  BUS: 32, MAIN: 8, MTX: 16,
};
export const NO_SOURCE = "OFF";

// Groups of output sockets (`/io/out/<group>/<n>`), with how many each has.
export const OUTPUT_GROUPS: Record<string, number> = { LCL: 8, AUX: 8, A: 48, B: 48, C: 48, SC: 32, USB: 48, CRD: 64, MOD: 64, REC: 4, AES: 2 };
// The Rack's own analogue outputs, as the app names them. (Whether the Rack has the aux sockets is to check.)
export const LOCAL_OUTPUTS = [{ group: "LCL", label: "XLR out" }, { group: "AUX", label: "Aux out" }] as const;

// What an output carries (`/io/out/…/grp` and `/in`). A bus has two numbers in the "BUS" group, left then right.
export const OUTPUT_FROM_BUS = "BUS";
// The main mix is the first two of the "MAIN" group, left then right.
export const OUTPUT_FROM_MAIN = "MAIN";
// The monitor path is the "MON" group: phones are its first two, speakers its next two (read from the Rack's own
// names for them, "PHONES" and "SPEAKERS"). A soloed channel is heard there, not on the main mix.
export const OUTPUT_FROM_MONITOR = "MON";
// An FX slot's send is two numbers in the "SEND" group, left then right (the Rack names 9 and 10 "FX SEND 5").
export const OUTPUT_FROM_FX_SEND = "SEND";
export const fxSendSide = (slot: number, side: 0 | 1): number => slot * 2 - 1 + side;
// The effect that puts outboard gear in an FX slot: it returns from a socket (or a pair) the slot names.
export const EXTERNAL_MODEL = "EXT";
export const MONITOR_FIRST = { phones: 1, speakers: 3 } as const;
export type MonitorKind = keyof typeof MONITOR_FIRST;
export const busSide = (bus: number, side: 0 | 1): number => bus * 2 - 1 + side;
export const outputBus = (group: string, n: number): number | null => (group === OUTPUT_FROM_BUS && n >= 1 ? Math.ceil(n / 2) : null);
