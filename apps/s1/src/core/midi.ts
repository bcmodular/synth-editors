// The MIDI messages the app reads from the S-1, decoded from raw bytes.

export type S1Message =
  | { kind: "cc"; channel: number; cc: number; value: number } // channel 1–16
  | { kind: "program"; channel: number; program: number }
  | { kind: "clock" | "start" | "stop" }
  | { kind: "other" };

export function decode(bytes: ArrayLike<number>): S1Message {
  const status = bytes[0] ?? 0;
  if (status === 0xf8) return { kind: "clock" };
  if (status === 0xfa) return { kind: "start" };
  if (status === 0xfc) return { kind: "stop" };
  const channel = (status & 0x0f) + 1;
  if ((status & 0xf0) === 0xb0 && bytes.length >= 3) return { kind: "cc", channel, cc: bytes[1]!, value: bytes[2]! };
  if ((status & 0xf0) === 0xc0 && bytes.length >= 2) return { kind: "program", channel, program: bytes[1]! };
  return { kind: "other" };
}

export const controlChange = (channel: number, cc: number, value: number) => [0xb0 | (channel - 1), cc & 0x7f, value & 0x7f];

export const programChange = (channel: number, program: number) => [0xc0 | (channel - 1), program & 0x7f];

// Tempo from MIDI clock: 24 ticks to the beat. Feed it each tick's time (ms); it gives BPM once it has a beat's worth.
export function clockTempo(ticks: number[]): number | null {
  if (ticks.length < 25) return null;
  const span = ticks[ticks.length - 1]! - ticks[ticks.length - 25]!;
  return span > 0 ? 60000 / span : null;
}
