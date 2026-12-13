// Everything the app reads from the desk on connect (docs/x32-spec.md, "What the app reads from the desk"). After this,
// /xremote notifications keep the cache current. Pans aren't read yet: nothing uses them.

import {
  config, dca, DCA_COUNT, fader, fx, FX_SEND_SLOTS, FX_SLOTS, groups, insert, link, MAIN, mainAssign, MUTE_GROUPS, muteGroup, send, strip,
  STRIP_COUNT, stripOn, type Param, type StripKind,
} from "./addresses";
import { READ_PARAMS } from "./effects";
import { libraryParams } from "./library";
import { showParams } from "./show";
import { LOCAL_OUTPUTS } from "./enums";
import { IN_BLOCKS, output, routingIn, userIn, USER_IN_SLOTS } from "./routing";

const INPUTS: StripKind[] = ["ch", "auxin", "fxrtn"];
// Only channels have an insert point (aux inputs don't, on the real desk).
const WITH_INSERTS: StripKind[] = ["ch"];
const ALL: StripKind[] = [...INPUTS, "bus"];

const numbers = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const strips = (kind: StripKind) => numbers(STRIP_COUNT[kind]).map((n) => strip(kind, n));

function stripConfig(kind: StripKind): Param[] {
  return strips(kind).flatMap((s) => {
    const c = config(s);
    const own = [c.name, c.icon, c.color];
    return s.n % 2 === 1 ? [...own, link(s)] : own;
  });
}

function sends(kind: StripKind): Param[] {
  return strips(kind).flatMap((s) =>
    numbers(STRIP_COUNT.bus).flatMap((bus) => {
      const m = send(s, bus);
      return bus % 2 === 1 ? [m.on, m.level, m.type] : [m.on, m.level]; // tap points only on odd buses
    }));
}

const inserts = (kind: StripKind): Param[] => strips(kind).flatMap((s) => Object.values(insert(s)));

// Effect parameters: as many as the longest table in effects.ts (past a type's last one, the desk answers NaN).
const fxSlots = (): Param[] => [
  ...numbers(FX_SLOTS).map((n) => fx(n).type),
  ...numbers(FX_SLOTS).flatMap((n) => numbers(READ_PARAMS).map((k) => fx(n).par(k))),
  ...numbers(FX_SEND_SLOTS).flatMap((n) => [fx(n).source("l"), fx(n).source("r")]),
];

const outputs = (): Param[] => [
  ...numbers(LOCAL_OUTPUTS.main).map((n) => output({ kind: "main", n })),
  ...numbers(LOCAL_OUTPUTS.aux).map((n) => output({ kind: "aux", n })),
];

// Where each channel's input comes from: the blocks, and the user-in slots they read (extra inputs switch these).
const inputRouting = (): Param[] => [...IN_BLOCKS.map(routingIn), ...numbers(USER_IN_SLOTS).map(userIn)];

// What the signal check follows: mutes, faders, main assign, DCA and mute groups, and the main bus.
const levels = (kind: StripKind): Param[] => strips(kind).flatMap((s) => {
  const own = [stripOn(s), fader(s)];
  return kind === "bus" ? own : [...own, mainAssign(s), ...Object.values(groups(s))];
});

const groupParams = (): Param[] => [
  ...numbers(DCA_COUNT).flatMap((n) => [dca(n).on, dca(n).fader]),
  ...numbers(MUTE_GROUPS).map(muteGroup),
  MAIN.on, MAIN.fader,
];

export function deskReadList(): Param[] {
  return [
    ...ALL.flatMap(levels),
    ...groupParams(),
    ...libraryParams(),
    ...showParams(),
    ...ALL.flatMap(stripConfig),
    ...fxSlots(),
    ...outputs(),
    ...inputRouting(),
    ...WITH_INSERTS.flatMap(inserts),
    ...INPUTS.flatMap(sends),
  ];
}
