// Playback on the Wing Rack, from the deck (docs/h12-deck.md › Playback): each synth is recorded dry and its track
// comes back from the DAW as its channel's alternate input (docs/wing-spec.md, "Recording"), so switching the channel
// to it plays the recording through the same strip. Pure: the OSC packets to ask the desk and to switch a channel, and
// what its answers add up to. The main process only moves the bytes (electron/wing.cjs).
//
// Everything comes from the desk: a channel belongs to a synth when it has the synth's name, and has a recording when
// it has an alternate input. The only settings written are a channel's own switch (altsrc) and whether it follows the
// desk's global switch (srcauto, only ever to 0, so that its own switch decides), as apps/wing does.

import { decodePacket, encodeMessage, int, type OscArg } from "../../../wing/src/core/osc";

export const CHANNELS = 40;
const GLOBAL = "/io/altsw"; // 1: the channels that follow the global switch are on their alternate inputs
const NO_SOURCE = "OFF";

type Field = "name" | "altGroup" | "altN" | "useAlt" | "follows";
const PATHS: Record<Field, string> = { name: "name", altGroup: "in/conn/altgrp", altN: "in/conn/altin",
  useAlt: "in/set/altsrc", follows: "in/set/srcauto" };
const FIELD_OF = new Map(Object.entries(PATHS).map(([field, path]) => [path, field as Field]));
const address = (channel: number, field: Field) => `/ch/${channel}/${PATHS[field]}`;

export type WingChannel = Partial<Record<Field, string | number>>;

// What the desk has said so far.
export interface WingState {
  channels: Readonly<Record<number, WingChannel>>;
  global?: number;
}

export const EMPTY: WingState = { channels: {} };

const numbers = Array.from({ length: CHANNELS }, (_, i) => i + 1);
const ask = (channels: readonly number[], fields: readonly Field[]): Uint8Array[] =>
  channels.flatMap((ch) => fields.map((f) => encodeMessage(address(ch, f))));

// Which channel is whose, and which have an alternate input: asked now and then, as they seldom change.
export const askLayout = (): Uint8Array[] => ask(numbers, ["name", "altGroup", "altN"]);

// A value as the desk answers: alone, or as text, position and value (",sfi"), where the last is the value.
const valueOf = (args: OscArg[]): string | number | undefined => {
  const v = (args.length >= 3 ? args[2] : args[0])?.value;
  return typeof v === "string" || typeof v === "number" ? v : undefined;
};

function withValue(s: WingState, path: string, value: string | number): WingState {
  if (path === GLOBAL) return { ...s, global: Number(value) };
  const m = /^\/ch\/(\d+)\/(.+)$/.exec(path);
  const field = m && FIELD_OF.get(m[2]!);
  if (!m || !field) return s;
  const ch = Number(m[1]);
  return { ...s, channels: { ...s.channels, [ch]: { ...s.channels[ch], [field]: value } } };
}

// The state after a packet from the desk. Anything unreadable or about something else changes nothing.
export function heard(s: WingState, bytes: Uint8Array): WingState {
  try {
    return decodePacket(bytes).reduce((to, m) => {
      const value = valueOf(m.args);
      return value === undefined ? to : withValue(to, m.address, value);
    }, s);
  } catch {
    return s;
  }
}

// A channel with a recording to play.
export interface Recording {
  channel: number;
  name: string;
  from: string; // "USB 39"
  playing: boolean;
}

const follows = (c: WingChannel) => Number(c.follows) === 1;

// Where a channel's alternate input comes from ("USB 39"), if it has one.
function alternateOf(c: WingChannel): string | undefined {
  const group = String(c.altGroup ?? NO_SOURCE);
  return group && group !== NO_SOURCE ? `${group} ${c.altN ?? "?"}` : undefined;
}

function recordingOf(s: WingState, channel: number): Recording[] {
  const c = s.channels[channel] ?? {};
  const from = alternateOf(c);
  if (!from) return [];
  // By the global switch if the channel follows it, else by its own.
  const playing = Number(follows(c) ? s.global : c.useAlt) === 1;
  return [{ channel, name: String(c.name ?? ""), from, playing }];
}

export const recordings = (s: WingState): Recording[] => numbers.flatMap((ch) => recordingOf(s, ch));

const same = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase();

// A synth's recording: its channel is the one with its name (the first, if two have it).
export const recordingFor = (all: readonly Recording[], label: string): Recording | undefined =>
  all.find((r) => same(r.name, label));

// The switches, asked often: they change from the desk and from the Wing app too.
export const askSwitches = (s: WingState): Uint8Array[] =>
  [encodeMessage(GLOBAL), ...ask(recordings(s).map((r) => r.channel), ["useAlt", "follows"])];

// One channel to its recording or back: taken off the global switch first if it follows it, then its own switch.
// Then asked again, as the desk doesn't confirm a write.
export function switchChannel(s: WingState, channel: number, on: boolean): Uint8Array[] {
  const c = s.channels[channel] ?? {};
  const free = follows(c) ? [encodeMessage(address(channel, "follows"), [int(0)])] : [];
  return [...free, encodeMessage(address(channel, "useAlt"), [int(on ? 1 : 0)]), ...ask([channel], ["follows", "useAlt"])];
}

// Every recording at once, or every one that is playing back to live.
export const switchAll = (s: WingState, on: boolean): Uint8Array[] =>
  recordings(s).filter((r) => r.playing !== on).flatMap((r) => switchChannel(s, r.channel, on));
