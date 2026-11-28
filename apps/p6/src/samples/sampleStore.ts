// The audio the pads use, kept by file name: decoded for rendering and drawing, and the file's bytes as loaded, which
// go into sample sets unchanged.

import { useCallback, useRef, useState } from "react";
import { exportName, exportsMono, padAt, speedOf, type PadAt, type Pad } from "../core/pads";
import { encodeWav, renderPad, type Audio } from "../core/render";
import type { SampleSet } from "../core/sampleSet";
import type { NamedFile, PadFile } from "../files";
import { decode } from "./audio";

export interface Stored {
  audio: Audio;
  data: Uint8Array;
}

export type Store = Map<string, Stored>;

// A name for a new file that doesn't clash with one already held.
export function uniqueName(name: string, taken: Store) {
  if (!taken.has(name)) return name;
  const dot = name.lastIndexOf(".");
  const [stem, ext] = dot > 0 ? [name.slice(0, dot), name.slice(dot)] : [name, ""];
  for (let i = 2; ; i++) if (!taken.has(`${stem} ${i}${ext}`)) return `${stem} ${i}${ext}`;
}

export async function decodeAll(list: NamedFile[]): Promise<Store> {
  const map: Store = new Map();
  for (const f of list) map.set(f.name, { audio: await decode(f.data), data: f.data });
  return map;
}

export const renderFor = (pad: Pad, stored: Stored, forceMono: boolean): Audio =>
  renderPad(stored.audio, { rate: pad.rate, speed: speedOf(pad.pitch), mono: exportsMono(pad, forceMono) });

// What a pad sounds like once exported, if it has audio.
export function renderAt(set: SampleSet, store: Store, at: PadAt): Audio | null {
  const pad = padAt(set.banks, at);
  const stored = pad && store.get(pad.file);
  return pad && stored ? renderFor(pad, stored, set.forceMono[at.bank]!) : null;
}

// The WAVs for the chosen banks, one per pad with audio.
export function padFiles(set: SampleSet, store: Store, banks: number[]): PadFile[] {
  return banks.flatMap((bank) =>
    set.banks[bank]!.flatMap((pad, i) => {
      const audio = renderAt(set, store, { bank, pad: i });
      return pad && audio ? [{ bank, pad: i, name: exportName(pad), data: encodeWav(audio) }] : [];
    }),
  );
}

// The store, with a counter so React re-renders when it changes.
export function useStore() {
  const ref = useRef<Store>(new Map());
  const [version, setVersion] = useState(0);
  const replace = useCallback((next: Store) => {
    ref.current = next;
    setVersion((n) => n + 1);
  }, []);
  const add = useCallback((name: string, stored: Stored) => {
    ref.current.set(name, stored);
    setVersion((n) => n + 1);
  }, []);
  return { ref, version, replace, add };
}
