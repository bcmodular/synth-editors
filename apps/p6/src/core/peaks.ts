// A sample's waveform as columns: each column the lowest and highest value of its slice, over all channels, for
// drawing a recording as a band around the centre line.

export interface Peaks {
  mins: Float32Array;
  maxs: Float32Array;
}

export function peaksOf(channels: Float32Array[], columns: number): Peaks {
  const mins = new Float32Array(columns);
  const maxs = new Float32Array(columns);
  const length = channels[0]?.length ?? 0;
  for (let c = 0; c < columns; c++) {
    const from = Math.floor((c * length) / columns);
    const to = Math.max(from + 1, Math.floor(((c + 1) * length) / columns));
    let lo = 0, hi = 0;
    for (const ch of channels) for (let i = from; i < to && i < length; i++) {
      const v = ch[i]!;
      if (v < lo) lo = v;
      if (v > hi) hi = v;
    }
    mins[c] = lo;
    maxs[c] = hi;
  }
  return { mins, maxs };
}

// An SVG polygon of the band, `width` × `height`, centred.
export function bandPoints(p: Peaks, width: number, height: number): string {
  const n = p.mins.length;
  if (!n) return "";
  const mid = height / 2;
  const x = (i: number) => ((i + 0.5) * width) / n;
  const up = Array.from(p.maxs, (v, i) => `${x(i).toFixed(1)},${(mid - v * mid).toFixed(1)}`);
  const down = Array.from(p.mins, (v, i) => `${x(i).toFixed(1)},${(mid - v * mid).toFixed(1)}`).reverse();
  return [...up, ...down].join(" ");
}
