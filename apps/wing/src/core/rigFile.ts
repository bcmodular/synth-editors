// The rig file (apps/wing/rig/studio.json), read and checked: the studio's intended setup, as written by a person.
// What the app can't set from it (phantom power, preamp gain, the choice of effects) comes out as
// steps to do by hand.

import { FX_SLOTS, strip, STRIP_COUNT, type Strip } from "./addresses";
import { colourNumber, SOURCE_GROUPS, type MonitorKind, type Tap } from "./enums";

export interface Socket {
  group: string; // "LCL", "USB"
  n: number; // the first socket
  stereo: boolean; // a pair: n and n + 1
}

export interface RigSource {
  strip: Strip;
  name: string;
  colour: number | null;
  socket: Socket | null;
  phantom: string | null; // a note for a person; the app never switches it
  // Its recording track: the USB outputs that carry its socket to the DAW, and the same USB inputs back as the
  // channel's alternate input.
  track: Socket | null;
}

// A mix recorded as heard: a pair of USB outputs carrying the main mix or a bus.
export interface RigUsbMix {
  first: number; // the pair's first USB output
  bus: number | null; // null: the main mix
}

export interface RigBus {
  bus: number;
  name: string;
  colour: number | null;
  tap: Tap | null;
  levelDb: number | null;
  main: boolean; // goes to the main mix (the effect buses); a feed to a device doesn't
  outputs: number[]; // XLR outs: one (the bus's left side) or a pair
  notFrom: Strip[]; // inputs whose send to this bus stays off: the device the bus feeds, which would loop
}

// A pair of sockets on the monitor path: the speakers (with the level the desk sends them at, if given) or the phones.
export interface RigMonitor {
  kind: MonitorKind;
  group: "LCL" | "AUX";
  first: number;
  label: string; // as the file writes it: "XLR out 1-2"
  levelDb: number | null;
}

export interface RigFx {
  slot: number;
  bus: number; // the bus the slot is inserted on
}

// Outboard gear in an FX slot (the desk's External effect): sent from XLR outs, returned on a socket. The slot is
// then inserted on one strip at a time, by whoever is mixing.
export interface RigExternal {
  slot: number;
  name: string;
  send: number[]; // XLR outs: one (the send's left side) or a pair
  back: Socket; // where it returns
}

export interface RigFile {
  sources: RigSource[];
  spareChannels: Strip[];
  spareBuses: number[];
  buses: RigBus[];
  fx: RigFx[];
  externals: RigExternal[];
  usbMixes: RigUsbMix[];
  monitors: RigMonitor[];
  mainOutputs: number[]; // XLR outs carrying the main mix, left then right
  manual: string[];
}

export class RigFileError extends Error {}

const fail = (why: string): never => {
  throw new RigFileError(`Rig file: ${why}`);
};

type Json = Record<string, unknown>;
const list = (v: unknown): Json[] => (Array.isArray(v) ? (v as Json[]) : []);
const text = (v: unknown): string => (typeof v === "string" ? v.trim() : "");

// "17-18" → [17, 18]; "4" → [4].
function span(numbers: string): number[] {
  const m = /^(\d+)(?:-(\d+))?$/.exec(numbers.trim());
  if (!m) return fail(`"${numbers}" isn't a number or a range`);
  const [from, to] = [Number(m[1]), Number(m[2] ?? m[1])];
  if (to < from) return fail(`"${numbers}" runs backwards`);
  return Array.from({ length: to - from + 1 }, (_, i) => from + i);
}

// "ch 3", "aux 1" or "ch 18-20".
function strips(written: string): Strip[] {
  const m = /^(ch|aux)\s+(.+)$/i.exec(written.trim());
  if (!m) return fail(`"${written}" isn't a channel or an aux input`);
  const kind = m[1]!.toLowerCase() as "ch" | "aux";
  return span(m[2]!).map((n) => (n >= 1 && n <= STRIP_COUNT[kind] ? strip(kind, n) : fail(`the Wing has no ${kind} ${n}`)));
}

// "LCL 17-18", "USB 5".
function socket(written: string): Socket | null {
  if (!written) return null;
  const m = /^([A-Z]+)\s+(.+)$/.exec(written.trim());
  const count = m ? SOURCE_GROUPS[m[1]!] : undefined;
  if (!m || count === undefined) return fail(`"${written}" isn't an input socket (LCL 1, USB 3-4)`);
  const numbers = span(m[2]!);
  if (numbers.length > 2 || numbers.at(-1)! > count) return fail(`"${written}" isn't one socket or a pair the desk has`);
  return { group: m[1]!, n: numbers[0]!, stereo: numbers.length === 2 };
}

// One source or bus as the file writes it, with its name for the error messages.
interface Entry {
  name: string;
  raw: Json;
}

function colour({ name, raw }: Entry): number | null {
  if (raw.colour === undefined) return null;
  return colourNumber(text(raw.colour)) ?? fail(`${name} has a colour the desk doesn't, "${text(raw.colour)}"`);
}

// "USB 27-28": as wide as the source's socket.
function track({ name, raw }: Entry, from: Socket | null): Socket | null {
  const t = socket(text(raw.track));
  if (!t) return null;
  if (t.group !== "USB") return fail(`${name}'s track must be on USB`);
  if (!from || from.stereo !== t.stereo) return fail(`${name}'s track must be as wide as its socket`);
  return t;
}

function source(s: Json): RigSource {
  const [one, ...more] = strips(text(s.strip));
  const name = text(s.name);
  if (!one || more.length) return fail(`"${text(s.strip)}" must be one strip: a stereo source is one channel on the Wing`);
  if (!name) return fail(`${text(s.strip)} has no name`);
  const from = socket(text(s.socket));
  return { strip: one, name, colour: colour({ name, raw: s }), socket: from, phantom: text(s.phantom) || null, track: track({ name, raw: s }, from) };
}

const TAPS: Tap[] = ["pre", "post"];

function tap({ name, raw }: Entry): Tap | null {
  if (raw.tap === undefined) return null;
  return TAPS.find((t) => t === text(raw.tap)) ?? fail(`${name} has a tap that isn't pre or post`);
}

function level({ name, raw }: Entry): number | null {
  if (raw.level === undefined) return null;
  const m = /^([+-]?\d+(?:\.\d+)?)\s*dB$/i.exec(text(raw.level));
  return m ? Number(m[1]) : fail(`${name} has a level that isn't in dB, "${text(raw.level)}"`);
}

const XLR_OUTS = 8;
const onTheRack = (outs: number[]): boolean => outs.length <= 2 && outs.every((n) => n >= 1 && n <= XLR_OUTS);

// "XLR out 5-6" → [5, 6].
function xlrOuts({ name, raw }: Entry): number[] {
  if (raw.output === undefined) return [];
  const m = /^XLR out\s+(.+)$/i.exec(text(raw.output));
  const numbers = m ? span(m[1]!) : fail(`${name} goes to "${text(raw.output)}", which isn't an XLR out`);
  return onTheRack(numbers) ? numbers : fail(`${name} goes to XLR outs the Rack doesn't have`);
}

// A whole number from 1 to max.
const within = (n: unknown, max: number): n is number => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= max;

const busNumber = (n: unknown): number => (within(n, STRIP_COUNT.bus) ? n : fail(`bus ${String(n)} isn't a bus the Wing has`));

// "notFrom": "ch 14", or a list of them.
const notFrom = (b: Json): Strip[] => (Array.isArray(b.notFrom) ? b.notFrom : b.notFrom === undefined ? [] : [b.notFrom]).flatMap((s) => strips(text(s)));

function bus(b: Json): RigBus {
  const name = text(b.name);
  const n = busNumber(b.bus);
  if (!name) return fail(`bus ${n} has no name`);
  const entry = { name, raw: b };
  return { bus: n, name, colour: colour(entry), tap: tap(entry), levelDb: level(entry), main: b.main === true, outputs: xlrOuts(entry), notFrom: notFrom(b) };
}

function effect(f: Json): RigFx {
  const m = /^bus\s+(\d+)$/i.exec(text(f.on));
  if (!m || !within(f.slot, FX_SLOTS)) return fail(`FX ${String(f.slot)} on "${text(f.on)}" isn't an FX slot on a bus`);
  return { slot: f.slot, bus: busNumber(Number(m[1])) };
}

// { "slot": 5, "name": "King Rat", "send": "XLR out 4", "return": "LCL 23" }
function external(e: Json): RigExternal {
  const name = text(e.name);
  if (!name || !within(e.slot, FX_SLOTS)) return fail(`the insert "${name}" needs a name and an FX slot, not ${String(e.slot)}`);
  const send = xlrOuts({ name, raw: { output: e.send } });
  const back = socket(text(e.return));
  const width = back ? (back.stereo ? 2 : 1) : 0;
  if (!back || send.length !== width) return fail(`${name} needs a send and a return of the same width`);
  return { slot: e.slot, name, send, back };
}

// The front headphone jack is aux out 7-8 on the Rack.
const FRONT_PHONES = { group: "AUX", first: 7 } as const;

function monitorSockets(entry: Entry): Pick<RigMonitor, "group" | "first"> {
  if (/^front phones$/i.test(text(entry.raw.output))) return FRONT_PHONES;
  const outs = xlrOuts(entry);
  return outs.length === 2 && outs[1] === outs[0]! + 1 ? { group: "LCL", first: outs[0]! } : fail(`${entry.name} needs a pair of XLR outs or "front phones"`);
}

// { "output": "XLR out 1-2", "source": "monitor speakers", "level": "0 dB" }; other sources are the buses' own.
function monitors(outputs: Json[]): RigMonitor[] {
  return outputs.flatMap((o) => {
    const m = /^monitor (speakers|phones)$/i.exec(text(o.source));
    if (!m) return [];
    const entry = { name: `the monitor ${m[1]!.toLowerCase()}`, raw: o };
    return [{ kind: m[1]!.toLowerCase() as MonitorKind, ...monitorSockets(entry), label: text(o.output), levelDb: level(entry) }];
  });
}

// { "output": "XLR out 1-2", "source": "main" }: the main mix straight to a pair of XLR outs.
function mainOutputs(outputs: Json[]): number[] {
  return outputs.filter((o) => /^main$/i.test(text(o.source))).flatMap((o) => {
    const outs = xlrOuts({ name: "the main mix", raw: o });
    return outs.length === 2 ? outs : fail(`the main mix needs a pair of XLR outs, not "${text(o.output)}"`);
  });
}

const usbPair = (s: Socket): boolean => s.group === "USB" && s.stereo;

// { "output": "USB 3-4", "source": "bus 1" } or "main": always a pair.
function usbMix(o: Json): RigUsbMix {
  const out = socket(text(o.output));
  const m = /^(main)$|^bus\s+(\d+)$/i.exec(text(o.source));
  if (!out || !usbPair(out)) return fail(`"${text(o.output)}" isn't a pair of USB outputs`);
  if (!m) return fail(`${text(o.output)} carries "${text(o.source)}", which isn't main or a bus`);
  return { first: out.n, bus: m[1] ? null : busNumber(Number(m[2])) };
}

const pair = (first: number, stereo: boolean): number[] => (stereo ? [first, first + 1] : [first]);
// Every USB output the file uses, and every USB input.
const usbOuts = (rig: RigFile): number[] => [...rig.sources.flatMap((s) => (s.track ? pair(s.track.n, s.track.stereo) : [])), ...rig.usbMixes.flatMap((m) => pair(m.first, true))];
const usbIns = (rig: RigFile): number[] =>
  rig.sources.flatMap((s) => [s.socket, s.track]).flatMap((x) => (x?.group === "USB" ? pair(x.n, x.stereo) : []));

function unique<T>(items: T[], key: (item: T) => string, what: string): void {
  const seen = new Set<string>();
  for (const item of items) {
    const k = key(item).toLowerCase();
    if (seen.has(k)) fail(`${what} "${key(item)}" is there twice`);
    seen.add(k);
  }
}

function check(rig: RigFile): RigFile {
  unique(rig.sources, (s) => s.name, "the source name");
  unique(rig.sources, (s) => `${s.strip.kind} ${s.strip.n}`, "the strip");
  unique(rig.buses, (b) => b.name, "the bus name");
  unique(rig.buses, (b) => `bus ${b.bus}`, "the bus");
  unique([...rig.fx, ...rig.externals], (f) => `FX ${f.slot}`, "the slot");
  const monitored = rig.monitors.filter((m) => m.group === "LCL").flatMap((m) => pair(m.first, true));
  unique([...rig.buses.flatMap((b) => b.outputs), ...monitored, ...rig.mainOutputs, ...rig.externals.flatMap((e) => e.send)], (n) => `XLR out ${n}`, "the output");
  unique(rig.monitors, (m) => m.kind, "the monitor");
  unique(usbOuts(rig), (n) => `USB out ${n}`, "the output");
  unique(usbIns(rig), (n) => `USB ${n}`, "the input");
  return rig;
}

// What only a person can do, or the app can't yet: phantom power, the effect models, and the file's own list.
function manualSteps(raw: Json, sources: RigSource[]): string[] {
  const phantom = sources.filter((s) => s.phantom).map((s) => `${s.name}: phantom power, ${s.phantom} (switch it on the desk; the app never does)`);
  const models = list(raw.fx).length ? ["Choose each effect by ear and load it from the Effects panel or the chat: the rig file doesn't name the Wing's models yet."] : [];
  return [...phantom, ...models, ...(Array.isArray(raw.manual) ? raw.manual.map(text).filter(Boolean) : [])];
}

export function parseRigFile(raw: unknown): RigFile {
  if (typeof raw !== "object" || raw === null) return fail("it isn't an object");
  const file = raw as Json;
  const spare = (file.spare ?? {}) as Json;
  const sources = list(file.sources).map(source);
  return check({
    sources,
    spareChannels: (Array.isArray(spare.channels) ? spare.channels : []).flatMap((c) => strips(text(c))),
    spareBuses: (Array.isArray(spare.buses) ? spare.buses : []).flatMap((b) => span(text(b).replace(/^bus\s+/i, ""))),
    buses: list(file.buses).map(bus),
    fx: list(file.fx).map(effect),
    externals: list(file.inserts).map(external),
    usbMixes: list(((file.usb ?? {}) as Json).outputs).map(usbMix),
    monitors: monitors(list(file.outputs)),
    mainOutputs: mainOutputs(list(file.outputs)),
    manual: manualSteps(file, sources),
  });
}
