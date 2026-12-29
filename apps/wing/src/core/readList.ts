// Everything the app reads from the desk on connect (docs/wing-spec.md, "What the app reads from the desk"). After
// this, the desk's notifications keep the cache current. One read per value for now; the desk can also dump a whole
// strip in one answer, which would be far fewer packets.

import {
  ALT_SWITCH, config, dca, DCA_COUNT, fader, fx, FX_SLOTS, input, insert, insertPoints, mainSend, MONITOR_PATHS, mute, MUTE_GROUPS, muteGroup, output, send, SPEAKER_LEVEL, strip,
  STRIP_COUNT, tags, type InputKind, type Param, type Strip, type StripKind,
} from "./addresses";
import { LOCAL_OUTPUTS, OUTPUT_GROUPS } from "./enums";

const INPUTS: InputKind[] = ["ch", "aux"];
const NAMED: StripKind[] = [...INPUTS, "bus"];

const numbers = (count: number) => Array.from({ length: count }, (_, i) => i + 1);
const strips = (kind: StripKind): Strip[] => numbers(STRIP_COUNT[kind]).map((n) => strip(kind, n));

const looks = (s: Strip): Param[] => Object.values(config(s));
const inserts = (s: Strip): Param[] => insertPoints(s.kind).flatMap((point) => Object.values(insert(s, point)));
// What the signal check follows: mute, fader, DCA and mute groups, and the assignment to the main mix.
const levels = (s: Strip): Param[] => [mute(s), fader(s), tags(s), ...Object.values(mainSend(s))];
const sends = (s: Strip): Param[] => numbers(STRIP_COUNT.bus).flatMap((bus) => Object.values(send(s, bus)));

const groupParams = (): Param[] => [
  ...numbers(DCA_COUNT).flatMap((n) => Object.values(dca(n))),
  ...numbers(MUTE_GROUPS).map(muteGroup),
  mute(strip("main", 1)), fader(strip("main", 1)),
];

const outputs = (): Param[] =>
  LOCAL_OUTPUTS.flatMap(({ group }) => numbers(OUTPUT_GROUPS[group]!).flatMap((n) => Object.values(output(group, n))));

export function deskReadList(): Param[] {
  const named = NAMED.flatMap(strips);
  const inputs = INPUTS.flatMap(strips);
  return [
    ...named.flatMap(looks),
    ...numbers(FX_SLOTS).flatMap((n) => [fx(n).model, fx(n).mix]),
    ...named.flatMap(inserts),
    ...outputs(),
    ...named.flatMap(levels),
    ...groupParams(),
    ...inputs.flatMap((s) => Object.values(input(s))),
    ALT_SWITCH,
    SPEAKER_LEVEL,
    MONITOR_PATHS,
    ...inputs.flatMap(sends),
  ];
}
