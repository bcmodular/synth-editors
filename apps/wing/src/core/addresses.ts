// Every OSC address the app uses, built from typed parts so no other module writes address strings by hand.
// Addresses come from Behringer's "WING Remote Protocols" and Patrick-Gilles Maillot's WING documents
// (docs/wing-spec.md lists what is still to check on a real desk); a correction should only need a change here.
//
// Unlike the X32: numbers aren't padded (/ch/1, not /ch/01), a strip is mono or stereo in itself (no linked pairs),
// levels are in dB, and a mute is 1 when muted.

export type StripKind = "ch" | "aux" | "bus" | "main";
// Strips that send to buses: channels and aux inputs.
export type InputKind = "ch" | "aux";

export interface Strip {
  kind: StripKind;
  n: number; // 1-based, as the desk shows it
}

// How many of each the Wing has (the Rack has the full-size desk's mix engine).
export const STRIP_COUNT: Record<StripKind, number> = { ch: 40, aux: 8, bus: 16, main: 4 };
export const FX_SLOTS = 16;
export const DCA_COUNT = 16;
export const MUTE_GROUPS = 8;

// A value on the desk: its address and the OSC type it's written with.
export interface Param {
  address: string;
  type: "i" | "f" | "s";
}

export const p = (address: string, type: Param["type"]): Param => ({ address, type });
// 1 to max, whole numbers only.
const inRange = (n: number, max: number) => Number.isInteger(n) && Math.min(Math.max(n, 1), max) === n;

export const strip = (kind: StripKind, n: number): Strip => {
  if (!inRange(n, STRIP_COUNT[kind])) throw new Error(`No ${kind} ${n} on the Wing`);
  return { kind, n };
};

export const stripPath = (s: Strip): string => `/${s.kind}/${s.n}`;

export const config = (s: Strip) => ({
  name: p(`${stripPath(s)}/name`, "s"),
  icon: p(`${stripPath(s)}/icon`, "i"),
  color: p(`${stripPath(s)}/col`, "i"),
});

const isInput = (s: Strip): s is Strip & { kind: InputKind } => s.kind === "ch" || s.kind === "aux";

// Where a channel or aux input takes its signal from: a source group ("LCL", "A", "USB"; enums.ts) and a number in
// it. Each has a main and an alternate source, and a switch between them. A channel set to follow the desk's global
// switch (ALT_SWITCH; "Global" on the desk, where the other choice is "Individual") goes with that one instead.
export function input(s: Strip) {
  if (!isInput(s)) throw new Error(`${s.kind} ${s.n} has no input source`);
  const base = `${stripPath(s)}/in`;
  return {
    group: p(`${base}/conn/grp`, "s"),
    n: p(`${base}/conn/in`, "i"),
    altGroup: p(`${base}/conn/altgrp`, "s"),
    altN: p(`${base}/conn/altin`, "i"),
    useAlt: p(`${base}/set/altsrc`, "i"),
    followsGlobal: p(`${base}/set/srcauto`, "i"),
    // "Customisation link": 1 (the desk's default) shows the source's name, colour and icon on the strip in place
    // of the strip's own. A socket's are blank, so a strip named by the app shows nothing until this is 0.
    looksFromSource: p(`${stripPath(s)}/clink`, "i"),
  };
}

// A send from a channel or aux input to a mix bus.
export function send(from: Strip, bus: number) {
  if (!isInput(from)) throw new Error("Only channels and aux inputs are sent to buses here");
  strip("bus", bus);
  const base = `${stripPath(from)}/send/${bus}`;
  return {
    on: p(`${base}/on`, "i"),
    level: p(`${base}/lvl`, "f"), // dB, -144 (off) to +10
    mode: p(`${base}/mode`, "s"), // tap point: "PRE", "POST" or "GRP" (enums.ts)
  };
}

// A strip's assignment to a main bus (main 1 is the main mix), and its level there.
export function mainSend(from: Strip, main = 1) {
  if (from.kind === "main") throw new Error("A main bus isn't sent to a main bus");
  strip("main", main);
  const base = `${stripPath(from)}/main/${main}`;
  return { on: p(`${base}/on`, "i"), level: p(`${base}/lvl`, "f") };
}

// Insert points: one before a strip's processing and one after (aux inputs only have the first). `slot` names what
// is inserted: "NONE" or an FX slot ("FX1" … "FX16"). An FX slot is on one strip at a time.
export type InsertPoint = "pre" | "post";
export const INSERT_POINTS: InsertPoint[] = ["pre", "post"];

export const insertPoints = (kind: StripKind): InsertPoint[] => (kind === "aux" ? ["pre"] : INSERT_POINTS);

export function insert(s: Strip, point: InsertPoint) {
  if (!insertPoints(s.kind).includes(point)) throw new Error(`${s.kind} ${s.n} has no ${point} insert`);
  const base = `${stripPath(s)}/${point}ins`;
  return { on: p(`${base}/on`, "i"), slot: p(`${base}/ins`, "s") };
}

export function fx(slot: number) {
  if (!inRange(slot, FX_SLOTS)) throw new Error(`No FX slot ${slot}`);
  return {
    model: p(`/fx/${slot}/mdl`, "s"), // "NONE", "HALL", "ST-DL" …
    mix: p(`/fx/${slot}/fxmix`, "f"), // 0-100 %
    // While the External effect is loaded: the socket its return comes from, and whether that is one socket or a pair.
    external: { group: p(`/fx/${slot}/egrp`, "s"), n: p(`/fx/${slot}/ein`, "i"), mode: p(`/fx/${slot}/emode`, "s") },
    // A model's own parameters, by name ("time", "dcy"): they exist only while that model is loaded.
    par: (name: string) => p(`/fx/${slot}/${name}`, "f"),
  };
}

// A strip's own mute (1 = muted) and fader (dB).
export const mute = (s: Strip): Param => p(`${stripPath(s)}/mute`, "i");
export const fader = (s: Strip): Param => p(`${stripPath(s)}/fdr`, "f");
// A strip's DCA and mute group memberships, as the desk writes them: "#D1,#M3".
export const tags = (s: Strip): Param => p(`${stripPath(s)}/tags`, "s");
export const dca = (n: number) => ({ mute: p(`/dca/${n}/mute`, "i"), fader: p(`/dca/${n}/fdr`, "f") });
export const muteGroup = (n: number): Param => p(`/mgrp/${n}/mute`, "i"); // 1 = the group's mute is on

// A physical input socket's own settings. Only its width is used: "M" (mono), "ST" (stereo with the next socket) or
// "M/S". Its gain and phantom power are here too on the desk, and the app never writes them.
export const inputSocket = (socket: { group: string; n: number }) => ({
  mode: p(`/io/in/${socket.group}/${socket.n}/mode`, "s"),
  name: p(`/io/in/${socket.group}/${socket.n}/name`, "s"), // an FX slot has no name: an insert's return socket carries it
});

// The speakers' level on the monitor path, in dB. (The phones' is the knob on the Rack: `/cfg/mon/1/$lvl`, read-only.)
export const SPEAKER_LEVEL = p("/cfg/mon/2/lvl", "f");

// The desk's Phones / Speaker / Both switch: "PH", "SPK" or "PH+SPK". It switches each monitor path on, not only where
// a solo is heard: on "PH" the speakers' path is fully down whatever its level, and on "SPK" the phones' is.
export const MONITOR_PATHS = p("/cfg/solo/mon", "s");
export const BOTH_MONITOR_PATHS = "PH+SPK";

// Physical outputs: a group of sockets ("LCL", "AUX", "USB"; enums.ts) and a number in it. Each takes a source
// group ("BUS", "MAIN", "OFF") and a number in that.
export const output = (group: string, n: number) => ({
  group: p(`/io/out/${group}/${n}/grp`, "s"),
  n: p(`/io/out/${group}/${n}/in`, "i"),
});

// Messages that aren't values: the desk's identity (it may answer on "/*"), and asking to be told of changes, each
// as one value of its own type. The desk has one subscription for all OSC clients, lasting 10 s.
// The desk's global switch between main and alternate inputs (SETUP, Audio, Input Select): 1 puts every channel that
// follows it on its alternate input.
export const ALT_SWITCH = p("/io/altsw", "i");

export const INFO = "/?";
export const INFO_REPLIES = ["/?", "/*"];
export const SUBSCRIBE = "/*S";
