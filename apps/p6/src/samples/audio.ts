// Decoding sample files (WAV, MP3 and the rest, through Chromium) and auditioning a pad as it will be exported.

import type { Audio } from "../core/render";

let ctx: AudioContext | null = null;
const context = () => (ctx ??= new AudioContext());

export async function decode(data: Uint8Array): Promise<Audio> {
  const copy = data.slice().buffer; // decodeAudioData takes (and detaches) its buffer
  const buf = await context().decodeAudioData(copy);
  return { rate: buf.sampleRate, channels: Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c).slice()) };
}

export const secondsOf = (a: Audio) => (a.channels[0]?.length ?? 0) / a.rate;

let playing: AudioBufferSourceNode | null = null;

export function stop() {
  playing?.stop();
  playing = null;
}

// Play `audio`; `onEnd` runs when it finishes or is stopped.
export async function play(audio: Audio, onEnd: () => void) {
  stop();
  const c = context();
  await c.resume();
  const frames = audio.channels[0]?.length ?? 0;
  if (!frames) return onEnd();
  const buf = c.createBuffer(audio.channels.length, frames, audio.rate);
  audio.channels.forEach((ch, i) => buf.copyToChannel(ch as Float32Array<ArrayBuffer>, i));
  const src = c.createBufferSource();
  src.buffer = buf;
  src.connect(c.destination);
  src.onended = () => {
    if (playing === src) playing = null;
    onEnd();
  };
  playing = src;
  src.start();
}
