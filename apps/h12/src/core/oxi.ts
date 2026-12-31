// The OXI One's routes to the Mac (docs/h12-spec.md › OXI to the Mac): OXI 1 (its drums among them) and OXI 2 can each
// go to the Mac as well as to the synths, and Audition drums sends OXI 1 to the Mac instead of to the TR-8S, for the
// TR-8S Kit Loader, which passes the notes on to it. Three bits of two inputs' routing; every other route of theirs is
// kept as the H12 has it. Pure: the allowed list, what the H12 has now, and the plans.

import type { MaskedSetting, Plan, SyncValue } from "./sync";
import { Setting } from "./sysex";
import { settingKey } from "./targets";

const OXI_1_IN = 4; // OXI ONE MKII-1, on USB host 5
const OXI_2_IN = 5;
export const TR8S_OUT = 2; // U6MIDI Pro-3
const bit = (output: number) => (1 << output) >>> 0;
const TO_TR8S = bit(TR8S_OUT);

export type OxiPort = "oxi1" | "oxi2";

interface OxiRoute {
  port: OxiPort;
  name: string;
  input: number;
  toMac: number; // the bit of its route to the Mac
  macPort: string;
  drumsOff: number; // the bit of the route Audition drums takes away: OXI 1's to the TR-8S
}

export const OXI_ROUTES: readonly OxiRoute[] = [
  { port: "oxi1", name: "OXI 1", input: OXI_1_IN, toMac: bit(17), macPort: "H12MIDI-Pro Port 2", drumsOff: TO_TR8S },
  { port: "oxi2", name: "OXI 2", input: OXI_2_IN, toMac: bit(18), macPort: "H12MIDI-Pro Port 3", drumsOff: 0 },
];
const routeOf = (port: OxiPort) => OXI_ROUTES.find((r) => r.port === port)!;
const OXI_1 = routeOf("oxi1");

// Every setting this may write, and the only bits of it that may change.
export const OXI_SETTINGS: readonly MaskedSetting[] = OXI_ROUTES.map((r) => ({ label: `Routing of ${r.name}`,
  setting: Setting.routing, index: r.input, words: 1, mask: (r.toMac | r.drumsOff) >>> 0 }));

type Current = ReadonlyMap<string, number[]>;

const wordOf = (current: Current, r: OxiRoute) =>
  current.get(settingKey({ setting: Setting.routing, index: r.input }))?.[0];

export interface OxiState {
  toMac: Readonly<Record<OxiPort, boolean>>;
  drums: boolean; // Audition drums: OXI 1 goes to the Mac and not to the TR-8S
  silent: boolean; // OXI 1 goes to neither, so its drums play nothing (not something the app sets)
}

// What the H12 has now, or undefined if the routing wasn't read.
export function oxiState(current: Current | undefined): OxiState | undefined {
  const one = current && wordOf(current, OXI_1);
  const two = current && wordOf(current, routeOf("oxi2"));
  if (one === undefined || two === undefined) return undefined;
  const mac = !!(one & OXI_1.toMac);
  const tr8s = !!(one & TO_TR8S);
  return { toMac: { oxi1: mac, oxi2: !!(two & routeOf("oxi2").toMac) }, drums: mac && !tr8s, silent: !mac && !tr8s };
}

// One input's routing with some bits set and some cleared.
function change(current: Current, r: OxiRoute, set: number, clear: number): Plan {
  const word = wordOf(current, r);
  if (word === undefined) return { problem: `The routing of ${r.name} wasn't read` };
  const { label, setting, index } = OXI_SETTINGS.find((s) => s.index === r.input)!;
  const value: SyncValue = { label, setting, index, words: [((word & ~clear) | set) >>> 0] };
  return { ok: [value] };
}

// Audition drums, on or off. Off is the normal layout: the TR-8S back, and OXI 1 no longer to the Mac.
export const setDrums = (current: Current, on: boolean): Plan =>
  (on ? change(current, OXI_1, OXI_1.toMac, TO_TR8S) : change(current, OXI_1, TO_TR8S, OXI_1.toMac));

// An OXI port to the Mac or not; the synths keep it. Taking OXI 1 off the Mac ends Audition drums, or its drums would
// reach nothing.
export function setToMac(current: Current, port: OxiPort, on: boolean): Plan {
  const r = routeOf(port);
  if (on) return change(current, r, r.toMac, 0);
  return change(current, r, oxiState(current)?.drums ? r.drumsOff : 0, r.toMac);
}
