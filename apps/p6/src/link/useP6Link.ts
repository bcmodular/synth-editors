// The MIDI link to the P-6: its USB MIDI port (chosen by name, else the first named P-6) and the granular channel.
// Everything sent is logged to the console (console.debug, "Verbose" in DevTools).

import { findOutputByName, listOutputs, requestMidi, toHex, type PortInfo } from "@synth-editors/midi";
import { useCallback, useEffect, useState } from "react";

export const DEFAULT_CHANNEL = 4; // the P-6's granular channel; 15 (auto) also works

export function useStored(key: string, initial: string): [string, (v: string) => void] {
  const [value, setValue] = useState(() => localStorage.getItem(key) ?? initial);
  const set = useCallback((v: string) => {
    localStorage.setItem(key, v);
    setValue(v);
  }, [key]);
  return [value, set];
}

function useMidiOutputs() {
  const [access, setAccess] = useState<MIDIAccess>();
  const [outputs, setOutputs] = useState<PortInfo[]>([]);
  const [error, setError] = useState<string>();
  useEffect(() => {
    requestMidi().then((a) => {
      const refresh = () => setOutputs(listOutputs(a));
      setAccess(a);
      refresh();
      a.onstatechange = refresh;
    }, (e: unknown) => setError(e instanceof Error ? e.message : String(e)));
  }, []);
  return { access, outputs, error };
}

const P6_PORT = /P-6/i;

export function useP6Link() {
  const { access, outputs, error } = useMidiOutputs();
  const [chosen, setOutName] = useStored("p6.out", "");
  const [channelText, setChannelText] = useStored("p6.channel", String(DEFAULT_CHANNEL));
  const outName = chosen || outputs.find((o) => P6_PORT.test(o.name))?.name || "";
  const connected = outputs.some((o) => o.name === outName);

  const send = useCallback((bytes: number[], label: string) => {
    const out = access && findOutputByName(access, outName);
    console.debug(`[p6 ${performance.now().toFixed(0)} ms] out ${label}: ${toHex(bytes)}${out ? "" : "  (no output, not sent)"}`);
    out?.send(bytes);
  }, [access, outName]);

  return {
    outputs, outName, setOutName, connected, error, send,
    channel: Number(channelText), setChannel: (c: number) => setChannelText(String(c)),
  };
}

export type P6Link = ReturnType<typeof useP6Link>;
