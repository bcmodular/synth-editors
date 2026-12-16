// The tempo bridge (docs/wing-spec.md, "Tempo"): the tempo of incoming MIDI clock, whether it has settled, and the plan
// that sets every synced delay's time to match. Pure, so it runs under vitest; useTempoBridge feeds it Web MIDI.
//
// The Wing's delays take their time in ms at /fx/N/time, so the bridge writes ms. A delay with a factor (Stereo
// Delay, Tap Delay) gets one beat, and its factor then reads as a note value (3/4 is a dotted eighth, 1/2 an eighth);
// one without gets the longest of a beat, a half and a quarter of one that its range allows.

import { findEffect, findParam, modelName, tolerance, type Effect, type EffectParam } from "./effects";
import { fxParam } from "./fxPlanner";
import { change, guarded, type Plan, type PlanContext } from "./planner";
import { deriveRig, type Lookup } from "./rig";

export const CLOCK = 0xf8;
export const START = 0xfa;
export const STOP = 0xfc;
const TICKS_PER_BEAT = 24;
const AVERAGE_BEATS = 2;
export const SETTLE_BPM = 0.5; // the tempo has settled when it moved less than this over the last beat

// Tempo from clock ticks: averaged over the last two beats, settled once it held still for a beat. Stop keeps the
// last tempo; Start begins again.
export class TempoMeter {
  private times: number[] = [];
  private recent: number[] = []; // the tempo after each tick of the last beat
  running = false;
  last: number | null = null; // the last tempo measured, kept after Stop

  // One MIDI message (status byte first) at a time in ms.
  take(data: ArrayLike<number>, at: number): void {
    const status = data[0];
    if (status === START) this.restart();
    else if (status === STOP) this.running = false;
    else if (status === CLOCK) this.tick(at);
  }

  private restart(): void {
    this.times = [];
    this.recent = [];
    this.running = true;
  }

  private tick(at: number): void {
    this.running = true;
    this.times.push(at);
    if (this.times.length > AVERAGE_BEATS * TICKS_PER_BEAT + 1) this.times.shift();
    const bpm = this.measured();
    if (bpm === null) return;
    this.last = bpm;
    this.recent.push(bpm);
    if (this.recent.length > TICKS_PER_BEAT) this.recent.shift();
  }

  private measured(): number | null {
    if (this.times.length <= TICKS_PER_BEAT) return null;
    const span = this.times.at(-1)! - this.times[0]!;
    return span > 0 ? (60_000 * (this.times.length - 1)) / TICKS_PER_BEAT / span : null;
  }

  // Held still (within SETTLE_BPM) for a whole beat.
  get settled(): boolean {
    if (this.recent.length < TICKS_PER_BEAT) return false;
    return Math.max(...this.recent) - Math.min(...this.recent) <= SETTLE_BPM;
  }
}

// The tempo as shown and written: one decimal place.
export const roundBpm = (bpm: number): number => Math.round(bpm * 10) / 10;

// The delays the bridge syncs: those with a time in ms. (Oilcan and BBD delays have a knob position instead.)
const timeOf = (e: Effect): EffectParam | null => {
  const time = e.kind === "delay" || e.code === "DEL/REV" ? findParam(e, "time") : undefined;
  return time?.unit === "ms" ? time : null;
};

const NOTES = [1, 0.5, 0.25]; // beats, longest first
const NOTE_NAME: Record<number, string> = { 1: "a beat", 0.5: "half a beat", 0.25: "a quarter of a beat" };

// The time for a tempo and the note it comes to: the longest note that fits the delay's range, else its longest time.
export function timeFor(time: EffectParam, bpm: number): { ms: number; beats: number } {
  const beat = 60_000 / bpm;
  const beats = NOTES.find((n) => beat * n <= time.max!) ?? NOTES.at(-1)!;
  return { ms: Math.round(Math.min(time.max!, Math.max(time.min!, beat * beats))), beats };
}

export interface SyncedDelay {
  slot: number;
  name: string; // "Stereo Delay (ST-DL)"
  time: string; // its time now, as the desk has it ("250 ms")
  factor: string; // the factor that sets the note value ("fact 3/4"), "" when the model has none
  free: boolean; // runs free: the tempo button leaves it alone
}

const shown = (get: Lookup, slot: number, x: EffectParam): string => {
  const v = get(fxParam(slot, x).address);
  if (v === undefined) return "?";
  return typeof v === "number" ? `${Math.round(v)}` : v;
};

// Every slot holding a delay the bridge syncs, with its time and factor now. `free` lists the slots left alone.
export function syncedDelays(get: Lookup, free: number[] = []): SyncedDelay[] {
  return deriveRig(get).fx.flatMap((f) => {
    const e = findEffect(f.model);
    const time = e ? timeOf(e) : null;
    if (!e || !time) return [];
    const fact = findParam(e, "fact");
    const factor = fact ? `factor ${shown(get, f.slot, fact)}` : "";
    return [{ slot: f.slot, name: modelName(e.code), time: `${shown(get, f.slot, time)} ms`, factor, free: free.includes(f.slot) }];
  });
}

// What the button would set a slot's delay to, for showing beside it.
export function nextTime(get: Lookup, slot: number, bpm: number): { ms: number; note: string } | null {
  const e = findEffect(String(deriveRig(get).fx.find((f) => f.slot === slot)?.model ?? ""));
  const time = e ? timeOf(e) : null;
  if (!time) return null;
  const { ms, beats } = timeFor(time, bpm);
  return { ms, note: NOTE_NAME[beats]! };
}

// The plan the tempo button applies: every synced delay's time to the tempo, except those running free. Not confirmed
// (the press is the confirmation) and not undone (the next press sets it again).
export function tempoPlan(ctx: PlanContext, bpm: number, free: number[] = []): Plan {
  const delays = syncedDelays(ctx.get, free).filter((d) => !d.free);
  const set = delays.map((d) => {
    const time = timeOf(findEffect(deriveRig(ctx.get).fx.find((f) => f.slot === d.slot)!.model)!)!;
    return { slot: d.slot, time, ms: timeFor(time, bpm).ms };
  });
  const changes = set.flatMap(({ slot, time, ms }) =>
    change(ctx.get, { param: fxParam(slot, time), value: ms, what: `FX ${slot} time ${ms} ms`, tolerance: tolerance(time, ms), unit: "ms" }));
  const list = set.map((s) => `FX ${s.slot} ${s.ms} ms`).join(", ");
  return guarded(ctx, { summary: `Set the delays to ${roundBpm(bpm)} BPM${list ? `: ${list}` : ""}`, changes, confirm: null });
}
