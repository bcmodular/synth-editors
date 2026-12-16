// The Wing's native protocol on TCP 2222 carries several channels on one stream. 0xdf is the escape byte: followed by
// 0xd0-0xdd it selects a channel, followed by 0xde it stands for a 0xdf in the data, and followed by anything else it
// is itself data. Both directions are ports of the routines in "WING Remote Protocols" (V3.0.5), which Behringer
// supplied. No imports, so the fake desk can load it under plain Node.

export const ESCAPE = 0xdf;
const LITERAL = ESCAPE - 1; // after an escape: "that was a 0xdf in the data"
const CHANNEL_BASE = 0xd0;
const CHANNELS = 14;

export const AUDIO_CHANNEL = 1; // values, definitions and writes ("df d1")
export const METER_CHANNEL = 3; // meter requests ("df d3")

const isChannel = (b: number) => b >= CHANNEL_BASE && b < CHANNEL_BASE + CHANNELS;

export interface Run {
  channel: number;
  bytes: number[];
}

// Bytes from the desk → the data on each channel, in order. Keeps its place between chunks.
export class Unframer {
  private escaped = false;
  private channel = -1; // nothing is data until a channel has been selected

  push(chunk: ArrayLike<number>): Run[] {
    const runs: Run[] = [];
    for (let i = 0; i < chunk.length; i++) this.take(chunk[i]!, runs);
    return runs;
  }

  private take(b: number, runs: Run[]): void {
    if (!this.escaped) {
      if (b === ESCAPE) this.escaped = true;
      else this.emit(b, runs);
      return;
    }
    if (b === ESCAPE) return this.emit(ESCAPE, runs); // "df df": one is data, the other still escapes
    this.escaped = false;
    if (b === LITERAL) return this.emit(ESCAPE, runs);
    if (isChannel(b)) {
      this.channel = b - CHANNEL_BASE;
      return;
    }
    this.emit(ESCAPE, runs);
    this.emit(b, runs);
  }

  private emit(b: number, runs: Run[]): void {
    if (this.channel < 0) return;
    const last = runs[runs.length - 1];
    if (last?.channel === this.channel) last.bytes.push(b);
    else runs.push({ channel: this.channel, bytes: [b] });
  }
}

// A 0xdf in the data needs marking when what follows would read as a channel or a literal, or when nothing follows.
const needsMark = (next: number | undefined) => next === undefined || (next >= CHANNEL_BASE && next <= LITERAL);

// Data for a channel → bytes for the desk. The channel is selected when it changes (and on the first send).
export class Framer {
  private channel = -1;

  frame(channel: number, data: ArrayLike<number>): Uint8Array {
    const out: number[] = [];
    if (channel !== this.channel) {
      this.channel = channel;
      out.push(ESCAPE, CHANNEL_BASE + channel);
    }
    for (let i = 0; i < data.length; i++) {
      out.push(data[i]!);
      if (data[i] === ESCAPE && needsMark(data[i + 1])) out.push(LITERAL);
    }
    return Uint8Array.from(out);
  }
}
