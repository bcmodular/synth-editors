// The connection to the desk: one client over the main process's relay (the native protocol, or OSC), feeding the cache. Each time the desk becomes
// reachable it is read in full (a change made while it was out of reach is picked up); notifications keep it current
// after that. Changing the address restarts everything.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { DeskCache } from "../core/cache";
import { DeskClient } from "../core/client";
import type { DeskInfo, DeskLink, LinkState, Protocol } from "../core/link";
import { NativeClient } from "../core/native/client";
import { deskReadList } from "../core/readList";
import { readAll, type ReadProgress } from "../core/reader";
import { deskHost, deskProtocol, identify, onSocketError, relay, setDeskHost, setDeskProtocol, stream } from "./relay";
import { useFinder, type Finder } from "./useFinder";

export interface Desk {
  host: string;
  link: LinkState;
  info: DeskInfo | null;
  read: ReadProgress | null; // the latest full read, or the one in progress
  cached: number; // values the app knows
  cache: DeskCache;
  client: DeskLink | null;
  protocol: Protocol | null; // null until the main process has said
  changeProtocol: (protocol: Protocol) => void;
  changeHost: (text: string) => Promise<boolean>;
  finder: Finder;
  socketError: string | null; // the latest send error since the desk last answered
  reread: () => void; // read the whole desk again (after something changed it under the cache)
}

// Connected, and read in full: until then the cache has gaps, and a plan made from it could miss what a guard looks
// for (a send not read yet looks like no send).
export const deskReady = (d: Pick<Desk, "link" | "read">): boolean => d.link === "connected" && !!d.read && d.read.done === d.read.total;

const PROGRESS_EVERY = 100; // reads between progress updates
const worthReporting = (p: ReadProgress) => p.done % PROGRESS_EVERY === 0 || p.done === p.total;

const CLIENTS: Record<Protocol, () => DeskLink> = {
  native: () => new NativeClient(stream, { identify }),
  osc: () => new DeskClient(relay),
};

// Read everything; the answers reach the cache through the client's value listener.
function readDesk(client: DeskLink, report: (p: ReadProgress) => void): AbortController {
  const abort = new AbortController();
  const progress = (p: ReadProgress) => {
    if (abort.signal.aborted) return;
    if (worthReporting(p)) report(p);
  };
  void readAll(client, deskReadList(), progress, abort.signal);
  return abort;
}

// The full read in progress, if any: started again each time the desk becomes reachable, or when asked.
class DeskReads {
  private reading: AbortController | null = null;

  constructor(private readonly client: DeskLink, private readonly report: (p: ReadProgress) => void) {}

  restart(): void {
    this.reading?.abort();
    this.reading = this.client.link === "connected" ? readDesk(this.client, this.report) : null;
  }

  stop(): void {
    this.reading?.abort();
  }
}

export function useDesk(): Desk {
  const cache = useMemo(() => new DeskCache(), []);
  const [host, setHost] = useState("");
  const [client, setClient] = useState<DeskLink | null>(null);
  const [protocol, setProtocol] = useState<Protocol | null>(null);
  const [link, setLink] = useState<LinkState>("connecting");
  const [info, setInfo] = useState<DeskInfo | null>(null);
  const [read, setRead] = useState<ReadProgress | null>(null);
  const [cached, setCached] = useState(0);
  const [socketError, setSocketError] = useState<string | null>(null);
  const rereadRef = useRef<() => void>(() => {});

  useEffect(() => void deskHost().then(setHost), []);
  useEffect(() => void deskProtocol().then(setProtocol), []);
  useEffect(() => cache.onChange(() => setCached(cache.size)), [cache]);
  useEffect(() => onSocketError(setSocketError), []);
  useEffect(() => {
    if (link === "connected") setSocketError(null);
  }, [link]);

  useEffect(() => {
    if (!host || !protocol) return;
    const c = CLIENTS[protocol]();
    const reads = new DeskReads(c, setRead);
    const offValues = c.onValue((address, value) => cache.set(address, value));
    const offLink = c.onLink((state, i) => {
      setLink(state);
      setInfo(i);
      reads.restart();
    });
    rereadRef.current = () => reads.restart();
    setLink("connecting");
    c.start();
    setClient(c);
    return () => {
      reads.stop();
      offValues();
      offLink();
      c.stop();
    };
  }, [host, protocol, cache]);

  const changeHost = useCallback(async (text: string) => {
    const accepted = await setDeskHost(text);
    if (accepted) setHost(accepted);
    return accepted !== null;
  }, []);

  const changeProtocol = useCallback((next: Protocol) => void setDeskProtocol(next).then(setProtocol), []);

  const finder = useFinder(changeHost);
  const reread = useCallback(() => rereadRef.current(), []);
  return { host, link, info, read, cached, cache, client, protocol, changeProtocol, changeHost, finder, socketError, reread };
}
