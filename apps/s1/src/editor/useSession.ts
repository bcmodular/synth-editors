// The session (core/session.ts) as React state: fed by what the S-1 sends, reset to the backup in use when it
// changes or the S-1 restarts. Selecting a pattern sends a program change and moves the editor there at once.

import { useCallback, useEffect, useRef, useState } from "react";
import { clockTempo } from "../core/midi";
import { choosePattern, emptySession, hearCc, loadBackup, restart, type Session } from "../core/session";
import type { Library } from "../link/useLibrary";
import type { S1Link } from "../link/useS1Link";

// The clock's tempo, updated a few times a second while clock arrives; null when it stops for a second.
function useClock(link: S1Link) {
  const [tempo, setTempo] = useState<number | null>(null);
  useEffect(() => {
    let ticks: number[] = [];
    let lastShown = 0;
    let idle: ReturnType<typeof setTimeout>;
    const off = link.subscribe((m, at) => {
      if (m.kind !== "clock") return;
      ticks = [...ticks.slice(-48), at];
      clearTimeout(idle);
      idle = setTimeout(() => setTempo(null), 1000);
      if (at - lastShown < 250) return;
      lastShown = at;
      setTempo(clockTempo(ticks));
    });
    return () => {
      off();
      clearTimeout(idle);
    };
  }, [link.subscribe]);
  return tempo;
}

export function useSession(link: S1Link, library: Library) {
  const [session, setSession] = useState<Session>(emptySession);
  const { loaded } = library;

  useEffect(() => {
    setSession((s) => (loaded ? loadBackup(s, loaded.name, loaded.patterns) : emptySession()));
  }, [loaded]);

  const restarts = useRef(link.restarts);
  useEffect(() => {
    if (link.restarts === restarts.current) return;
    restarts.current = link.restarts;
    setSession(restart);
  }, [link.restarts]);

  const { channel, pcChannel, subscribe } = link;
  useEffect(() => subscribe((m) => {
    if (m.kind === "cc" && m.channel === channel) setSession((s) => hearCc(s, m.cc, m.value));
    else if (m.kind === "program" && m.channel === pcChannel) setSession((s) => choosePattern(s, m.program));
  }), [subscribe, channel, pcChannel]);

  const select = useCallback((pattern: number) => {
    link.selectPattern(pattern);
    setSession((s) => choosePattern(s, pattern));
  }, [link]);

  return { session, setSession, select, tempo: useClock(link) };
}
