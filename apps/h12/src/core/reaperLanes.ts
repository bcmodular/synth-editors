// The Reaper side of the deck's Playback keys (docs/h12-deck.md › Playback): each synth's tracks in Reaper have a MIDI
// lane, which plays the synth, and an Audio lane, which plays its recording into the Wing channel's alternate input.
// Switching a channel to its recording switches those tracks to their Audio lane, and back to live, to their MIDI
// lane. Pure: what to ask Reaper's web remote, and what its answer means. The main process sends the request
// (electron/reaper.cjs); the script that does the work in Reaper is apps/h12/reaper/synth-lanes.lua.
//
// A synth's tracks are found by their audio hardware output, the USB output the Wing channel has as its alternate
// input, which the desk reports (core/wingPlayback.ts › Recording.from).

import type { Recording } from "./wingPlayback";

// src/reaper.json: where Reaper's web remote listens, and the action ID Reaper gave the script.
export interface ReaperConfig {
  host: string; // "127.0.0.1:8080"
  action: string; // "_RS…"
}

const SECTION = "synth-lanes";
const NOT_RUN = "none"; // the result is set to this first, so an old one isn't read if the script doesn't run

export type LaneState = "write" | "playback";

// The USB output a recording comes back on ("USB 27" → 27), if it is a USB one.
export const usbOf = (from: string): number | undefined => {
  const m = /^USB (\d+)$/.exec(from.trim());
  return m ? Number(m[1]) : undefined;
};

// What to switch in Reaper for a press: one channel's USB output, or "all" (channel null). Nothing for a channel
// with no recording, or one whose recording doesn't come back over USB.
export function lanesFor(all: readonly Recording[], channel: number | null, on: boolean): string | undefined {
  const state: LaneState = on ? "playback" : "write";
  if (channel === null) return `all ${state}`;
  const r = all.find((x) => x.channel === channel);
  const usb = r && usbOf(r.from);
  return usb === undefined ? undefined : `${usb} ${state}`;
}

// One request: clear the old result, store the arguments, run the script, read what it did.
export const lanesRequest = (action: string, args: string): string =>
  [`SET/EXTSTATE/${SECTION}/result/${NOT_RUN}`, `SET/EXTSTATE/${SECTION}/args/${encodeURIComponent(args)}`, action,
    `GET/EXTSTATE/${SECTION}/result`].reduce((path, command, i) => path + (i ? ";" : "/_/") + command, "");

export type LanesOutcome = "ok" | "no-answer" | "not-run" | "no-tracks" | "problem";

// The script's result in what Reaper answered ("EXTSTATE\tsynth-lanes\tresult\tok: 1 track to playback"), or
// NOT_RUN if it left none.
function resultIn(body: string): string {
  const line = body.split("\n").map((l) => l.split("\t")).find((t) => t[0] === "EXTSTATE" && t[2] === "result");
  return line?.[3]?.trim() || NOT_RUN;
}

const OUTCOMES: readonly [prefix: string, outcome: LanesOutcome][] = [[NOT_RUN, "not-run"], ["ok", "ok"],
  ["error: no track", "no-tracks"]];

// How the switch went in Reaper, from its answer; null: it didn't answer.
export function lanesOutcome(body: string | null): LanesOutcome {
  if (body === null) return "no-answer";
  const result = resultIn(body);
  return OUTCOMES.find(([prefix]) => result.startsWith(prefix))?.[1] ?? "problem";
}
