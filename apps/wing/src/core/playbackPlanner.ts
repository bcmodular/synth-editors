// Playback (docs/wing-spec.md, "Recording"): a channel recorded dry has its track coming back from the DAW as its
// alternate input, and switching the channel to it plays the recording through the channel's own EQ, inserts, sends
// and fader. Which channels have one comes from the desk (the rig file's setup puts them there). Nothing is written
// here.

import { input, strip } from "./addresses";
import { NO_SOURCE } from "./enums";
import { change, guarded, Refused, type Plan, type PlanChange, type PlanContext } from "./planner";
import { deriveRig, type Lookup, type Source } from "./rig";
import { findSource } from "./sendPlanner";

// A source with a recording to play: where it comes back from, and whether the channel is switched to it now.
export interface Recorded {
  source: Source;
  from: string; // "USB 33"
  playing: boolean;
}

export interface PlaybackRequest {
  source: string | null; // null: every source with a recording
  playback: boolean; // false: back to its live input
}

const connOf = (s: Source) => input(strip(s.kind, s.n));
const isPlaying = (get: Lookup, s: Source): boolean => get(connOf(s).useAlt.address) === 1;

// Where a source's alternate input comes from, or null if it has none.
function alternate(get: Lookup, s: Source): string | null {
  const conn = connOf(s);
  const group = get(conn.altGroup.address);
  if (typeof group !== "string" || !group || group === NO_SOURCE) return null;
  return `${group} ${String(get(conn.altN.address) ?? "?")}`;
}

export function recorded(get: Lookup): Recorded[] {
  return deriveRig(get).sources.flatMap((source) => {
    const from = alternate(get, source);
    return from ? [{ source, from, playing: isPlaying(get, source) }] : [];
  });
}

const flip = (get: Lookup, s: Source, playback: boolean): PlanChange[] =>
  change(get, { param: connOf(s).useAlt, value: playback ? 1 : 0, what: playback ? `${s.name} plays its recording` : `${s.name} back to its live input` });

function one(ctx: PlanContext, name: string, playback: boolean): Plan {
  const source = findSource(deriveRig(ctx.get), { source: name });
  const from = alternate(ctx.get, source);
  if (playback && !from) throw new Refused(`${source.name} has no recording to play: its channel has no alternate input`);
  const summary = playback ? `Switch ${source.name} to its recording (${from})` : `Switch ${source.name} back to its live input`;
  return { summary, changes: flip(ctx.get, source, playback), confirm: null };
}

const count = (n: number) => `${n} ${n === 1 ? "channel" : "channels"}`;

// Every recording at once; or every channel that is on its alternate input, back to live.
function all(ctx: PlanContext, playback: boolean): Plan {
  const tracks = recorded(ctx.get);
  if (playback && !tracks.length) throw new Refused("No channel has a recording to play: none has an alternate input (the Setup tab's Recording area sets them)");
  const sources = playback ? tracks.map((t) => t.source) : deriveRig(ctx.get).sources.filter((s) => isPlaying(ctx.get, s));
  const changes = sources.flatMap((s) => flip(ctx.get, s, playback));
  const summary = playback ? "Switch every recorded channel to its recording" : "Switch every channel back to its live input";
  return { summary, changes, confirm: playback && changes.length ? `It takes ${count(changes.length)} off their live inputs` : null };
}

export const setPlayback = (ctx: PlanContext, req: PlaybackRequest): Plan =>
  guarded(ctx, req.source === null ? all(ctx, req.playback) : one(ctx, req.source, req.playback));
