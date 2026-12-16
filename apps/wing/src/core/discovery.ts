// Finding the desk on the network: the app broadcasts the text "WING?" to UDP port 2222 (electron/main.cjs) and every
// Wing answers "WING,<address>,<name>,<model>,<serial>,<firmware>". The main process only moves bytes; the answers are
// read here.

import { parseInfo } from "./client";

export interface FoundDesk {
  host: string; // where to reach its OSC server, as "address:port" (the form the app shows and connects to)
  name: string; // the name the desk was given
  model: string;
  firmware: string;
}

export interface DiscoveryReply {
  from: string; // "address:port" of the sender
  bytes: Uint8Array;
}

export const DISCOVERY_PORT = 2222;
export const OSC_PORT = 2223;
export const QUERY = new TextEncoder().encode("WING?");

// A desk answers from the discovery port and takes OSC on its own port. Anything else that answers (the tests' fake
// desk, on one socket) takes OSC where the answer came from.
function oscHost(from: string): string {
  const at = from.lastIndexOf(":");
  return Number(from.slice(at + 1)) === DISCOVERY_PORT ? `${from.slice(0, at)}:${OSC_PORT}` : from;
}

function readReply(reply: DiscoveryReply): FoundDesk | null {
  const info = parseInfo(new TextDecoder().decode(reply.bytes).replace(/\0+$/, ""));
  return info ? { host: oscHost(reply.from), name: info.name, model: info.model, firmware: info.firmware } : null;
}

// One entry per desk: it answers each broadcast address it hears, so the same desk often replies more than once.
export function foundDesks(replies: DiscoveryReply[]): FoundDesk[] {
  const byHost = new Map<string, FoundDesk>();
  for (const r of replies) {
    const desk = readReply(r);
    if (desk && !byHost.has(desk.host)) byHost.set(desk.host, desk);
  }
  return [...byHost.values()];
}
