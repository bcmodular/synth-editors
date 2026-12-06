// The MIDI link to the S-1: the chosen ports (remembered by name), its synth and program change channels, and a
// subscription to what it sends. Everything sent and received is logged (console.debug, "Verbose" in DevTools).
// The S-1's input port disappearing and coming back is taken as a restart (it was switched off, or into its backup
// mode), which loses its unsaved edits: `restarts` counts them.

import { findInputByName, findOutputByName, listInputs, listOutputs, requestMidi, toHex, type PortInfo } from "@synth-editors/midi";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { controlChange, decode, programChange, type S1Message } from "../core/midi";
import { createEditQueue, createPacer } from "../core/pacer";
import { useStored } from "./stored";

export type MessageListener = (m: S1Message, at: number) => void;

function useMidiAccess() {
  const [access, setAccess] = useState<MIDIAccess>();
  const [inputs, setInputs] = useState<PortInfo[]>([]);
  const [outputs, setOutputs] = useState<PortInfo[]>([]);
  useEffect(() => {
    requestMidi().then((a) => {
      const refresh = () => {
        setInputs(listInputs(a));
        setOutputs(listOutputs(a));
      };
      setAccess(a);
      refresh();
      a.onstatechange = refresh;
    }).catch((e: unknown) => console.error("MIDI unavailable:", e));
  }, []);
  return { access, inputs, outputs };
}

// Counts the times the named input comes back after going away.
function useRestarts(inputs: PortInfo[], inName: string) {
  const [restarts, setRestarts] = useState(0);
  const seen = useRef<boolean | null>(null);
  const present = inputs.some((p) => p.name === inName);
  useEffect(() => {
    if (seen.current === false && present) setRestarts((n) => n + 1);
    seen.current = present;
  }, [present]);
  return { restarts, present };
}

export function useS1Link() {
  const note = useCallback((text: string) => console.debug(`[s1 ${performance.now().toFixed(0)} ms] ${text}`), []);
  const { access, inputs, outputs } = useMidiAccess();
  const [outName, setOutName] = useStored("s1.out", "");
  const [inName, setInName] = useStored("s1.in", "");
  const [channelText, setChannel] = useStored("s1.channel", "3");
  const [pcChannelText, setPcChannel] = useStored("s1.pcChannel", "16");
  const listeners = useRef(new Set<MessageListener>());
  const { restarts, present } = useRestarts(inputs, inName);

  useEffect(() => {
    const input = access && findInputByName(access, inName);
    if (!input) return;
    input.onmidimessage = (e) => {
      const bytes = Array.from(e.data ?? []);
      const m = decode(bytes);
      if (m.kind !== "clock") note(`in  ${toHex(bytes)}`);
      for (const fn of listeners.current) fn(m, e.timeStamp);
    };
    return () => {
      input.onmidimessage = null;
    };
  }, [access, inName, note, present]);

  // Everything to the S-1 goes through the pacer (core/pacer.ts).
  const pacer = useRef(createPacer()).current;
  const send = useCallback((bytes: number[], label: string) => {
    const out = access && findOutputByName(access, outName);
    note(`out ${label}: ${toHex(bytes)}${out ? "" : "  (no output chosen, not sent)"}`);
    out?.send(bytes, pacer.at());
  }, [access, outName, note, pacer]);

  // Edits: one CC per parameter per frame while dragging, the last value always sent.
  const queue = useMemo(() => createEditQueue((m) => send(m, `cc ${m[1]}`)), [send]);

  const subscribe = useCallback((fn: MessageListener) => {
    listeners.current.add(fn);
    return () => void listeners.current.delete(fn);
  }, []);

  const pcChannel = Number(pcChannelText);
  const channel = Number(channelText);
  const sendCc = useCallback((cc: number, value: number) => queue.push(String(cc), controlChange(channel, cc, value)), [queue, channel]);
  const selectPattern = useCallback((pattern: number) => send(programChange(pcChannel, pattern), `pattern ${pattern + 1}`), [send, pcChannel]);

  return {
    inputs, outputs, outName, setOutName, inName, setInName, connected: present,
    channel, setChannel: (c: number) => setChannel(String(c)),
    pcChannel, setPcChannel: (c: number) => setPcChannel(String(c)),
    restarts, subscribe, selectPattern, sendCc,
  };
}

export type S1Link = ReturnType<typeof useS1Link>;
