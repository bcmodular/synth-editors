// The fake desk's state: every address the app uses, with an example studio set up on top: names, sends, two send
// effects and a few output patches. Defaults are a guess at a reset Wing (docs/wing-spec.md lists them to check):
// sends off at −∞ and post-fader, channels on the main mix, buses not, channels 1-24 on the local inputs.

import {
  ALT_SWITCH, config, dca, DCA_COUNT, fader, fx, FX_SLOTS, input, inputSocket, insert, insertPoints, mainSend, mute, MUTE_GROUPS, muteGroup, output, p, send, MONITOR_PATHS, SPEAKER_LEVEL, strip,
  STRIP_COUNT, tags, type InputKind, type Param, type Strip, type StripKind,
} from "../src/core/addresses.ts";
import { busSide, insertName, LOCAL_OUTPUTS, NO_INSERT, NO_MODEL, NO_SOURCE, OUTPUT_FROM_BUS, OUTPUT_GROUPS, SOURCE_GROUPS } from "../src/core/enums.ts";
import { OFF_DB } from "../src/core/levels.ts";
import type { OscArg } from "@synth-editors/osc";
import { loadModel } from "./fxModels.ts";

export type Values = Map<string, OscArg>;

export const put = (values: Values, param: Param, value: number | string) =>
  values.set(param.address, param.type === "s" ? { type: "s", value: String(value) } : { type: param.type, value: Number(value) });

const INPUTS: InputKind[] = ["ch", "aux"];
// Input sockets whose width (mono or a stereo pair) setup sets.
const SOCKET_GROUPS = ["LCL", "AUX", "SC", "USB"]; // SC: StageConnect, the Midas DN4816-I

export const numbers = (count: number) => Array.from({ length: count }, (_, i) => i + 1);

function blankSend(values: Values, s: Strip, bus: number): void {
  const m = send(s, bus);
  put(values, m.on, 0);
  put(values, m.level, OFF_DB);
  put(values, m.mode, "POST");
}

function blankInput(values: Values, s: Strip): void {
  const i = input(s);
  const local = s.kind === "ch" && s.n <= SOURCE_GROUPS.LCL!;
  put(values, i.group, local ? "LCL" : NO_SOURCE);
  put(values, i.n, local ? s.n : 1);
  put(values, i.altGroup, NO_SOURCE);
  put(values, i.altN, 1);
  put(values, i.useAlt, 0);
  put(values, i.followsGlobal, 0);
  put(values, i.looksFromSource, 1);
  numbers(STRIP_COUNT.bus).forEach((bus) => blankSend(values, s, bus));
}

function blankStrip(values: Values, kind: StripKind, n: number): void {
  const s = strip(kind, n);
  const c = config(s);
  put(values, c.name, "");
  put(values, c.icon, 0);
  put(values, c.color, 1);
  put(values, mute(s), 0);
  put(values, fader(s), kind === "bus" ? 0 : OFF_DB);
  put(values, tags(s), "");
  put(values, mainSend(s).on, kind === "bus" ? 0 : 1);
  put(values, mainSend(s).level, 0);
  for (const point of insertPoints(kind)) {
    put(values, insert(s, point).on, 0);
    put(values, insert(s, point).slot, NO_INSERT);
  }
  if (kind !== "bus") blankInput(values, s);
}

// DCAs up and unmuted, no mute group engaged, the main mix unmuted at 0 dB, every output off.
// The monitor section as the desk comes (core/deskSettings.ts names these).
function blankMonitors(values: Values): void {
  for (const n of [1, 2]) {
    put(values, p(`/cfg/mon/${n}/pfldim`, "f"), 12);
    put(values, p(`/cfg/mon/${n}/dim`, "f"), 20);
  }
  for (const tap of ["chtap", "bustap", "maintap"]) put(values, p(`/cfg/solo/${tap}`, "s"), "PFL");
}

function blankGroups(values: Values): void {
  numbers(DCA_COUNT).forEach((n) => {
    put(values, dca(n).mute, 0);
    put(values, dca(n).fader, 0);
  });
  numbers(MUTE_GROUPS).forEach((n) => put(values, muteGroup(n), 0));
  put(values, ALT_SWITCH, 0);
  put(values, SPEAKER_LEVEL, OFF_DB);
  put(values, MONITOR_PATHS, "PH"); // as the desk comes: the speakers' monitor path switched off
  blankMonitors(values);
  put(values, mute(strip("main", 1)), 0);
  put(values, fader(strip("main", 1)), 0);
  for (const group of SOCKET_GROUPS) numbers(SOURCE_GROUPS[group]!).forEach((n) => {
    put(values, inputSocket({ group, n }).mode, "M");
    put(values, inputSocket({ group, n }).name, "");
  });
  for (const group of [...LOCAL_OUTPUTS.map((o) => o.group), "USB"]) {
    numbers(OUTPUT_GROUPS[group]!).forEach((n) => {
      put(values, output(group, n).group, "OFF");
      put(values, output(group, n).n, 1);
    });
  }
}

export function blankDesk(): Values {
  const values: Values = new Map();
  for (const kind of [...INPUTS, "bus"] as const) numbers(STRIP_COUNT[kind]).forEach((n) => blankStrip(values, kind, n));
  for (const slot of numbers(FX_SLOTS)) {
    put(values, fx(slot).model, NO_MODEL);
    put(values, fx(slot).mix, 100);
  }
  blankGroups(values);
  return values;
}

// A stereo device is one channel on the Wing, so each name has one strip.
const NAMES: [StripKind, number, string][] = [
  ["ch", 1, "Volca Kick"], ["ch", 2, "Volca Bass"], ["ch", 3, "JV-2080"], ["ch", 4, "Koala"], ["ch", 5, "SP-404 Mk2"],
  ["ch", 6, "TR-8S"], ["ch", 7, "TB-3"], ["ch", 8, "Mic"], ["ch", 9, "Guitar"], ["ch", 10, "P-6"], ["ch", 11, "S-1"],
  ["ch", 12, "TD-3-MO"], ["ch", 13, "King Rat"], ["aux", 1, "Phone"],
  ["bus", 1, "To King Rat"], ["bus", 2, "Reverb"], ["bus", 3, "Delay"], ["bus", 4, "SP-404 Mk2"], ["bus", 5, "Koala"],
  ["bus", 6, "P-6"],
];

// [channel, bus, dB, tap]: sends switched on.
const SENDS: [number, number, number, string][] = [
  [6, 6, 0, "PRE"], // TR-8S into the P-6
  [1, 2, -10, "POST"], // Volca Kick to the reverb
  [3, 3, -10, "POST"], // JV-2080 to the delay
  [7, 1, -5, "POST"], // TB-3 to the King Rat
];

// [output group, first socket, bus]: a bus on a pair of sockets, left then right.
const OUTPUT_PAIRS: [string, number, number][] = [
  ["LCL", 1, 4], // SP-404 line in
  ["LCL", 3, 5], // Scarlett, for Koala
  ["AUX", 1, 6], // P-6 MIX IN
];

// [channel, USB input]: a recording coming back from the DAW as the channel's alternate input.
const RECORDINGS: [number, number][] = [[3, 27], [11, 41]]; // JV-2080, S-1

// [FX slot, model, bus]: send effects, each inserted on its bus, which goes to the main mix.
const SEND_FX: [number, string, number][] = [[1, "HALL", 2], [2, "ST-DL", 3]];

export function defaultDesk(): Values {
  const values = blankDesk();
  for (const [kind, n, name] of NAMES) put(values, config(strip(kind, n)).name, name);
  for (const [ch, bus, db, mode] of SENDS) {
    const m = send(strip("ch", ch), bus);
    put(values, m.on, 1);
    put(values, m.level, db);
    put(values, m.mode, mode);
  }
  for (const [group, first, bus] of OUTPUT_PAIRS) {
    for (const side of [0, 1] as const) {
      put(values, output(group, first + side).group, OUTPUT_FROM_BUS);
      put(values, output(group, first + side).n, busSide(bus, side));
    }
  }
  put(values, output("LCL", 8).group, OUTPUT_FROM_BUS); // the King Rat pedal is mono: the bus's left side
  put(values, output("LCL", 8).n, busSide(1, 0));
  for (const [ch, usb] of RECORDINGS) {
    put(values, input(strip("ch", ch)).altGroup, "USB");
    put(values, input(strip("ch", ch)).altN, usb);
  }
  for (const [slot, model, bus] of SEND_FX) {
    put(values, fx(slot).model, model);
    loadModel(values, slot);
    put(values, insert(strip("bus", bus), "pre").slot, insertName(slot));
    put(values, insert(strip("bus", bus), "pre").on, 1);
    put(values, mainSend(strip("bus", bus)).on, 1);
  }
  return values;
}
