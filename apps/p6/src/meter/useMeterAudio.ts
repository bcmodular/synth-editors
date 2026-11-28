// The P-6's USB audio for the meter (docs/p6-design.md › Metering), after the SP-404's useScopeAudio: opened at
// launch, the input chosen in the top strip or else the first named P-6, and opened again when it comes back.

import { explainAudioError, listAudioInputs, listAudioInputsWithNames, listen, pickInputFor } from "@synth-editors/audio";
import type { AudioInput, Listening } from "@synth-editors/audio";
import { useCallback, useEffect, useRef, useState } from "react";
import type { RefObject } from "react";

export type AudioStatus = { kind: "starting" } | { kind: "on"; name: string; rate: number } | { kind: "error"; message: string };

const P6_AUDIO = /P-6/i;
const NO_INPUT = "No P-6 audio: choose an input";

function useAudioInputs() {
  const [inputs, setInputs] = useState<AudioInput[]>([]);
  const [named, setNamed] = useState(false);
  const take = useCallback((list: AudioInput[], askedForNames = false) => {
    setInputs(list);
    if (askedForNames || list.some((d) => d.name)) setNamed(true);
  }, []);
  useEffect(() => {
    const refresh = () => listAudioInputs().then((list) => take(list), () => take([]));
    navigator.mediaDevices?.addEventListener("devicechange", refresh);
    return () => navigator.mediaDevices?.removeEventListener("devicechange", refresh);
  }, [take]);
  return { inputs, named, take };
}

interface Opening {
  isCancelled: () => boolean;
  setStatus: (s: AudioStatus) => void;
  take: (list: AudioInput[], askedForNames: boolean) => void;
  listening: RefObject<Listening | null>;
}

// Start whatever the input to use calls for: reading the names first (which asks for permission, once), saying
// there's no input, or opening it.
function startAudio(named: boolean, picked: AudioInput | undefined, o: Opening) {
  const fail = (e: unknown) => !o.isCancelled() && o.setStatus({ kind: "error", message: explainAudioError(e, "P-6 Editor") });
  if (!navigator.mediaDevices) return o.setStatus({ kind: "error", message: "No audio input in this browser" });
  if (!named) return void listAudioInputsWithNames().then((list) => !o.isCancelled() && o.take(list, true), fail);
  if (!picked) return o.setStatus({ kind: "error", message: NO_INPUT });
  o.setStatus({ kind: "starting" });
  listen(picked).then((l) => {
    if (o.isCancelled()) return l.stop();
    o.listening.current = l;
    o.setStatus({ kind: "on", name: l.name, rate: l.sampleRate });
  }, fail);
}

export function useMeterAudio(chosenName: string) {
  const { inputs, named, take } = useAudioInputs();
  const [status, setStatus] = useState<AudioStatus>({ kind: "starting" });
  const listening: RefObject<Listening | null> = useRef(null);
  const picked = named ? pickInputFor(inputs, chosenName || null, P6_AUDIO) : undefined;
  const key = named ? (picked?.id ?? "none") : "unknown";

  useEffect(() => {
    let cancelled = false;
    startAudio(named, picked, { isCancelled: () => cancelled, setStatus, take, listening });
    return () => {
      cancelled = true;
      listening.current?.stop();
      listening.current = null;
    };
    // Opened again only when the input to use changes (by id), not on every list refresh.
  }, [key]);

  return { status, listening, inputs };
}

export type MeterAudio = ReturnType<typeof useMeterAudio>;
