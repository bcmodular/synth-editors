// The Wing Rack's recordings, for the deck's Playback keys (core/wingPlayback.ts): finds the desk, keeps asking it
// which channels have a recording and which are playing one, and switches them. Without a desk (none on the network,
// or it stopped answering) there are no recordings and the keys stay blank; the app looks again every so often.
// A switch also goes to Reaper (core/reaperLanes.ts), so the synth's tracks play their recording while the channel
// listens to it; `reaper` is how the last one went.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { askLayout, askSwitches, EMPTY, heard, recordings, switchAll, switchChannel, type Recording, type WingState } from "../core/wingPlayback";
import { lanesFor, lanesOutcome, lanesRequest, type LanesOutcome } from "../core/reaperLanes";
import { reaperRemote, wingRelay, type ReaperRemote, type WingRelay } from "../mainProcess";
import reaperJson from "../reaper.json";

const FIND_MS = 10_000; // between looks for a desk
const SWITCHES_MS = 2000; // the switches change on the desk and from the Wing app too
const LAYOUT_EVERY = 8; // names and alternate inputs: every eighth time
const QUIET_MS = 7000; // a desk that has said nothing for this long has gone
// The desk is sent a few packets at a time: a burst of over a hundred datagrams could lose some.
const BURST = 16;
const BURST_MS = 15;

function sendPaced(relay: WingRelay, packets: Uint8Array[]): void {
  relay.send(packets.slice(0, BURST));
  if (packets.length > BURST) setTimeout(() => sendPaced(relay, packets.slice(BURST)), BURST_MS);
}

export interface Playback {
  recordings: readonly Recording[] | undefined; // undefined: no desk
  set: (channel: number | null, on: boolean) => void; // null: every recording
  reaper?: LanesOutcome; // how the last switch went in Reaper; undefined before the first
}

// Reaper's part of a switch: its outcome, or nothing if there was nothing to ask it.
async function switchLanes(remote: ReaperRemote, args: string | undefined): Promise<LanesOutcome | undefined> {
  if (!args) return undefined;
  const body = await remote.ask(reaperJson.host, lanesRequest(reaperJson.action, args)).catch(() => null);
  return lanesOutcome(body);
}

// Whether the relay finds a desk now.
const isThere = (relay: WingRelay): Promise<boolean> => relay.find().then((desk) => !!desk, () => false);

// Looks for a desk now and every FIND_MS, until `found` is called or the returned function is.
function lookFor(relay: WingRelay, found: () => void): () => void {
  let live = true;
  const look = () => void isThere(relay).then((there) => { if (live && there) found(); });
  look();
  const timer = setInterval(look, FIND_MS);
  return () => { live = false; clearInterval(timer); };
}

// Whether a desk is there: looked for until found, and again once it has gone quiet.
function useDesk(relay: WingRelay | undefined, lastHeard: React.MutableRefObject<number>) {
  const [found, setFound] = useState(false);
  useEffect(() => {
    if (!relay) return;
    if (!found) return lookFor(relay, () => { lastHeard.current = Date.now(); setFound(true); });
    const timer = setInterval(() => { if (Date.now() - lastHeard.current > QUIET_MS) setFound(false); }, SWITCHES_MS);
    return () => clearInterval(timer);
  }, [relay, found, lastHeard]);
  return found;
}

// Reaper: asks it to switch, and keeps how the last switch went.
function useLanes() {
  const remote = useMemo(reaperRemote, []);
  const [outcome, setOutcome] = useState<LanesOutcome>();
  const ask = useCallback((args: string | undefined) => {
    if (remote) void switchLanes(remote, args).then((o) => o && setOutcome(o));
  }, [remote]);
  return { ask, outcome };
}

export function usePlayback(): Playback {
  const relay = useMemo(wingRelay, []);
  const [state, setState] = useState<WingState>(EMPTY);
  const now = useRef(state);
  now.current = state;
  const lastHeard = useRef(0);
  const found = useDesk(relay, lastHeard);

  useEffect(() => relay?.onMessage((bytes) => {
    lastHeard.current = Date.now();
    setState((s) => heard(s, bytes));
  }), [relay]);

  useEffect(() => {
    if (!relay || !found) return setState(EMPTY);
    let round = 0;
    const ask = () => sendPaced(relay, [...(round++ % LAYOUT_EVERY === 0 ? askLayout() : []), ...askSwitches(now.current)]);
    ask();
    const timer = setInterval(ask, SWITCHES_MS);
    return () => clearInterval(timer);
  }, [relay, found]);

  const lanes = useLanes();
  const set = useCallback((channel: number | null, on: boolean) => {
    if (!relay) return;
    sendPaced(relay, channel === null ? switchAll(now.current, on) : switchChannel(now.current, channel, on));
    lanes.ask(lanesFor(recordings(now.current), channel, on));
  }, [relay, lanes.ask]);

  const list = useMemo(() => (found ? recordings(state) : undefined), [found, state]);
  return useMemo(() => ({ recordings: list, set, reaper: lanes.outcome }), [list, set, lanes.outcome]);
}
