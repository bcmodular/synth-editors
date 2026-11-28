// Rendering a pad for the P-6: the source's channels, resampled to the pad's rate at its pitch (vari-speed), mixed to
// mono when asked, written as a 16-bit PCM WAV.

export interface Audio {
  rate: number;
  channels: Float32Array[]; // one array per channel, same length
}

const SINC_TAPS = 16; // each side of the centre

const sinc = (x: number) => (x === 0 ? 1 : Math.sin(Math.PI * x) / (Math.PI * x));
const blackman = (x: number, n: number) => 0.42 + 0.5 * Math.cos((Math.PI * x) / n) + 0.08 * Math.cos((2 * Math.PI * x) / n);

// Windowed-sinc resampling by `ratio` (output samples per input sample), low-passed when shrinking.
export function resample(input: Float32Array, ratio: number): Float32Array {
  const outLength = Math.max(0, Math.floor(input.length * ratio));
  const out = new Float32Array(outLength);
  const cutoff = Math.min(1, ratio);
  const reach = SINC_TAPS / cutoff;
  for (let i = 0; i < outLength; i++) {
    const centre = i / ratio;
    const lo = Math.max(0, Math.ceil(centre - reach));
    const hi = Math.min(input.length - 1, Math.floor(centre + reach));
    let sum = 0;
    for (let j = lo; j <= hi; j++) {
      const d = centre - j;
      sum += input[j]! * cutoff * sinc(d * cutoff) * blackman(d, reach);
    }
    out[i] = sum;
  }
  return out;
}

export const mixDown = (chs: Float32Array[]): Float32Array => {
  if (chs.length === 1) return chs[0]!;
  const out = new Float32Array(chs[0]!.length);
  for (let i = 0; i < out.length; i++) out[i] = chs.reduce((s, c) => s + c[i]!, 0) / chs.length;
  return out;
};

export interface RenderOptions {
  rate: number;
  speed: number; // 2 ** (cents / 1200)
  mono: boolean;
}

export function renderPad(src: Audio, o: RenderOptions): Audio {
  const chs = o.mono ? [mixDown(src.channels)] : src.channels.slice(0, 2);
  const ratio = o.rate / src.rate / o.speed;
  const same = Math.abs(ratio - 1) < 1e-9;
  return { rate: o.rate, channels: chs.map((c) => (same ? c : resample(c, ratio))) };
}

// A 16-bit PCM WAV of `audio`, rounded and clipped at full scale.
export function encodeWav(audio: Audio): Uint8Array {
  const chs = audio.channels;
  const frames = chs[0]?.length ?? 0;
  const bytes = frames * chs.length * 2;
  const buf = new ArrayBuffer(44 + bytes);
  const v = new DataView(buf);
  const text = (at: number, s: string) => [...s].forEach((c, i) => v.setUint8(at + i, c.charCodeAt(0)));
  text(0, "RIFF");
  v.setUint32(4, 36 + bytes, true);
  text(8, "WAVE");
  text(12, "fmt ");
  v.setUint32(16, 16, true);
  v.setUint16(20, 1, true); // PCM
  v.setUint16(22, chs.length, true);
  v.setUint32(24, audio.rate, true);
  v.setUint32(28, audio.rate * chs.length * 2, true);
  v.setUint16(32, chs.length * 2, true);
  v.setUint16(34, 16, true);
  text(36, "data");
  v.setUint32(40, bytes, true);
  let at = 44;
  for (let i = 0; i < frames; i++) {
    for (const c of chs) {
      const s = Math.max(-1, Math.min(1, c[i]!));
      v.setInt16(at, Math.round(s < 0 ? s * 32768 : s * 32767), true);
      at += 2;
    }
  }
  return new Uint8Array(buf);
}

// Reads back what encodeWav writes (16-bit PCM only), for tests and for checking a written file.
export function decodeWav16(data: Uint8Array): Audio {
  const v = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const channels = v.getUint16(22, true);
  const rate = v.getUint32(24, true);
  const frames = v.getUint32(40, true) / channels / 2;
  const chs = Array.from({ length: channels }, () => new Float32Array(frames));
  for (let i = 0; i < frames; i++) for (let c = 0; c < channels; c++) chs[c]![i] = v.getInt16(44 + (i * channels + c) * 2, true) / 32768;
  return { rate, channels: chs };
}
