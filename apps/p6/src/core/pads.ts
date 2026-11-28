// The P-6's sample memory as the app holds it: 8 banks (A–H) × 6 pads. Each pad has a source sample and how it's
// exported: sample rate, pitch (vari-speed, so it changes the length) and mono (docs/p6-design.md › Samples).

export const BANKS = "ABCDEFGH";
export const PADS_PER_BANK = 6;
export const RATES = [44100, 22050, 14700, 11025] as const;
export type Rate = (typeof RATES)[number];

// The longest sample a pad holds: 5.9 s at 44.1 kHz mono, doubling as the rate halves, halving in stereo (PyP6's
// table, to confirm on the P-6).
const MAX_44K_MONO_S = 5.9;
export const maxSeconds = ({ rate, mono }: { rate: Rate; mono: boolean }) => (MAX_44K_MONO_S * 44100) / rate / (mono ? 1 : 2);

export const PITCH_STEP = 100; // cents
export const PITCH_MAX = 1200;

export interface Pad {
  name: string; // shown, from the file name
  file: string; // the source file's name in the app's store and in sample sets
  seconds: number; // the source's length
  channels: number; // the source's channels
  rate: Rate; // exported at
  pitch: number; // cents, −1200 … +1200 in 100s
  mono: boolean;
}

export type Bank = (Pad | null)[];
export type Banks = Bank[];

export const emptyBanks = (): Banks => Array.from({ length: BANKS.length }, () => Array.from({ length: PADS_PER_BANK }, () => null));

// Where a pad is: bank 0–7 (A–H), pad 0–5.
export interface PadAt {
  bank: number;
  pad: number;
}

export const padLabel = ({ bank, pad }: PadAt) => `${BANKS[bank]}${pad + 1}`;

// Pitching plays the sample faster or slower, so +1200 cents halves the length.
export const speedOf = (cents: number) => 2 ** (cents / 1200);
export const exportedSeconds = (p: Pad) => p.seconds / speedOf(p.pitch);

// Mono when the pad says so, the bank is forced to mono, or the source is mono anyway.
export const exportsMono = (p: Pad, forceMono: boolean) => p.mono || forceMono || p.channels < 2;

export interface Fit {
  seconds: number; // after pitch
  limit: number;
  over: number; // seconds past the limit (0 when it fits)
}

export function fitOf(p: Pad, forceMono: boolean): Fit {
  const seconds = exportedSeconds(p);
  const limit = maxSeconds({ rate: p.rate, mono: exportsMono(p, forceMono) });
  return { seconds, limit, over: Math.max(0, seconds - limit) };
}

export const clampPitch = (c: number) => Math.max(-PITCH_MAX, Math.min(PITCH_MAX, Math.round(c / PITCH_STEP) * PITCH_STEP));

// A source sample: its file name in the app's store, length and channels.
export interface Source {
  file: string;
  seconds: number;
  channels: number;
}

export function newPad({ file, seconds, channels }: Source, name = file.replace(/\.[^.]+$/, "")): Pad {
  return { name, file, seconds, channels, rate: 44100, pitch: 0, mono: channels < 2 };
}

export const padAt = (banks: Banks, at: PadAt) => banks[at.bank]?.[at.pad] ?? null;

export function setPad(banks: Banks, at: PadAt, value: Pad | null): Banks {
  return banks.map((b, i) => (i === at.bank ? b.map((p, j) => (j === at.pad ? value : p)) : b));
}

// Swap two pads, across banks too.
export const swapPads = (banks: Banks, a: PadAt, b: PadAt): Banks => setPad(setPad(banks, a, padAt(banks, b)), b, padAt(banks, a));

// The file name a pad is written as on the P-6: its name, in characters a FAT volume takes, and .WAV.
export function exportName(p: Pad): string {
  const base = p.name.replace(/[^A-Za-z0-9 _.-]/g, "_").replace(/^[ .]+|[ .]+$/g, "").slice(0, 60) || "SAMPLE";
  return `${base}.WAV`;
}
